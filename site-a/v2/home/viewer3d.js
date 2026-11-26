// pur4mance · objects on white, drawn in real time (three.js)
// Every host ( .obj3d[data-spin="NAME"] or [data-model="NAME"] ) gets a canvas with img/models/NAME.glb.
// One WebGL renderer draws all views: each visible view renders into the corner of the shared canvas,
// then copies that corner into its own 2D canvas. Views off screen do not render.
// Drag turns an object about any axis (trackball, with inertia); it lifts off the floor while it turns
// and settles back after a pause. On touch, a sideways drag or a short hold takes the object;
// a vertical swipe scrolls the page.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from '../vendor/three/examples/jsm/loaders/HDRLoader.js';

const BASE = new URL('./', import.meta.url).href;
const MODELS = BASE + 'img/models/';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(window.devicePixelRatio || 1, 2);

// ---------------------------------------------------------------- renderer
let renderer = null;
try {
  const probe = document.createElement('canvas');
  if (probe.getContext('webgl2')) {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  }
} catch (e) { renderer = null; }

const hosts = [...document.querySelectorAll('.obj3d[data-spin], [data-model]')];
if (renderer && hosts.length) start();

function start() {
  renderer.setPixelRatio(1);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.transmissionResolutionScale = 0.75;
  renderer.domElement.addEventListener('webglcontextlost', (e) => { e.preventDefault(); views.forEach((v) => v.host.classList.remove('has-gl')); lost = true; });
  let lost = false;
  const gl = renderer.domElement;
  let glW = 1, glH = 1;

  // ---------------------------------------------------------------- light from the Blender studio
  // img/models/studio.hdr: the white-page studio of scenes.py (white floor, sky, top softbox) rendered
  // from the object's place with Cycles. The sun of that studio is the directional light below.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envReady = new HDRLoader().loadAsync(MODELS + 'studio.hdr').then((t) => {
    t.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(t).texture;
    t.dispose();
    pmrem.dispose();
    return env;
  });
  const manifest = fetch(MODELS + 'models.json').then((r) => r.json());
  // sun of clear_studio(): from (-8, -1.6, 4) towards (0.3, 0.6, 0.5) in Blender axes, 5.4 W/m², 2.5° wide
  const SUN_DIR = new THREE.Vector3(-8.3, 3.5, 2.2).normalize();
  const SUN_COLOR = new THREE.Color().setRGB(1.0, 0.985, 0.96, THREE.LinearSRGBColorSpace);

  // ---------------------------------------------------------------- materials (by Blender material name)
  const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const MATS = {
    'aluminium-white': new THREE.MeshStandardMaterial({ color: lin(0.86, 0.86, 0.86), metalness: 1, roughness: 0.36 }),
    'satin-white': new THREE.MeshStandardMaterial({ color: lin(0.9, 0.9, 0.895), metalness: 0, roughness: 0.45 }),
    'ink': new THREE.MeshStandardMaterial({ color: lin(0.05, 0.05, 0.05), roughness: 0.5 }),
    'bubble': new THREE.MeshStandardMaterial({ color: lin(0.98, 0.97, 0.94), roughness: 0.35 }),
    'line-grey': new THREE.MeshStandardMaterial({ color: lin(0.74, 0.74, 0.74), roughness: 0.6 }),
    'paper': new THREE.MeshStandardMaterial({ color: lin(0.95, 0.95, 0.95), roughness: 0.8 }),
  };
  // translucent orange plastic (mat_orange): Blender's volume absorption "density" becomes attenuation
  const orangeCache = {};
  // (the stills get their deep orange from grade.py, which triples the saturation of warm hues;
  //  here a deeper tint and a stronger absorption give the same safety-glasses orange)
  const orange = (density = 1.2, thickness = 0.12, tint = [1.0, 0.27, 0.0], absorb = [1.0, 0.4, 0.03], rough = 0.06) => {
    const key = [density, thickness, tint, absorb, rough].join('|');
    if (orangeCache[key]) return orangeCache[key];
    const att = absorb.map((c) => Math.exp(-(1 - c)));
    return (orangeCache[key] = new THREE.MeshPhysicalMaterial({
      color: lin(...tint), roughness: rough, metalness: 0, ior: 1.55, transmission: 1, thickness,
      attenuationColor: lin(...att), attenuationDistance: 1 / density, specularIntensity: 0.55,
    }));
  };

  // floor: only the shadow, fading out before the canvas edge
  const shadowMat = (opacity, fade) => {
    const m = new THREE.ShadowMaterial({ opacity, transparent: true, depthWrite: false });
    m.onBeforeCompile = (s) => {
      s.uniforms.uFade = { value: fade };  // shared vector: fitCamera() updates it
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xy;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;\nuniform vec2 uFade;')
        .replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(uFade.x, uFade.y, length(vFloor));\n#include <tonemapping_fragment>');
    };
    return m;
  };
  // contact shade under the object: a soft round blot that thins out as the object lifts
  const blotTex = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,1)');
    r.addColorStop(0.45, 'rgba(0,0,0,.55)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();

  // ---------------------------------------------------------------- per object settings
  // pad: the canvas reaches past its box by this share on each side (the object may lift and turn out of it)
  // orange: absorption density (1/m) and thickness of the plastic; thin parts absorb more so they read as orange
  const CFG = {
    level: { pad: 0.14, orange: [4, 0.13] },
    gears: { pad: 0.12, orange: [6, 0.08] },
    coins: { pad: 0.14, orange: [8, 0.04] },
    molecule: { pad: 0.14, orange: [4, 0.3] },
    locations: { pad: 0, orange: [3, 0.34], shadow: 0.2, still: true, blot: false },
    resin: { pad: 0.12, orange: [0.5, 1.04, [1.0, 0.7, 0.45], [1.0, 0.6, 0.3], 0.03], fovH: 15.6, shadow: 0.16, blot: false },
    free: { pad: 0.06, orange: [3.5, 0.3] },
    starter: { pad: 0.06, orange: [3.5, 0.3] },
    enterprise: { pad: 0.06, orange: [3.5, 0.27] },
    once: { pad: 0.06, orange: [9, 0.045] },
    once1: { pad: 0.06, orange: [9, 0.045] },
    once2: { pad: 0.06, orange: [9, 0.045] },
    mail: { pad: 0.06, orange: [9, 0.032] },
    check: { pad: 0.06, orange: [9, 0.022] },
  };

  const loader = new GLTFLoader();
  const views = [];
  let maxW = 1, maxH = 1;

  // ---------------------------------------------------------------- one view
  function makeView(host, name) {
    const cfg = CFG[name] || { pad: 0.08, orange: [1.2, 0.2] };
    const v = { host, name, cfg, visible: false, seen: false, ready: false, t: 0, w: 0, h: 0, cw: 0, ch: 0 };
    const canvas = document.createElement('canvas');
    canvas.className = 'o-gl';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.setProperty('--pad', (cfg.pad * 100) + '%');
    v.canvas = canvas;
    v.ctx = null;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
    const stage = new THREE.Group();     // on the floor, under the centre
    const lifter = new THREE.Group();    // lifts the object off the floor
    const spinner = new THREE.Group();   // the visitor's rotation
    const idle = new THREE.Group();      // small motion of its own
    const content = new THREE.Group();   // the model, moved so its centre sits at the pivot
    scene.add(stage); stage.add(lifter); lifter.add(spinner); spinner.add(idle); idle.add(content);
    Object.assign(v, { scene, camera, stage, lifter, spinner, idle, content });

    const sun = new THREE.DirectionalLight(SUN_COLOR, 5.4);
    sun.castShadow = true;
    sun.shadow.mapSize.set(512, 512);
    sun.shadow.radius = 9;
    sun.shadow.blurSamples = 12;
    sun.shadow.bias = -0.0006;
    scene.add(sun, sun.target);
    v.sun = sun;

    // rotation state
    v.q = new THREE.Quaternion();          // visitor rotation (relative to the rest pose)
    v.omega = new THREE.Vector3();         // angular velocity, world axes, rad/s
    v.grab = false; v.lastTouch = -1e9; v.hover = 0; v.hoverGoal = 0; v.lift = 0; v.tiltX = 0; v.tiltY = 0;
    v.pointer = { x: 0, y: 0 };
    v.dragSpeed = 0; v.dragSign = 1;
    views.push(v);
    return v;
  }

  function fitCamera(v) {
    const m = v.info;
    const a = v.cw / v.ch;
    const fovH = THREE.MathUtils.degToRad(v.cfg.fovH || m.fovH);
    // the horizontal field is fixed: a wider box crops floor above and below (as the stills did)
    const tanH = Math.tan(fovH / 2) * (1 + 2 * v.cfg.pad);
    v.camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tanH / a));
    v.camera.aspect = a;
    v.camera.updateProjectionMatrix();
    // the floor shadow fades out before the canvas edge: half the visible floor width at the object
    if (v.fade) {
      const dist = v.camera.position.distanceTo(new THREE.Vector3().fromArray(v.info.target));
      const half = dist * tanH * (v.cfg.still ? 1.4 : 0.92);
      const span = Math.max(v.size.x, v.size.z);
      v.fade.set(Math.min(span * 0.6, half * 0.5), Math.min(span * 1.6, half));
    }
  }

  async function load(v) {
    const [info, env, gltf] = await Promise.all([manifest, envReady, loader.loadAsync(MODELS + v.name + '.glb')]);
    v.info = info[v.name];
    v.scene.environment = env;
    v.scene.environmentIntensity = 1.0;
    const root = gltf.scene;
    const oc = v.cfg.orange;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mn = (o.material && o.material.name) || '';
      if (mn.startsWith('orange')) {
        o.material = orange(oc[0], oc[1], oc[2], oc[3], oc[4]);
        o.castShadow = !v.cfg.noShadowOrange;
        o.userData.orange = true;
      } else {
        o.material = MATS[mn.replace(/\.\d+$/, '')] || MATS['satin-white'];
        o.castShadow = true;
      }
      o.receiveShadow = false;
    });
    v.content.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    v.box = box; v.center = c; v.size = size; v.radius = size.length() / 2;
    v.root = root;
    v.stage.position.set(c.x, 0, c.z);
    v.lifter.position.y = c.y;
    v.content.position.set(-c.x, -c.y, -c.z);
    // box corners about the pivot: the lift keeps the lowest corner on the floor while the object turns
    v.corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.corners.push(new THREE.Vector3(x - c.x, y - c.y, z - c.z));
    }
    v.restLow = box.min.y - c.y;

    // floor: shadow + contact blot
    const span = Math.max(size.x, size.z);
    v.fade = new THREE.Vector2(span * 0.6, span * 1.6);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 8, span * 8), shadowMat(v.cfg.shadow || 0.22, v.fade));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(c.x, 0.0005, c.z);
    floor.receiveShadow = true;
    floor.renderOrder = -2;
    const blot = new THREE.Mesh(new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({ map: blotTex, color: 0x000000, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
    blot.rotation.x = -Math.PI / 2;
    blot.position.set(c.x, 0.001, c.z);
    blot.scale.set(size.x * 1.25, size.z * 1.25, 1);
    blot.renderOrder = -1;
    v.scene.add(floor, blot);
    v.blot = blot;
    v.blotOpacity = v.cfg.blot === false ? 0 : 0.16;
    blot.visible = v.cfg.blot !== false;

    // the sun's shadow camera covers the object and its long shadow
    const sc = v.sun.shadow.camera;
    const r = Math.max(span, size.y) * 1.6 + 0.2;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0.1; sc.far = 20;
    sc.updateProjectionMatrix();
    v.sun.target.position.set(c.x, 0, c.z);
    v.sun.position.copy(SUN_DIR).multiplyScalar(8).add(v.sun.target.position);

    v.camera.position.fromArray(v.info.pos);
    v.camera.lookAt(new THREE.Vector3().fromArray(v.info.target));
    v.camera.updateMatrixWorld();

    v.anim = (BEHAVIOUR[v.name] || BEHAVIOUR.stack)(v);
    v.ready = true;
    resize(v);
    // warm up the programs before the first visible frame
    renderer.compile(v.scene, v.camera);
    wake();
  }

  // ---------------------------------------------------------------- sizes
  function resize(v) {
    const r = v.host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    v.w = r.width; v.h = r.height;
    const big = r.width * r.height > 300000;
    const dpr = Math.min(DPR, big ? 1.5 : 2);
    v.cw = Math.round(r.width * (1 + 2 * v.cfg.pad) * dpr);
    v.ch = Math.round(r.height * (1 + 2 * v.cfg.pad) * dpr);
    v.dpr = dpr;
    if (v.canvas.width !== v.cw || v.canvas.height !== v.ch) {
      v.canvas.width = v.cw; v.canvas.height = v.ch;
      v.ctx = null;
    }
    if (v.cw > maxW || v.ch > maxH) {
      maxW = Math.max(maxW, v.cw); maxH = Math.max(maxH, v.ch);
    }
    if (v.ready) { fitCamera(v); v.dirty = true; }
  }
  const ro = new ResizeObserver((es) => { es.forEach((e) => { const v = e.target.__view; if (v) resize(v); }); wake(); });

  // ---------------------------------------------------------------- input
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
  function turnBy(v, dx, dy, dt) {
    // trackball: a drag of the whole box turns the object by about 200°
    const k = 3.4 / Math.max(160, Math.min(v.w, v.h) + 120);
    const ang = Math.hypot(dx, dy) * k;
    if (ang < 1e-6) return;
    tmpV.set(dy, dx, 0).normalize().applyQuaternion(v.camera.quaternion);
    tmpQ.setFromAxisAngle(tmpV, ang);
    v.q.premultiply(tmpQ).normalize();
    const w = tmpV.clone().multiplyScalar(ang / Math.max(dt, 1 / 120));
    v.omega.lerp(w, 0.5);
    v.dragSpeed = ang / Math.max(dt, 1 / 120);
    v.dragSign = Math.sign(dx || 1);
  }

  function bindInput(v) {
    const el = v.host;
    let id = null, sx = 0, sy = 0, lx = 0, ly = 0, lt = 0, moved = false, hold = 0, pending = false;
    const take = (e) => {
      pending = false;
      v.grab = true;
      v.omega.set(0, 0, 0);
      el.classList.add('is-dragging');
      try { el.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
      wake();
    };
    el.addEventListener('pointerdown', (e) => {
      if (!v.ready || id !== null || e.button > 0) return;
      id = e.pointerId; sx = lx = e.clientX; sy = ly = e.clientY; lt = performance.now(); moved = false;
      if (e.pointerType === 'mouse') { take(e); e.preventDefault(); return; }
      pending = true;
      clearTimeout(hold);
      hold = setTimeout(() => { if (pending && id !== null) { take(e); v.hoverGoal = 1; } }, 260);
    });
    el.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' && !v.grab && v.ready) {
        const r = el.getBoundingClientRect();
        v.pointer.x = (e.clientX - r.left) / r.width - 0.5;
        v.pointer.y = (e.clientY - r.top) / r.height - 0.5;
        wake();
      }
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (pending) {
        if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.1) { clearTimeout(hold); take(e); }
        else if (Math.abs(dy) > 9) { clearTimeout(hold); pending = false; id = null; return; }
        else return;
      }
      if (!v.grab) return;
      const now = performance.now();
      if (Math.abs(dx) + Math.abs(dy) > 4) moved = true;
      turnBy(v, e.clientX - lx, e.clientY - ly, (now - lt) / 1000);
      lx = e.clientX; ly = e.clientY; lt = now;
      v.lastTouch = now;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      clearTimeout(hold);
      const wasGrab = v.grab;
      id = null; pending = false; v.grab = false;
      el.classList.remove('is-dragging');
      v.lastTouch = performance.now();
      if (e.pointerType !== 'mouse') v.hoverGoal = 0;
      // the last move decides the throw: a pause before letting go stops it
      if (performance.now() - lt > 90) v.omega.multiplyScalar(0.1);
      if (wasGrab && moved) v.suppressClick = performance.now();
      if (!moved && e.type === 'pointerup' && v.anim && v.anim.tap) v.anim.tap();
      else if (!moved && e.type === 'pointerup' && !v.cfg.still) { v.omega.set(0, 4.2, 0); }
      wake();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // a held object keeps the page still under the finger
    el.addEventListener('touchmove', (e) => { if (v.grab) e.preventDefault(); }, { passive: false });
    // after a drag, the click that follows does not count (the bars are buttons)
    el.addEventListener('click', (e) => {
      if (v.suppressClick && performance.now() - v.suppressClick < 300) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { v.hoverGoal = 1; wake(); } });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !v.grab) { v.hoverGoal = 0; v.pointer.x = v.pointer.y = 0; wake(); } });
    el.addEventListener('dragstart', (e) => e.preventDefault());
  }

  // ---------------------------------------------------------------- motion of each frame
  const ease = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
  const easeOut = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(1 - u, 3));
  const easeBack = (u) => { if (u <= 0) return 0; if (u >= 1) return 1; const c = 1.5; const x = u - 1; return 1 + (c + 1) * x * x * x + c * x * x; };
  const rest = new THREE.Quaternion();
  const corner = new THREE.Vector3();

  function step(v, dt, now) {
    v.t += dt;
    const idleT = now - v.lastTouch;
    // hover and hold: lift the object clearly off the floor
    v.hover += (v.hoverGoal - v.hover) * Math.min(1, dt * 6);
    // throw: spin on with the last speed, slowing down
    if (!v.grab) {
      const w = v.omega.length();
      if (w > 1e-4) {
        tmpQ.setFromAxisAngle(tmpV.copy(v.omega).divideScalar(w), w * dt);
        v.q.premultiply(tmpQ).normalize();
        v.omega.multiplyScalar(Math.exp(-dt * (reduce ? 8 : 2.4)));
      }
      // after a pause the object turns back to its pose and sets down
      if (idleT > 2200 && w < 0.6) {
        v.q.slerp(rest, 1 - Math.exp(-dt * 1.7));
        if (v.q.angleTo(rest) < 0.002) v.q.identity();
      }
      v.dragSpeed *= Math.exp(-dt * 3);
    }
    v.spinner.quaternion.copy(v.q);
    // pointer tilt (mouse over the object), as the old images did
    const tx = v.grab ? 0 : v.pointer.y * 0.22, ty = v.grab ? 0 : v.pointer.x * 0.35;
    v.tiltX += (tx - v.tiltX) * Math.min(1, dt * 5);
    v.tiltY += (ty - v.tiltY) * Math.min(1, dt * 5);
    // own motion (animation of the object; gentle sway)
    if (v.anim && v.anim.update) v.anim.update(v.t, dt);
    const sway = reduce ? 0 : 1;
    v.idle.rotation.set(v.tiltX + sway * 0.025 * Math.sin(v.t * 0.7 + v.seed), v.tiltY + (v.anim && v.anim.yaw ? v.anim.yaw : 0) + sway * 0.05 * Math.sin(v.t * 0.45 + v.seed * 2), 0);
    // lift: the lowest box corner stays above the floor; hover adds a clear lift
    v.idle.updateMatrix();
    v.spinner.updateMatrix();
    let low = 0;
    tmpQ2.copy(v.q).multiply(v.idle.quaternion);
    for (const c of v.corners) { corner.copy(c).applyQuaternion(tmpQ2); low = Math.min(low, corner.y); }
    const need = Math.max(0, v.restLow - low);
    const float = reduce ? 0 : 0.012 * v.radius * (1 - Math.cos(v.t * 1.1 + v.seed)) * 0.5;
    const goal = need + float + v.hover * (v.cfg.still ? 0.03 : 0.16) * v.radius + (v.grab ? 0.05 * v.radius : 0);
    v.lift = goal > v.lift ? v.lift + (goal - v.lift) * Math.min(1, dt * 14) : v.lift + (goal - v.lift) * Math.min(1, dt * 4);
    v.lift = Math.max(v.lift, need);
    v.lifter.position.y = v.center.y + v.lift;
    v.blot.material.opacity = v.blotOpacity * Math.max(0, 1 - v.lift / (0.6 * v.radius));
    const s = 1 + v.lift / v.radius * 0.6;
    v.blot.scale.set(v.size.x * 1.25 * s, v.size.z * 1.25 * s, 1);
    if (v.onFrame) v.onFrame();
  }

  // ---------------------------------------------------------------- behaviours
  const byName = (root, re) => { const out = []; root.traverse((o) => { if (re.test(o.name)) out.push(o); }); return out; };
  const meshParts = (root) => {
    // the moving parts: meshes, or the children of a single group node
    let top = root.children;
    if (top.length === 1 && top[0].children.length && !top[0].isMesh) top = top[0].children;
    return top.filter((o) => o.isMesh || o.children.length);
  };
  const rnd = (seed) => { let s = seed; return () => { s = (s * 9301 + 49297) % 233280; return s / 233280; }; };

  const BEHAVIOUR = {
    // spirit level: the right end lifts, the bubble runs to it, sets down, the bubble runs back (as the render)
    level(v) {
      const lift = byName(v.root, /^lift$/)[0];
      const bub = byName(v.root, /^bubble/)[0];
      const bx = bub ? bub.position.x : 0;
      let extra = 0;
      return {
        update(t, dt) {
          if (!lift || reduce) return;
          const u = (t / 4.2) % 1;
          const a = u < 0.6 ? ease((u - 0.18) / 0.2) : 1 - ease((u - 0.6) / 0.16);
          const x = u < 0.62 ? ease((u - 0.24) / 0.22) : 1 - ease((u - 0.62) / 0.2);
          extra *= Math.exp(-dt * 2);
          lift.rotation.z = THREE.MathUtils.degToRad(6) * a + extra * 0.06 * Math.sin(t * 9);
          if (bub) bub.position.x = bx + 0.11 * x;
        },
        tap() { extra = 1; },
      };
    },

    // gear train: the wheel (38 teeth) drives the pinion (17 teeth); a drag drives the train, a tap gives it a kick
    gears(v) {
      const wheel = byName(v.root, /^wheel/)[0];
      const pinion = byName(v.root, /^pinion/)[0];
      let ang = 0, speed = reduce ? 0 : Math.PI / 3, boost = 0;
      return {
        update(t, dt) {
          const base = reduce ? 0 : Math.PI / 3.2;
          if (v.grab) boost += (v.dragSign * Math.min(14, v.dragSpeed * 3.2) - boost) * Math.min(1, dt * 8);
          else boost *= Math.exp(-dt * 0.9);
          speed = base + boost;
          ang += speed * dt;
          if (wheel) wheel.rotation.y = ang;
          if (pinion) pinion.rotation.y = -ang * 38 / 17 + 0.09;
        },
        tap() { boost += 9; },
      };
    },

    // coin stacks: the gap under each coin opens and closes on its own clock; coins above ride along
    coins(v) {
      const coins = byName(v.root, /^coin/);
      const R = rnd(7);
      const stacks = [];
      coins.forEach((c) => {
        let s = stacks.find((x) => Math.hypot(x.x - c.position.x, x.z - c.position.z) < 0.06);
        if (!s) stacks.push(s = { x: c.position.x, z: c.position.z, coins: [] });
        s.coins.push(c);
      });
      stacks.sort((a, b) => a.x - b.x);
      stacks.forEach((s, si) => {
        s.coins.sort((a, b) => a.position.y - b.position.y);
        s.coins.forEach((c, i) => {
          c.userData.y0 = c.position.y;
          c.userData.ry0 = c.rotation.y;
          c.userData.k = i;
          // own period, phase and speed of rise for every gap
          c.userData.per = 3.6 + R() * 3.4;
          c.userData.ph = si * 0.9 + i * 0.37 + R() * 1.4;
          c.userData.sharp = 0.25 + R() * 0.35;
          c.userData.drop = 0.18 + i * 0.075 + si * 0.22 + R() * 0.12;
          c.userData.dur = 0.35 + R() * 0.45;
        });
      });
      const BASE_GAP = 0.009, OPEN = 0.03;
      let kick = 0, intro = reduce ? 1e9 : -1;
      return {
        intro() { if (intro < 0) intro = v.t; },
        update(t, dt) {
          kick *= Math.exp(-dt * 1.6);
          stacks.forEach((s) => {
            let y = 0;
            s.coins.forEach((c, i) => {
              const d = c.userData;
              // the gap under this coin: rises quickly or slowly (sharp), then rests
              const u = ((t + d.ph) / d.per) % 1;
              const open = reduce ? 0 : Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, u / 0.55))), 1 / d.sharp * 0.5);
              const gap = i === 0 ? BASE_GAP * 0.3 + open * OPEN * 0.4 : BASE_GAP + open * OPEN + kick * 0.03 * (0.5 + d.sharp);
              y += gap;
              // first view: the coins drop onto the stacks one by one, each with its own speed
              let fall = 0;
              if (intro >= 0 && !reduce) {
                const k = (t - intro - d.drop) / d.dur;
                fall = k >= 1 ? 0 : (1 - easeOut(Math.max(0, k))) * 0.9;
              } else if (intro < 0 && !reduce) fall = 0.9;
              c.position.y = d.y0 + y + fall;
              c.visible = fall < 0.85;
              c.rotation.y = d.ry0 + open * 0.35 + fall * 2;
            });
          });
        },
        tap() { kick = 1; },
      };
    },

    // CO₂: the carbon atom swings between the oxygens; the molecule turns slowly
    molecule(v) {
      const C = byName(v.root, /^C$/)[0];
      const O = byName(v.root, /^O(\.\d+)?$/);
      const bonds = byName(v.root, /^bond/);
      if (!C || O.length < 2) return {};
      const mid = C.position.clone();
      const ax = O[1].position.clone().sub(O[0].position).normalize();
      const L0 = O[1].position.clone().sub(mid).length();
      const os = O.map((o) => ({ o, s: Math.sign(o.position.clone().sub(mid).dot(ax)) }));
      const bs = bonds.map((b) => {
        const rel = b.position.clone().sub(mid);
        const s = Math.sign(rel.dot(ax));
        return { b, s, perp: rel.sub(ax.clone().multiplyScalar(rel.dot(ax))) };
      });
      let yaw = 0, kick = 0;
      const api = {
        yaw: 0,
        update(t, dt) {
          kick *= Math.exp(-dt * 1.2);
          const d = reduce ? 0 : 0.05 * Math.sin(t * 2.2) * (1 + kick);
          yaw += dt * (reduce ? 0 : 0.35 + kick * 2);
          api.yaw = yaw;
          C.position.copy(mid).addScaledVector(ax, d);
          os.forEach(({ o, s }) => o.position.copy(mid).addScaledVector(ax, L0 * s - 0.375 * d));
          bs.forEach(({ b, s, perp }) => {
            const c = d, e = L0 * s - 0.375 * d;
            b.position.copy(mid).addScaledVector(ax, (c + e) / 2).add(perp);
            b.scale.y = Math.abs(e - c) / L0;
          });
        },
        tap() { kick = 1.5; },
      };
      return api;
    },

    // stacked blocks, sheets, envelope, clipboard: each part drops in on its own time, then hovers on its own clock;
    // a part never sinks into the one below it
    stack(v) {
      const parts = meshParts(v.root);
      const R = rnd(v.name.length * 13 + 5);
      const info = parts.map((p) => {
        const b = new THREE.Box3().setFromObject(p);
        return { p, y0: p.position.y, low: b.min.y, h: b.max.y - b.min.y };
      });
      // levels: parts resting on the floor are level 0, parts on top of them 1, ...
      const lows = [...new Set(info.map((i) => Math.round(i.low / 0.004)))].sort((a, b) => a - b);
      info.forEach((i, k) => {
        i.level = lows.indexOf(Math.round(i.low / 0.004));
        i.per = 2.8 + R() * 2.6;
        i.ph = R() * 6.28;
        i.drop = 0.12 + i.level * 0.16 + k * 0.05 + R() * 0.12;
        i.dur = 0.45 + R() * 0.45;
        i.fromY = 0.55 + R() * 0.25 + i.level * 0.1;
      });
      const size = v.radius;
      const GAP = 0.018 * size / 0.35;
      // gap under level L: thin parts below (sheets) open by less, so the gaps stay light
      const waves = [...lows, null].map((_, L) => {
        const below = info.filter((o) => o.level === L - 1);
        const h = below.length ? Math.min(...below.map((o) => o.h)) : GAP;
        return { per: 3.2 + R() * 2.8, ph: R() * 6.28, g: Math.min(GAP, Math.max(0.006, h * 0.9)) };
      });
      let intro = reduce ? 1e9 : -1, kick = 0;
      return {
        intro() { if (intro < 0) intro = v.t; },
        update(t, dt) {
          kick *= Math.exp(-dt * 1.5);
          info.forEach((i) => {
            const own = reduce ? 0 : (1 - Math.cos(t * 6.283 / i.per + i.ph)) * 0.5;
            // the gap under each level opens on its own clock; levels above ride along, so no part
            // ever sinks into the one below (a part's own bob is less than the gap above its level)
            let y = own * waves[Math.min(i.level + 1, waves.length - 1)].g * 0.45;
            for (let L = 1; L <= i.level; L++) {
              const w = reduce ? 0 : Math.max(0, Math.sin(t * 6.283 / waves[L].per + waves[L].ph));
              y += waves[L].g * (1 + 0.9 * w * w + kick * 1.6);
            }
            let fall = 0;
            if (intro >= 0 && !reduce) {
              const k = (t - intro - i.drop) / i.dur;
              fall = k >= 1 ? 0 : (1 - easeBack(Math.max(0, k))) * i.fromY;
            } else if (intro < 0 && !reduce) fall = i.fromY;
            i.p.position.y = i.y0 + y + fall;
            i.p.visible = fall < i.fromY * 0.98;
          });
        },
        tap() { kick = 1; },
      };
    },

    // location columns: grow one after another in view; the chosen country is orange
    locations(v) {
      const bars = byName(v.root, /^col-/).sort((a, b) => a.position.x - b.position.x);
      const white = MATS['aluminium-white'];
      const org = bars.map((b) => b.material).find((m) => m.transmission > 0) || orange(0.9, 0.34);
      const R = rnd(3);
      const B = bars.map((b, i) => {
        const box = new THREE.Box3().setFromObject(b);
        return { b, code: b.name.slice(4, 6), h: box.max.y - box.min.y, d: box.max.z - box.min.z, y0: box.min.y, delay: 0.1 + i * 0.13 + R() * 0.08, dur: 0.7 + R() * 0.5, pop: 0, on: b.material === org };
      });
      B.forEach((x) => { x.b.material = white; x.b.castShadow = true; });
      let intro = reduce ? 1e9 : -1, sel = 'CZ';
      const host = v.host;
      const tags = {}, cols = {};
      host.querySelectorAll('.tag[data-c]').forEach((t) => { tags[t.dataset.c] = t; });
      host.querySelectorAll('.col[data-c]').forEach((c) => { cols[c.dataset.c] = c; });
      const p = new THREE.Vector3(), bb = new THREE.Box3();
      const api = {
        select(code) {
          if (code === sel) return;
          sel = code;
          B.forEach((x) => { if (x.code === code || x.b.material === org) x.pop = 1; });
          wake();
        },
        intro() { if (intro < 0) intro = v.t; },
        update(t, dt) {
          B.forEach((x) => {
            let g = 1;
            if (intro >= 0 && !reduce) g = easeBack(Math.min(1, Math.max(0, (t - intro - x.delay) / x.dur)));
            else if (intro < 0 && !reduce) g = 0.02;
            // a pop: the column dips and comes back up in its new colour
            if (x.pop > 0) {
              x.pop = Math.max(0, x.pop - dt * 2.4);
              if (x.pop < 0.5) x.b.material = x.code === sel ? org : white;
            } else x.b.material = x.code === sel ? org : white;
            const dip = x.pop > 0 ? Math.sin(Math.PI * (1 - x.pop)) * 0.22 : 0;
            const s = Math.max(0.02, g * (1 - dip));
            x.b.scale.y = s;
            x.b.position.y = x.y0 + x.h * s / 2;
          });
        },
      };
      // tags and column buttons follow the columns on screen
      v.onFrame = () => {
        v.scene.updateMatrixWorld();
        B.forEach((x) => {
          bb.setFromObject(x.b);
          x.b.localToWorld(p.set(0, x.h / 2, x.d / 2)).project(v.camera);
          const tg = tags[x.code];
          if (tg) { tg.style.setProperty('--x', ((p.x + 1) * 50).toFixed(2) + '%'); tg.style.setProperty('--y', ((1 - p.y) * 50).toFixed(2) + '%'); }
          const cl = cols[x.code];
          if (cl) {
            let l = 100, r = 0, tp = 100, bt = 0;
            for (const cx of [bb.min.x, bb.max.x]) for (const cy of [bb.min.y, bb.max.y]) for (const cz of [bb.min.z, bb.max.z]) {
              p.set(cx, cy, cz).project(v.camera);
              const sx = (p.x + 1) * 50, sy = (1 - p.y) * 50;
              l = Math.min(l, sx); r = Math.max(r, sx); tp = Math.min(tp, sy); bt = Math.max(bt, sy);
            }
            cl.style.setProperty('--l', l.toFixed(2) + '%');
            cl.style.setProperty('--r', r.toFixed(2) + '%');
            cl.style.setProperty('--y', tp.toFixed(2) + '%');
            cl.style.setProperty('--b', bt.toFixed(2) + '%');
          }
        });
      };
      host.__api = api;
      host.dispatchEvent(new CustomEvent('gl-ready', { detail: api }));
      return api;
    },

    // resin block: turns freely; the three fact plates around it follow its turn
    resin(v) {
      const sec = v.host.closest('.data2');
      const plates = sec ? [...sec.querySelectorAll('.d-facts > div')] : [];
      const BASE = [Math.PI, -Math.PI / 3, Math.PI / 3];  // back, front left, front right
      const ring = sec && sec.querySelector('.d-ring');
      const twistQ = new THREE.Quaternion(), up = new THREE.Vector3();
      let yaw = 0, prevTwist = 0, shown = '';
      v.onFrame = () => {
        if (!plates.length) return;
        // twist of the block about the vertical (continuous) and its tip towards the viewer
        tmpQ2.copy(v.q).multiply(v.idle.quaternion);
        const tw = 2 * Math.atan2(tmpQ2.y, tmpQ2.w);
        let d = tw - prevTwist;
        if (d > Math.PI) d -= 2 * Math.PI;
        if (d < -Math.PI) d += 2 * Math.PI;
        prevTwist = tw; yaw += d;
        up.set(0, 1, 0).applyQuaternion(tmpQ2);
        const tip = Math.asin(Math.max(-1, Math.min(1, up.z)));
        const W = ring ? ring.clientWidth : 1000;
        const R = Math.min(420, W * 0.31);
        const tilt = THREE.MathUtils.degToRad(30) + tip * 0.45;
        const key = [];
        plates.forEach((el, i) => {
          const a = BASE[i] + yaw;
          const x = R * Math.sin(a), z = R * Math.cos(a);
          const sc = 1 + (z / R) * 0.1;
          const y = z * Math.sin(tilt) * 0.95 - 10;
          const front = z / R > 0.82;
          const glow = Math.pow(Math.max(0, -Math.cos(a)), 3);
          const vals = [x.toFixed(1), y.toFixed(1), sc.toFixed(3), (0.74 + 0.26 * (z / R + 1) / 2).toFixed(3), z < -R * 0.2 ? 1 : 3,
            (Math.sin(a) * -14).toFixed(2), glow.toFixed(3), (Math.sin(a) * 10).toFixed(1)];
          key.push(vals.join(','), front);
          el.style.setProperty('--px', vals[0] + 'px');
          el.style.setProperty('--py', vals[1] + 'px');
          el.style.setProperty('--ps', vals[2]);
          el.style.setProperty('--po', vals[3]);
          el.style.setProperty('--pz', vals[4]);
          el.style.setProperty('--pr', vals[5] + 'deg');
          el.style.setProperty('--glow', vals[6]);
          el.style.setProperty('--pm', vals[7] + 'px');
          el.classList.toggle('is-front', front);
        });
        shown = key.join('|');
      };
      return { update() {} };
    },
  };

  // ---------------------------------------------------------------- loop
  let raf = 0, last = 0;
  const frameTimes = [];
  window.__gl = { views, frameTimes, renderer };
  function wake() {
    if (raf || lost) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    const t0 = performance.now();
    let busy = false;
    if (glW < maxW || glH < maxH) {
      glW = Math.max(glW, maxW); glH = Math.max(glH, maxH);
      renderer.setSize(glW, glH, false);
    }
    for (const v of views) {
      if (!v.ready || !v.visible || !v.cw) continue;
      const moving = !reduce || v.grab || v.omega.lengthSq() > 1e-4 || v.q.angleTo(rest) > 0.002 || Math.abs(v.hover - v.hoverGoal) > 0.01 || v.introRunning;
      if (!moving && !v.dirty) continue;
      v.dirty = false;
      step(v, dt, now);
      renderer.setViewport(0, 0, v.cw, v.ch);
      renderer.setScissor(0, 0, v.cw, v.ch);
      renderer.setScissorTest(true);
      renderer.render(v.scene, v.camera);
      if (!v.ctx) v.ctx = v.canvas.getContext('2d');
      v.ctx.clearRect(0, 0, v.cw, v.ch);
      v.ctx.drawImage(gl, 0, glH - v.ch, v.cw, v.ch, 0, 0, v.cw, v.ch);
      if (!v.shown) { v.shown = true; v.host.classList.add('has-gl'); }
      busy = true;
    }
    frameTimes.push(performance.now() - t0);
    if (frameTimes.length > 600) frameTimes.shift();
    if (busy) raf = requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- start the views
  const vis = new IntersectionObserver((es) => {
    es.forEach((e) => {
      const v = e.target.__view;
      if (!v) return;
      v.visible = e.isIntersecting;
      if (v.visible && !v.loading) { v.loading = true; load(v).catch((err) => { console.warn('3D view', v.name, err); }); }
      if (v.visible) { resize(v); v.dirty = true; }
    });
    wake();
  }, { rootMargin: '200px 0px' });
  const seen = new IntersectionObserver((es) => {
    es.forEach((e) => {
      const v = e.target.__view;
      if (!v || e.intersectionRatio < 0.35) return;
      const go = () => { if (v.anim && v.anim.intro) v.anim.intro(); else if (!v.ready) setTimeout(go, 120); };
      go();
      seen.unobserve(e.target);
    });
  }, { threshold: [0, 0.35, 0.6] });

  hosts.forEach((host, i) => {
    const name = host.dataset.spin || host.dataset.model;
    const v = makeView(host, name);
    v.seed = i * 1.7;
    host.__view = v;
    host.insertBefore(v.canvas, host.firstChild);
    bindInput(v);
    ro.observe(host);
    vis.observe(host);
    seen.observe(host);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}
