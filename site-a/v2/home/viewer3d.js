// pur4mance · data block: the resin block, drawn in real time (three.js)
// The host ( .data2 [data-model="resin"] ) gets a canvas with img/models/resin.glb.
// Drag turns the block about any axis (trackball, with inertia); it lifts off the floor while it turns
// and settles back after a pause. On touch, a sideways drag or a short hold takes the block;
// a vertical swipe scrolls the page. The three fact plates on the ring follow the turn.
// The heavy first steps (light, model, shaders, a first frame) run one by one in idle time while the page is not
// scrolling, so they are done before the block comes into view.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from '../vendor/three/examples/jsm/loaders/HDRLoader.js';

const BASE = new URL('./', import.meta.url).href;
const MODELS = BASE + 'img/models/';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const DPR = Math.min(window.devicePixelRatio || 1, 2);

// idle time while the page does not scroll; urgent(): the block is close to the screen, the step runs now
let lastScroll = -1e9;
['scroll', 'wheel', 'touchmove'].forEach((t) => addEventListener(t, () => { lastScroll = performance.now(); }, { passive: true, capture: true }));
const calm = (urgent) => new Promise((res) => {
  const later = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 500 }) : setTimeout(go, 60));
  const go = () => { if ((urgent && urgent()) || performance.now() - lastScroll > 350) res(); else setTimeout(later, 100); };
  later();
});

// ---------------------------------------------------------------- renderer
let renderer = null;
try {
  const c = document.createElement('canvas');
  if (c.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' })) {
    renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  }
} catch (e) { renderer = null; }

const host = document.querySelector('.data2 [data-model]');
if (renderer && host) start();

function start() {
  // the canvas reaches past its box by these shares of the box (left, right, top, bottom), so a lifted or turned
  // block is not cut off; more on the right, where the long shadow of the sun falls
  const PAD = { l: 0.2, r: 0.42, t: 0.2, b: 0.2 };
  const FOV_H = 15.6;         // horizontal field of view, degrees
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.94;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.transmissionResolutionScale = 0.75;
  let lost = false;
  const canvas = renderer.domElement;
  canvas.className = 'o-gl';
  canvas.setAttribute('aria-hidden', 'true');
  Object.entries(PAD).forEach(([k, x]) => canvas.style.setProperty('--p' + k, (x * 100) + '%'));
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); host.classList.remove('has-gl'); lost = true; });

  // ---------------------------------------------------------------- light from the Blender studio
  // img/models/studio.hdr: the white-page studio of scenes.py rendered from the object's place with Cycles.
  // The sun of that studio is the directional light below.
  const urgent = () => v.near;
  const envReady = fetch(MODELS + 'studio.hdr').then((r) => r.arrayBuffer()).then(async (buf) => {
    await calm(urgent);
    const t = new HDRLoader().createDataTexture(buf);
    await calm(urgent);
    const pmrem = new THREE.PMREMGenerator(renderer);
    t.mapping = THREE.EquirectangularReflectionMapping;
    const env = pmrem.fromEquirectangular(t).texture;
    t.dispose();
    pmrem.dispose();
    return env;
  });
  const manifest = fetch(MODELS + 'models.json').then((r) => r.json());
  // sun of clear_studio(): from (-8, -1.6, 4) towards (0.3, 0.6, 0.5) in Blender axes, 5.4 W/m², 2.5° wide
  const SUN_DIR = new THREE.Vector3(-8.3, 3.5, 2.2).normalize();
  const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);
  const SUN_COLOR = lin(1.0, 0.985, 0.96);

  // ---------------------------------------------------------------- materials (by Blender material name)
  const MATS = {
    'aluminium-white': new THREE.MeshStandardMaterial({ color: lin(0.86, 0.86, 0.86), metalness: 1, roughness: 0.36 }),
    'satin-white': new THREE.MeshStandardMaterial({ color: lin(0.9, 0.9, 0.895), metalness: 0, roughness: 0.45 }),
  };
  // the resin: clear orange cast resin. Light that passes through is tinted by the colour and absorbed
  // along its path (attenuation), so thick parts and the floor seen through the block read deep orange.
  const RESIN = new THREE.MeshPhysicalMaterial({
    color: lin(1.0, 0.58, 0.36), roughness: 0.03, metalness: 0, ior: 1.55, transmission: 1, thickness: 1.0,
    attenuationColor: lin(1.0, 0.8, 0.5), attenuationDistance: 1.0, specularIntensity: 1.0,
  });
  // three.js gives every pixel the same path length through the block. In the Cycles render the path is
  // longer at grazing angles (edges), and light runs along the bottom of the block, so those parts read
  // deep orange. Path factor: 1 + EDGE·(1 − |n·v|)² + BOTTOM near the floor, where the absorption
  // also turns to DEEP (it keeps some green, so the long path ends orange, not red).
  // The canvas is transparent, so the light seen through the block would miss the white page behind it
  // and the block would read pale and flat: where the refraction buffer is empty, PAPER (the page white,
  // linear) is put behind the block, and that light is tinted too.
  const RESIN_PATH = { edge: 1.6, bottom: 14, band: 0.16, deep: [1.0, 0.9, 0.68], paper: 1.25 };
  const resinBottom = { value: new THREE.Vector2(0, 1) };   // world height of the block bottom and of the band top
  // Edge light: the rounded edges and corners of the block catch thin bright softboxes (in view space, so they stay
  // where the studio lights are while the block turns): a tall strip upper left, a long strip above, a narrow one
  // on the right, plus a fine rim. Only on the bevels (object normal between two faces); warm white, before tone mapping.
  const EDGE = { color: lin(1.0, 0.96, 0.9), strips: 14, sun: 14, rim: 2.2 };
  RESIN.onBeforeCompile = (s) => {
    s.uniforms.uResinBottom = resinBottom;
    s.uniforms.uResinDeep = { value: lin(...RESIN_PATH.deep) };
    s.uniforms.uEdge = { value: EDGE.color };
    s.uniforms.uSunDir = { value: SUN_DIR };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjN;\nvarying vec3 vEdgeN;')
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvObjN = objectNormal;\nvEdgeN = normalMatrix * ( sign( objectNormal ) * step( 0.12, abs( objectNormal ) ) + 1e-5 );');
    const f = (x) => x.toFixed(3);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec2 uResinBottom;\nuniform vec3 uResinDeep;\nuniform vec3 uEdge;\nuniform vec3 uSunDir;\nvarying vec3 vObjN;\nvarying vec3 vEdgeN;')
      .replace('#include <opaque_fragment>', `{
          vec3 nO = abs( normalize( vObjN ) );
          float bev = 1.0 - smoothstep( 0.86, 0.99, max( nO.x, max( nO.y, nO.z ) ) );
          vec3 rv = reflect( - geometryViewDir, normal );
          // three softboxes in front of the block (reflection towards the viewer): tall left, tall right, long above
          vec2 d1 = abs( rv.xy - vec2( -0.5, 0.12 ) ) - vec2( 0.075, 0.5 );
          vec2 d2 = abs( rv.xy - vec2( 0.56, 0.08 ) ) - vec2( 0.05, 0.45 );
          vec2 d3 = abs( rv.xy - vec2( 0.0, 0.62 ) ) - vec2( 0.55, 0.06 );
          float strips = step( 0.0, rv.z ) * ( 1.0 - smoothstep( 0.0, 0.035, max( d1.x, d1.y ) )
            + 0.75 * ( 1.0 - smoothstep( 0.0, 0.03, max( d2.x, d2.y ) ) )
            + 0.9 * ( 1.0 - smoothstep( 0.0, 0.035, max( d3.x, d3.y ) ) ) );
          // the whole edge flashes when its middle reflects a softbox (the curved bevel alone shows only a hairline)
          vec3 re = reflect( - geometryViewDir, normalize( vEdgeN ) );
          vec2 e1 = abs( re.xy - vec2( -0.5, 0.12 ) ) - vec2( 0.16, 0.55 );
          vec2 e2 = abs( re.xy - vec2( 0.56, 0.08 ) ) - vec2( 0.12, 0.5 );
          vec2 e3 = abs( re.xy - vec2( 0.0, 0.62 ) ) - vec2( 0.6, 0.13 );
          strips += 0.8 * step( 0.0, re.z ) * ( 1.0 - smoothstep( 0.0, 0.12, max( e1.x, e1.y ) )
            + 0.75 * ( 1.0 - smoothstep( 0.0, 0.1, max( e2.x, e2.y ) ) )
            + 0.9 * ( 1.0 - smoothstep( 0.0, 0.12, max( e3.x, e3.y ) ) ) );
          // the sun of the studio as a small hard key on the edges
          vec3 sunV = normalize( ( viewMatrix * vec4( uSunDir, 0.0 ) ).xyz );
          float key = pow( saturate( dot( rv, sunV ) ), 40.0 );
          float nv = saturate( abs( dot( normal, geometryViewDir ) ) );
          float fres = 0.4 + 0.6 * pow( 1.0 - nv, 2.0 );
          outgoingLight += uEdge * bev * ( ( ${f(EDGE.strips)} * strips + ${f(EDGE.sun)} * key ) * fres + ${f(EDGE.rim)} * pow( 1.0 - nv, 3.0 ) );
        }
        #include <opaque_fragment>`)
      .replace('#include <transmission_pars_fragment>', THREE.ShaderChunk.transmission_pars_fragment
        .replace('return textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );',
          `vec4 ts = textureBicubic( transmissionSamplerMap, fragCoord.xy, lod );
          return vec4( ts.rgb + ( 1.0 - ts.a ) * vec3( ${f(RESIN_PATH.paper)} ), 1.0 );`))
      .replace('#include <transmission_fragment>', THREE.ShaderChunk.transmission_fragment
        .replace('material.thickness = thickness;', `float resinLow = 1.0 - smoothstep( uResinBottom.x, uResinBottom.y, vWorldPosition.y );
          material.thickness = thickness * ( 1.0 + ${f(RESIN_PATH.edge)} * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 )
            + ${f(RESIN_PATH.bottom)} * resinLow );`)
        .replace('material.attenuationColor = attenuationColor;', 'material.attenuationColor = mix( attenuationColor, uResinDeep, resinLow );'));
  };

  // floor: only the shadow, fading out before the canvas edge
  const fade = new THREE.Vector2(1, 2);
  const shadowMat = new THREE.ShadowMaterial({ opacity: 0.16, transparent: true, depthWrite: false });
  shadowMat.onBeforeCompile = (s) => {
    s.uniforms.uFade = { value: fade };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xy;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;\nuniform vec2 uFade;')
      .replace('#include <tonemapping_fragment>', 'gl_FragColor.a *= 1.0 - smoothstep(uFade.x, uFade.y, length(vFloor));\n#include <tonemapping_fragment>');
  };

  // ---------------------------------------------------------------- scene
  const v = { t: 0, w: 0, h: 0, cw: 0, ch: 0, ready: false, visible: false, near: false, dirty: true, seed: 0 };
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(20, 1, 0.1, 60);
  const stage = new THREE.Group();     // on the floor, under the centre
  const lifter = new THREE.Group();    // lifts the block off the floor
  const spinner = new THREE.Group();   // the visitor's rotation
  const idle = new THREE.Group();      // small motion of its own
  const content = new THREE.Group();   // the model, moved so its centre sits at the pivot
  scene.add(stage); stage.add(lifter); lifter.add(spinner); spinner.add(idle); idle.add(content);

  const sun = new THREE.DirectionalLight(SUN_COLOR, 5.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(512, 512);
  sun.shadow.radius = 9;
  sun.shadow.blurSamples = 12;
  sun.shadow.bias = -0.0006;
  scene.add(sun, sun.target);

  v.q = new THREE.Quaternion();          // visitor rotation (relative to the rest pose)
  v.omega = new THREE.Vector3();         // angular velocity, world axes, rad/s
  v.grab = false; v.lastTouch = -1e9; v.hover = 0; v.hoverGoal = 0; v.lift = 0; v.tiltX = 0; v.tiltY = 0;
  v.pointer = { x: 0, y: 0 };

  // the layout sets the size of the block in its box (--cube-zoom) and may move the picture sideways
  // (--cube-shift, a share of the box width, plus = to the left), e.g. to keep the long shadow on a phone screen
  // The ring: radius --ring-rb (share of the block's box width) or --ring-r (share of the ring width, max --ring-max),
  // never so wide that a plate leaves the window; tilt --ring-tilt (deg). --ring-clear (share of the box height):
  // the plate behind the block sits just above the block's top; otherwise --ring-y moves all plates (px).
  const look = { zoom: 1, shift: 0, r: 0.31, rb: 0, rMax: 420, tilt: 30, y: -10, clear: 0, ringW: 1000, room: 1e4, boxW: 0, boxH: 0, plateH: 0 };
  function readLayout() {
    const num = (cs, k, d) => { const x = parseFloat(cs.getPropertyValue(k)); return Number.isFinite(x) ? x : d; };
    const cs = getComputedStyle(host);
    look.zoom = num(cs, '--cube-zoom', 1);
    look.shift = num(cs, '--cube-shift', 0);
    if (ring) {
      const rs = getComputedStyle(ring);
      look.r = num(rs, '--ring-r', 0.31);
      look.rMax = num(rs, '--ring-max', 420);
      look.tilt = num(rs, '--ring-tilt', 30);
      look.y = num(rs, '--ring-y', -10);
      look.rb = num(rs, '--ring-rb', 0);
      look.clear = num(rs, '--ring-clear', 0);
      look.ringW = ring.clientWidth;
      const rr = ring.getBoundingClientRect(), mid = rr.left + rr.width / 2;
      const plateW = Math.max(0, ...plates.map((e) => e.offsetWidth));
      look.plateH = plates.length ? plates[0].offsetHeight : 0;
      look.room = Math.min(mid, document.documentElement.clientWidth - mid) - plateW * 0.56 - 12;
    }
    look.boxW = host.offsetWidth; look.boxH = host.offsetHeight;
  }
  function fitCamera() {
    // the camera frames the box (the horizontal field is fixed: a wider box crops floor above and below);
    // the canvas is a window around it, with the padding
    const bw = v.cw / (1 + PAD.l + PAD.r), bh = v.ch / (1 + PAD.t + PAD.b);
    const tanH = Math.tan(THREE.MathUtils.degToRad(FOV_H) / 2) / look.zoom;
    camera.aspect = bw / bh;
    camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(tanH / camera.aspect));
    camera.setViewOffset(bw, bh, (look.shift - PAD.l) * bw, -PAD.t * bh, v.cw, v.ch);
    camera.updateProjectionMatrix();
    // the floor shadow (it falls to the right) fades out before the canvas edge and before the edge of the page
    const dist = camera.position.distanceTo(v.target);
    const half = dist * tanH * (1 + 2 * (Math.min(PAD.r, v.roomR) + look.shift)) * 0.92;
    const span = Math.max(v.size.x, v.size.z);
    fade.set(Math.min(span * 0.6, half * 0.5), Math.min(span * 1.6, half));
  }

  async function load() {
    const glb = fetch(MODELS + 'resin.glb').then((r) => r.arrayBuffer()).then(async (buf) => { await calm(urgent); return new GLTFLoader().parseAsync(buf, MODELS); });
    const [info, env, gltf] = await Promise.all([manifest, envReady, glb]);
    await calm(urgent);
    const cam = info.resin;
    scene.environment = env;
    const root = gltf.scene;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mn = (o.material && o.material.name) || '';
      o.material = mn.startsWith('orange') ? RESIN : MATS[mn.replace(/\.\d+$/, '')] || MATS['satin-white'];
      o.castShadow = true;
      o.receiveShadow = false;
    });
    content.add(root);
    root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(root);
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    v.center = c; v.size = size; v.radius = size.length() / 2;
    stage.position.set(c.x, 0, c.z);
    lifter.position.y = c.y;
    content.position.set(-c.x, -c.y, -c.z);
    // box corners about the pivot: the lift keeps the lowest corner on the floor while the block turns
    v.corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.corners.push(new THREE.Vector3(x - c.x, y - c.y, z - c.z));
    }
    v.restLow = box.min.y - c.y;

    const span = Math.max(size.x, size.z);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(span * 8, span * 8), shadowMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(c.x, 0.0005, c.z);
    floor.receiveShadow = true;
    floor.renderOrder = -2;
    scene.add(floor);

    // the sun's shadow camera covers the block and its long shadow
    const sc = sun.shadow.camera;
    const r = Math.max(span, size.y) * 1.6 + 0.2;
    sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0.1; sc.far = 20;
    sc.updateProjectionMatrix();
    sun.target.position.set(c.x, 0, c.z);
    sun.position.copy(SUN_DIR).multiplyScalar(8).add(sun.target.position);

    v.target = new THREE.Vector3().fromArray(cam.target);
    camera.position.fromArray(cam.pos);
    camera.lookAt(v.target);
    camera.updateMatrixWorld();

    // shaders (in parallel where the driver can), then a first frame: shadow map, refraction buffer, uploads
    v.ready = true;
    resize();
    await calm(urgent);
    await renderer.compileAsync(scene, camera);
    await calm(urgent);
    step(0, performance.now());
    renderer.render(scene, camera);
    if (!shown) { shown = true; host.classList.add('has-gl'); }
    v.dirty = true;
    wake();
  }

  // ---------------------------------------------------------------- sizes
  function resize() {
    const r = host.getBoundingClientRect();
    if (!r.width || !r.height) return;
    v.w = r.width; v.h = r.height;
    // a large box draws at a lower pixel ratio (the refraction pass costs per pixel)
    const area = r.width * r.height;
    const dpr = Math.min(DPR, area > 500000 ? 1.25 : area > 300000 ? 1.5 : 2);
    v.cw = Math.round(r.width * (1 + PAD.l + PAD.r) * dpr);
    v.ch = Math.round(r.height * (1 + PAD.t + PAD.b) * dpr);
    // room on the right of the box up to the page edge, as a share of the box width
    v.roomR = Math.max(0.05, (document.documentElement.clientWidth - r.right - 6) / r.width);
    if (canvas.width !== v.cw || canvas.height !== v.ch) renderer.setSize(v.cw, v.ch, false);
    readLayout();
    platesKey = '';
    if (v.ready) { fitCamera(); v.dirty = true; }
  }
  const ro = new ResizeObserver(() => { resize(); wake(); });
  ro.observe(host);

  // ---------------------------------------------------------------- input
  const tmpV = new THREE.Vector3(), tmpQ = new THREE.Quaternion(), tmpQ2 = new THREE.Quaternion();
  function turnBy(dx, dy, dt) {
    // trackball: a drag of the whole box turns the block by about 200°
    const k = 3.4 / Math.max(160, Math.min(v.w, v.h) + 120);
    const ang = Math.hypot(dx, dy) * k;
    if (ang < 1e-6) return;
    tmpV.set(dy, dx, 0).normalize().applyQuaternion(camera.quaternion);
    tmpQ.setFromAxisAngle(tmpV, ang);
    v.q.premultiply(tmpQ).normalize();
    v.omega.lerp(tmpV.clone().multiplyScalar(ang / Math.max(dt, 1 / 120)), 0.5);
  }

  (function bindInput() {
    const el = host;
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
      turnBy(e.clientX - lx, e.clientY - ly, (now - lt) / 1000);
      lx = e.clientX; ly = e.clientY; lt = now;
      v.lastTouch = now;
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      clearTimeout(hold);
      id = null; pending = false; v.grab = false;
      el.classList.remove('is-dragging');
      v.lastTouch = performance.now();
      if (e.pointerType !== 'mouse') v.hoverGoal = 0;
      // the last move decides the throw: a pause before letting go stops it
      if (performance.now() - lt > 90) v.omega.multiplyScalar(0.1);
      if (!moved && e.type === 'pointerup') v.omega.set(0, 4.2, 0);
      wake();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // a held block keeps the page still under the finger
    el.addEventListener('touchmove', (e) => { if (v.grab) e.preventDefault(); }, { passive: false });
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { v.hoverGoal = 1; wake(); } });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !v.grab) { v.hoverGoal = 0; v.pointer.x = v.pointer.y = 0; wake(); } });
    el.addEventListener('dragstart', (e) => e.preventDefault());
  })();

  // ---------------------------------------------------------------- the fact plates on the ring
  const sec = host.closest('.data2');
  const plates = sec ? [...sec.querySelectorAll('.d-facts > div')] : [];
  const ring = sec && sec.querySelector('.d-ring');
  if (ring) ro.observe(ring);
  const PLATE_AT = [Math.PI, -Math.PI / 3, Math.PI / 3];  // back, front left, front right
  const up = new THREE.Vector3();
  let yaw = 0, prevTwist = 0, platesKey = '';
  function placePlates() {
    if (!plates.length) return;
    // twist of the block about the vertical (continuous) and its tip towards the viewer
    tmpQ2.copy(v.q).multiply(idle.quaternion);
    const tw = 2 * Math.atan2(tmpQ2.y, tmpQ2.w);
    let d = tw - prevTwist;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    prevTwist = tw; yaw += d;
    up.set(0, 1, 0).applyQuaternion(tmpQ2);
    const tip = Math.asin(Math.max(-1, Math.min(1, up.z)));
    // the plates are only restyled when the turn has changed
    const key = yaw.toFixed(4) + ' ' + tip.toFixed(4);
    if (key === platesKey) return;
    platesKey = key;
    const R = Math.max(0, Math.min(look.rb ? look.rb * look.boxW : Math.min(look.rMax, look.ringW * look.r), look.room));
    const tilt0 = THREE.MathUtils.degToRad(look.tilt), tilt = tilt0 + tip * 0.45;
    const y0 = look.clear ? R * Math.sin(tilt0) * 0.95 - look.clear * look.boxH - look.plateH / 2 - 14 : look.y;
    plates.forEach((el, i) => {
      const a = PLATE_AT[i] + yaw;
      const x = R * Math.sin(a), z = R * Math.cos(a);
      el.style.setProperty('--px', x.toFixed(1) + 'px');
      el.style.setProperty('--py', (z * Math.sin(tilt) * 0.95 + y0).toFixed(1) + 'px');
      el.style.setProperty('--ps', (1 + (z / R) * 0.1).toFixed(3));
      el.style.setProperty('--po', (0.74 + 0.26 * (z / R + 1) / 2).toFixed(3));
      el.style.setProperty('--pz', z < -R * 0.2 ? 1 : 3);
      el.style.setProperty('--pr', (Math.sin(a) * -14).toFixed(2) + 'deg');
      el.style.setProperty('--glow', Math.pow(Math.max(0, -Math.cos(a)), 3).toFixed(3));
      el.style.setProperty('--pm', (Math.sin(a) * 10).toFixed(1) + 'px');
      el.classList.toggle('is-front', z / R > 0.82);
    });
  }

  // ---------------------------------------------------------------- motion of each frame
  const rest = new THREE.Quaternion();
  const corner = new THREE.Vector3();
  function step(dt, now) {
    v.t += dt;
    const idleT = now - v.lastTouch;
    v.hover += (v.hoverGoal - v.hover) * Math.min(1, dt * 6);
    // throw: spin on with the last speed, slowing down
    if (!v.grab) {
      const w = v.omega.length();
      if (w > 1e-4) {
        tmpQ.setFromAxisAngle(tmpV.copy(v.omega).divideScalar(w), w * dt);
        v.q.premultiply(tmpQ).normalize();
        v.omega.multiplyScalar(Math.exp(-dt * (reduce ? 8 : 2.4)));
      }
      // after a pause the block turns back to its pose and sets down
      if (idleT > 2200 && w < 0.6) {
        v.q.slerp(rest, 1 - Math.exp(-dt * 1.7));
        if (v.q.angleTo(rest) < 0.002) v.q.identity();
      }
    }
    spinner.quaternion.copy(v.q);
    // pointer tilt (mouse over the block)
    const tx = v.grab ? 0 : v.pointer.y * 0.22, ty = v.grab ? 0 : v.pointer.x * 0.35;
    v.tiltX += (tx - v.tiltX) * Math.min(1, dt * 5);
    v.tiltY += (ty - v.tiltY) * Math.min(1, dt * 5);
    const sway = reduce ? 0 : 1;
    idle.rotation.set(v.tiltX + sway * 0.025 * Math.sin(v.t * 0.7 + v.seed), v.tiltY + sway * 0.05 * Math.sin(v.t * 0.45 + v.seed * 2), 0);
    // lift: the lowest box corner stays above the floor; hover adds a clear lift
    idle.updateMatrix();
    let low = 0;
    tmpQ2.copy(v.q).multiply(idle.quaternion);
    for (const c of v.corners) { corner.copy(c).applyQuaternion(tmpQ2); low = Math.min(low, corner.y); }
    const need = Math.max(0, v.restLow - low);
    const float = reduce ? 0 : 0.012 * v.radius * (1 - Math.cos(v.t * 1.1 + v.seed)) * 0.5;
    const goal = need + float + v.hover * 0.16 * v.radius + (v.grab ? 0.05 * v.radius : 0);
    v.lift = goal > v.lift ? v.lift + (goal - v.lift) * Math.min(1, dt * 14) : v.lift + (goal - v.lift) * Math.min(1, dt * 4);
    v.lift = Math.max(v.lift, need);
    lifter.position.y = v.center.y + v.lift;
    resinBottom.value.set(lifter.position.y + v.restLow, lifter.position.y + v.restLow + v.size.y * RESIN_PATH.band);
    placePlates();
  }

  // ---------------------------------------------------------------- loop
  let raf = 0, last = 0, shown = false;
  function wake() {
    if (raf || lost) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    if (!v.ready || !v.visible || !v.cw) return;
    const moving = !reduce || v.grab || v.omega.lengthSq() > 1e-4 || v.q.angleTo(rest) > 0.002 || Math.abs(v.hover - v.hoverGoal) > 0.01;
    if (!moving && !v.dirty) return;
    v.dirty = false;
    step(dt, now);
    renderer.render(scene, camera);
    if (!shown) { shown = true; host.classList.add('has-gl'); }
    raf = requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- start
  host.insertBefore(canvas, host.firstChild);
  load().catch((err) => { console.warn('3D view', err); });
  new IntersectionObserver((es) => { v.near = es.some((e) => e.isIntersecting); }, { rootMargin: '100% 0px' }).observe(host);
  new IntersectionObserver((es) => {
    es.forEach((e) => {
      v.visible = e.isIntersecting;
      if (v.visible) { resize(); v.dirty = true; }
    });
    wake();
  }, { rootMargin: '200px 0px' }).observe(host);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}
