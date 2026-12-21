// pur4mance · objects on white in real time (three.js): free, once, mail, check, level
// The light of the Blender studio is baked into each object (3d/bake_glb.py, Cycles on the CPU):
//   img/models/NAME.glb          the parts, one UV atlas, and a floor plane for the shadow
//   img/models/NAME-sun.jpg      R / B: sun visibility (red / blue light), G: occlusion between the parts
//   img/models/NAME-amb.jpg      light without the direct sun; on the orange parts: the light seen through the plastic
//   img/models/NAME-floor.webp   the floor shadow (as the sprite shadows)
//   img/models/baked.json        camera of the still and the encode ranges
// At run time: one sun (no shadow map), the studio HDR for reflections, AgX like Blender, and the page grade
// (grade.py) at the end of the shader. No post effects. One WebGL context for all objects: each object is drawn
// in turn and copied to its own 2D canvas in the figure, so the page keeps its layers. Only objects in view are drawn,
// and only while something moves. The heavy first steps (light, textures, shaders, a first frame) run one by one
// in idle time while the page is not scrolling, so they are done before an object comes into view. Drag turns an object about any axis (trackball, with inertia); on touch a sideways
// drag or a short hold takes it, a vertical swipe scrolls the page. The still images stay as the poster and fallback.
import * as THREE from 'three';
import { GLTFLoader } from '../vendor/three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from '../vendor/three/examples/jsm/loaders/HDRLoader.js';

const BASE = new URL('./', import.meta.url).href;
const MODELS = BASE + 'img/models/';
export const BAKED = new Set(['free', 'once', 'mail', 'check', 'level']);
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const lin = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace);

// idle time while the page does not scroll (a scroll frame must not wait for a texture upload or a shader);
// urgent(): the object is close to the screen, the step runs now
let lastScroll = -1e9;
['scroll', 'wheel', 'touchmove'].forEach((t) => addEventListener(t, () => { lastScroll = performance.now(); }, { passive: true, capture: true }));
const calm = (urgent) => new Promise((res) => {
  const later = () => (window.requestIdleCallback ? requestIdleCallback(go, { timeout: 500 }) : setTimeout(go, 60));
  const go = () => { if ((urgent && urgent()) || performance.now() - lastScroll > 350) res(); else setTimeout(later, 100); };
  later();
});

// ---------------------------------------------------------------- renderer (one, off screen)
let renderer = null;
try {
  const c = document.createElement('canvas');
  if (c.getContext('webgl2')) {
    renderer = new THREE.WebGLRenderer({ canvas: c, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance' });
  }
} catch (e) { renderer = null; }

const figs = [...document.querySelectorAll('.obj3d[data-spin]')].filter((f) => BAKED.has(f.dataset.spin));
if (renderer && figs.length) start();

function start() {
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.AgXToneMapping;            // Blender: AgX, look Base Contrast, exposure 0.32
  renderer.toneMappingExposure = Math.pow(2, 0.32);
  renderer.autoClear = false;
  const glc = renderer.domElement;
  let glW = 0, glH = 0, lost = false;
  glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; views.forEach((v) => v.fig.classList.remove('has-gl3')); });

  // ---------------------------------------------------------------- the page grade (grade.py) as GLSL
  const GRADE = /* glsl */`
vec3 pgRgb2hsv( vec3 c ) {
  float mx = max( c.r, max( c.g, c.b ) );
  float d = mx - min( c.r, min( c.g, c.b ) );
  float h = 0.0;
  if ( d > 1e-6 ) {
    if ( mx == c.r ) h = ( c.g - c.b ) / d;
    else if ( mx == c.g ) h = 2.0 + ( c.b - c.r ) / d;
    else h = 4.0 + ( c.r - c.g ) / d;
    h = fract( h / 6.0 );
  }
  return vec3( h, mx > 1e-6 ? d / mx : 0.0, mx );
}
vec3 pgHsv2rgb( vec3 c ) {
  vec3 p = abs( fract( c.xxx + vec3( 1.0, 2.0 / 3.0, 1.0 / 3.0 ) ) * 6.0 - 3.0 );
  return c.z * mix( vec3( 1.0 ), clamp( p - 1.0, 0.0, 1.0 ), c.y );
}
vec3 pageGrade( vec3 c ) {
  // lift the whites like the hero grade, then pull warm saturated colours to amber orange
  c = clamp( pow( max( c * ( 255.0 / 228.0 ), 0.0 ), vec3( 0.9 ) ) * ( 250.0 / 255.0 ), 0.0, 1.0 );
  vec3 h = pgRgb2hsv( c );
  const float HUE = 29.0 / 360.0;
  float hx = h.x;
  if ( hx - HUE > 0.5 ) hx -= 1.0; else if ( HUE - hx > 0.5 ) hx += 1.0;
  float w = clamp( 1.0 - ( abs( hx - HUE ) - 0.04 ) / 0.08, 0.0, 1.0 ) * clamp( ( h.y - 0.05 ) / 0.12, 0.0, 1.0 );
  h = vec3( fract( hx + ( HUE - hx ) * w * 0.85 ), clamp( h.y * ( 1.0 + 2.0 * w ), 0.0, 1.0 ), clamp( h.z * ( 1.0 + 0.05 * w ), 0.0, 1.0 ) );
  return pgHsv2rgb( h );
}`;

  // ---------------------------------------------------------------- baked material
  // lightMap slot = ambient bake (sqrt-encoded), aoMap slot = sun visibility + occlusion.
  // uFreeSun / uFreeAmb fade the bake out as the object turns away from its baked pose.
  // neutral: a white part under parts that come and go (the check's ticks): their tinted shadow and orange glow are
  // left out (red sun visibility on all channels, grey ambient). uLive: a part that moves far from its baked place
  // is lit in real time only.
  function bakedMaterial(params, maps, u, orange, neutral) {
    const m = new THREE.MeshStandardMaterial(params);
    m.lightMap = maps.amb;
    m.aoMap = maps.sun;
    m.userData.u = u;
    u.uLive = u.uLive || { value: 0 };
    m.customProgramCacheKey = () => (orange ? 'baked-orange' : neutral ? 'baked-neutral' : 'baked');
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
uniform float uFreeSun; uniform float uFreeAmb; uniform float uLive; uniform float uAmbScale; uniform vec3 uGlow; uniform vec3 uGlassCap;
${GRADE}`)
        .replace('#include <lights_fragment_begin>', `
vec4 bkS = texture2D( aoMap, vAoMapUv );
${neutral ? 'bkS.b = bkS.r;' : ''}
bkS = mix( bkS, vec4( 1.0 ), uLive );
float bkAO = bkS.g;
vec3 sunVis = mix( vec3( bkS.r, bkS.r - ( bkS.r - bkS.b ) * 0.543, bkS.b ), vec3( 1.0 ), uFreeSun );
` + THREE.ShaderChunk.lights_fragment_begin.replaceAll('RE_Direct( directLight,', 'directLight.color *= sunVis; RE_Direct( directLight,'))
        .replace('#include <lights_fragment_maps>', `
#if defined( RE_IndirectDiffuse )
  vec3 bkA = texture2D( lightMap, vLightMapUv ).rgb;
  bkA = bkA * bkA * uAmbScale;
  ${neutral ? 'bkA = vec3( dot( bkA, vec3( 0.2126, 0.7152, 0.0722 ) ) );' : ''}
  iblIrradiance += ${orange ? 'getIBLIrradiance( geometryNormal ) * bkAO' : 'mix( bkA, getIBLIrradiance( geometryNormal ) * bkAO, uFreeAmb )'};
#endif
#if defined( RE_IndirectSpecular )
  radiance += getIBLRadiance( geometryViewDir, geometryNormal, material.roughness )
    * computeSpecularOcclusion( saturate( dot( geometryNormal, geometryViewDir ) ), bkAO, material.roughness );
#endif`)
        .replace('#include <aomap_fragment>', orange ? `
  // the light Cycles saw through the plastic, kept the deep orange of the grade, under the real-time gloss
  float oF = 0.045 + 0.955 * pow( 1.0 - saturate( dot( geometryNormal, geometryViewDir ) ), 5.0 );
  vec3 glass = bkA * RECIPROCAL_PI * uGlow;
  glass.r = min( glass.r, uGlassCap.x );
  glass.g = min( glass.g, glass.r * uGlassCap.y );
  glass.b = min( glass.b, glass.r * uGlassCap.z );
  reflectedLight.indirectDiffuse += glass * ( 1.0 - oF );` : '')
        .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb = pageGrade( gl_FragColor.rgb );');
    };
    return m;
  }

  // materials of scenes.py, by Blender material name
  const MATS = {
    'aluminium-white': { color: lin(0.86, 0.86, 0.86), metalness: 1, roughness: 0.30 },
    'satin-white': { color: lin(0.90, 0.90, 0.895), metalness: 0, roughness: 0.45 },
    'paper': { color: lin(0.95, 0.95, 0.95), metalness: 0, roughness: 0.8 },
    'line-grey': { color: lin(0.74, 0.74, 0.74), metalness: 0, roughness: 0.6 },
    'ink': { color: lin(0.05, 0.05, 0.05), metalness: 0, roughness: 0.5 },
    'bubble': { color: lin(0.98, 0.97, 0.94), metalness: 0, roughness: 0.35 },
  };
  // the clear orange plastic: no transmission pass; the baked light through it, the gloss in real time
  const ORANGE = { color: lin(0, 0, 0), metalness: 0, roughness: 0.05 };
  const GLOW = lin(1.6, 1.5, 1.5);
  const GLASS_CAP = new THREE.Vector3(0.9, 0.28, 0.02);
  // sun of clear_studio(): from (-8, -1.6, 4) towards (0.3, 0.6, 0.5) in Blender axes, 5.4 W/m2
  const SUN_DIR = new THREE.Vector3(-8.3, 3.5, 2.2).normalize();
  const SUN_COLOR = lin(1.0, 0.985, 0.96);

  // ---------------------------------------------------------------- shared resources (loaded with the first object)
  let shared = null;
  const getShared = (urgent) => shared || (shared = (() => {
    const env = fetch(MODELS + 'studio.hdr').then((r) => r.arrayBuffer()).then(async (buf) => {
      await calm(urgent);
      const t = new HDRLoader().createDataTexture(buf);
      await calm(urgent);
      const pmrem = new THREE.PMREMGenerator(renderer);
      t.mapping = THREE.EquirectangularReflectionMapping;
      const e = pmrem.fromEquirectangular(t).texture;
      t.dispose();
      pmrem.dispose();
      return e;
    });
    const info = fetch(MODELS + 'baked.json').then((r) => r.json());
    return Promise.all([env, info]);
  })());
  // the images are decoded off the main thread (ImageBitmap); Safari keeps the plain image loader
  const bitmaps = typeof createImageBitmap !== 'undefined' && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const texLoader = bitmaps ? new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none' }) : new THREE.TextureLoader();
  const tex = (url, color) => texLoader.loadAsync(url).then((img) => {
    const t = bitmaps ? new THREE.Texture(img) : img;
    t.flipY = false;
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  });

  // ---------------------------------------------------------------- loops of the check and the mail
  // These two do not take the one turn; a short story plays in a loop while they are in view (drag still turns them).
  // anim(v, t): the pose at time t (s) of the loop. fit: loop times whose poses the framing must hold.
  const clamp01 = (x) => Math.min(1, Math.max(0, x));
  const easeIn = (u) => { u = clamp01(u); return u * u * u; };
  const backOut = (u, s = 1.5) => { u = clamp01(u) - 1; return 1 + (s + 1) * u * u * u + s * u * u; };
  const bump = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u));
  const bbox = (o) => o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox);
  // a matte material lit in real time (no bake), with the page grade: the sheet of the mail
  const liveMat = (color, rough, clip) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: 0, transparent: true, clippingPlanes: clip });
    m.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + GRADE)
        .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\ngl_FragColor.rgb = pageGrade( gl_FragColor.rgb );');
    };
    m.customProgramCacheKey = () => 'live-graded';
    return m;
  };
  const LOOPS = {
    // the three boxes are ticked one after another: each tick grows from its corner with a small overshoot and the
    // box dips; all three hold, then clear together, and it starts again
    check: {
      T: 5.0, fit: [3.5],
      setup(v, root) {
        const find = (n) => root.getObjectByName(n) || root.getObjectByName(n.replace(/(\d{3})$/, '.$1'));
        const t0 = find('tick'), t1 = find('tick001');
        const boxes = ['box', 'box001', 'box002'].map(find);
        if (!t0 || !t1 || boxes.some((b) => !b)) return;
        // the model has no tick on the third box: a copy of the second, one row further
        const t2 = t1.clone();
        t2.material = v.mk('orange-plastic');
        t2.position.add(t1.position).sub(t0.position);
        t1.parent.add(t2);
        // each tick grows from the lower corner of its short stroke
        const CORNER = new THREE.Vector3(-0.0165, -0.011, 0.0423);
        v.ticks = [t0, t1, t2].map((t, i) => {
          const p = new THREE.Group();
          t.parent.add(p);
          p.position.copy(t.position).add(CORNER);
          p.add(t);
          t.position.copy(CORNER).negate();
          return { p, y: p.position.y, box: boxes[i], by: boxes[i].position.y };
        });
      },
      anim(v, t) {
        if (!v.ticks) return;
        v.ticks.forEach((k, i) => {
          const on = 0.35 + i * 0.62;
          let g = t < on ? 0 : backOut((t - on) / 0.46);
          g *= 1 - easeIn((t - 3.95 - i * 0.08) / 0.32);
          k.p.scale.setScalar(Math.max(g, 1e-4));
          k.p.visible = g > 1e-3;
          const d = -0.007 * bump((t - on + 0.04) / 0.36);
          k.p.position.y = k.y + d;
          k.box.position.y = k.by + d;
        });
      },
    },
    // the flap opens with its seal, a sheet slides in, the flap shuts and the seal is pressed down (a small squash),
    // the envelope slides off a little as it is sent and comes back
    mail: {
      T: 6.0, fit: [0, 0.85, 1.25, 4.5],
      setup(v, root) {
        const flap = root.getObjectByName('flap'), seal = root.getObjectByName('seal'), env = root.getObjectByName('envelope');
        if (!flap || !seal || !env) return;
        const g = bbox(flap);
        // the hinge: the wide back edge of the flap, on the top face of the envelope
        const hinge = new THREE.Group();
        flap.parent.add(hinge);
        hinge.position.set(flap.position.x, flap.position.y + g.min.y, flap.position.z + g.min.z);
        hinge.add(flap);
        flap.position.set(0, -g.min.y, -g.min.z);
        hinge.attach(seal);
        const top = env.position.y + bbox(env).max.y;
        // under the open flap: the inside of the envelope, a thin grey shape (the bake there is dark), round at the
        // tip where the seal sat
        const pocketM = liveMat(lin(0.74, 0.74, 0.74), 0.7);
        pocketM.transparent = false;
        const pocket = new THREE.Group();
        const tri = new THREE.Mesh(flap.geometry, pocketM);
        tri.position.copy(hinge.position).add(flap.position);
        tri.scale.y = 0.15;
        tri.position.y = top + 0.0006 - g.min.y * 0.15;
        const sb = bbox(seal);
        const disc = new THREE.Mesh(new THREE.CylinderGeometry(sb.max.x * 1.08, sb.max.x * 1.08, 0.0012, 48), pocketM);
        disc.position.set(seal.position.x, top + 0.0006, seal.position.z + hinge.position.z);
        pocket.add(tri, disc);
        hinge.parent.add(pocket);
        // the sheet is cut at the top face of the envelope (it goes inside)
        const plane = new THREE.Plane();
        const sheetM = liveMat(lin(1, 1, 0.995), 0.75, [plane]);
        sheetM.emissive = lin(0.16, 0.16, 0.16);
        const lineM = liveMat(lin(0.42, 0.42, 0.42), 0.6, [plane]);
        const SH = 0.36;
        const sheet = new THREE.Mesh(new THREE.BoxGeometry(0.6, SH, 0.005), sheetM);
        [[0.42, 0.11], [0.42, 0.07], [0.3, 0.03], [0.42, -0.01], [0.24, -0.05]].forEach(([w, y]) => {
          const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.016, 0.002), lineM);
          l.position.set(-0.23 + w / 2, y, 0.0035);
          sheet.add(l);
        });
        // it leans back towards the camera and slides along its own height into the opening at the hinge
        sheet.rotation.x = THREE.MathUtils.degToRad(-30);
        hinge.parent.add(sheet);
        const axis = new THREE.Vector3(0, 1, 0).applyEuler(sheet.rotation);
        v.mail = { hinge, seal, sy: seal.position.y, sh: bbox(seal).max.y, sheet, sheetM, lineM, plane, top, pocket, axis, SH,
          base: new THREE.Vector3(0, top, hinge.position.z + 0.06), env, flapMat: flap.material, sealMat: seal.material };
      },
      anim(v, t) {
        const M = v.mail;
        if (!M) return;
        // the flap: opens 0.4-1.3 s; shuts 2.5-3.15 s, faster at the end; open, it is lit in real time only
        const c = clamp01((t - 2.5) / 0.65);
        const a = t < 2.5 ? ease((t - 0.4) / 0.9) : 1 - c * c * (2 - c) * 0.5 - c * c * 0.5;
        // the seal is pressed down as the flap shuts (3.15-3.5 s): squash about its bottom
        const press = bump((t - 3.13) / 0.36);
        M.seal.scale.set(1 + 0.16 * press, 1 - 0.32 * press, 1 + 0.16 * press);
        M.seal.position.y = M.sy - M.sh * 0.32 * press;
        M.hinge.rotation.x = -THREE.MathUtils.degToRad(158) * a;
        M.flapMat.userData.live = M.sealMat.userData.live = smooth(0.05, 0.4, a);
        M.pocket.visible = a > 0.004;
        // the sheet: comes in from above (1.15-1.45 s) and slides down into the envelope (1.2-2.45 s)
        const s = ease((t - 1.2) / 1.25);
        const fade = clamp01((t - 1.15) / 0.3) * (t > 2.45 ? 0 : 1);
        M.sheet.visible = fade > 0;
        M.sheet.position.copy(M.axis).multiplyScalar(M.SH / 2 + 0.03 - (M.SH + 0.06) * s).add(M.base);
        M.sheetM.opacity = M.lineM.opacity = fade;
        // the pressed seal: the envelope gives a little; sent: it slides off and comes back (4.0-5.2 s)
        const up = t < 4.5 ? ease((t - 4.0) / 0.5) : 1 - ease((t - 4.5) / 0.7);
        v.idle.position.set(0.09 * up, -0.005 * press, -0.035 * up);
        // the shadow goes along
        if (v.floor) {
          if (v.floorAt === undefined) v.floorAt = v.floor.position.clone();
          v.floor.position.copy(tV.copy(v.idle.position).setY(0).applyQuaternion(v.q)).add(v.floorAt);
        }
      },
      frame(v) {
        // the cut plane follows the top face of the envelope as the object turns
        const M = v.mail;
        if (!M) return;
        M.env.parent.updateWorldMatrix(true, false);
        M.plane.setFromNormalAndCoplanarPoint(UP, tV.set(0, M.top - 0.001, 0)).applyMatrix4(M.env.parent.matrixWorld);
      },
    },
  };
  renderer.localClippingEnabled = true;

  // framing: the object and its shadow in the middle of the figure, about three quarters of it
  // (a small render of the poses in LOOPS[name].fit; the box of its drawn pixels)
  function fit(v, L) {
    const W = 320, H = Math.round(W / v.aspect);
    const rt = new THREE.WebGLRenderTarget(W, H);
    const px = new Uint8Array(W * H * 4);
    const boxes = [];
    for (const t of L.fit) {
      let x0 = W, x1 = -1, y0 = H, y1 = -1;
      v.at = t;
      step(v, 0, performance.now());
      renderer.setRenderTarget(rt);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, W, H);
      renderer.clear();
      renderer.render(v.scene, v.cam);
      renderer.readRenderTargetPixels(rt, 0, 0, W, H, px);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (px[(y * W + x) * 4 + 3] > 40) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
      // as fractions of the frame, top down (the rows of the render target run bottom up)
      if (x1 >= 0) boxes.push([x0 / W, 1 - (y1 + 1) / H, (x1 + 1) / W, 1 - y0 / H]);
    }
    renderer.setRenderTarget(null);
    rt.dispose();
    if (!boxes.length) return;
    // the first pose (the one at rest) sits in the middle; the other poses must stay in the frame
    const [b0] = boxes;
    const cx = (b0[0] + b0[2]) / 2, cy = (b0[1] + b0[3]) / 2;
    let z = Math.min(0.78 / (b0[2] - b0[0]), 0.74 / (b0[3] - b0[1]), 1.8);
    for (const b of boxes) z = Math.min(z, 0.47 / Math.max(cx - b[0], b[2] - cx, cy - b[1], b[3] - cy));
    const FW = 1000, FH = 1000 / v.aspect;
    v.cam.setViewOffset(FW, FH, cx * FW - FW / z / 2, cy * FH - FH / z / 2, FW / z, FH / z);
  }

  // ---------------------------------------------------------------- views
  const views = [];
  const tV = new THREE.Vector3(), tQ = new THREE.Quaternion(), qAll = new THREE.Quaternion(), up = new THREE.Vector3();
  const REST = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const ease = (u) => { u = Math.min(1, Math.max(0, u)); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; };

  async function build(v) {
    const urgent = () => v.near;
    const [[env, all], gltf, sun, amb, floor] = await Promise.all([getShared(urgent),
      fetch(MODELS + v.name + '.glb').then((r) => r.arrayBuffer()).then(async (buf) => { await calm(urgent); return new GLTFLoader().parseAsync(buf, MODELS); }),
      tex(MODELS + v.name + '-sun.jpg'), tex(MODELS + v.name + '-amb.jpg'), tex(MODELS + v.name + '-floor.webp', true),
    ]);
    await calm(urgent);
    const info = all[v.name];
    const scene = new THREE.Scene();
    scene.environment = env;
    const light = new THREE.DirectionalLight(SUN_COLOR, 5.4);
    light.position.copy(SUN_DIR).multiplyScalar(10);
    scene.add(light);

    const root = gltf.scene;
    const maps = { sun, amb };
    v.mats = [];
    let floorMesh = null;
    const mk = (mn) => {
      const orange = mn.startsWith('orange');
      const u = { uFreeSun: { value: 0 }, uFreeAmb: { value: 0 },
        uAmbScale: { value: Math.PI * (orange ? info.glassMax : info.ambMax) },
        uGlow: { value: GLOW }, uGlassCap: { value: GLASS_CAP } };
      const m = bakedMaterial(orange ? ORANGE : (MATS[mn] || MATS['satin-white']), maps, u, orange, (v.name === 'check' || v.name === 'mail') && !orange);
      m.userData.live = 0;
      v.mats.push(m);
      return m;
    };
    v.mk = mk;
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mn = ((o.material && o.material.name) || '').replace(/\.\d+$/, '');
      if (mn === 'floor-shadow') { floorMesh = o; return; }
      o.material = mk(mn);
      // the level's bubble runs inside the clear vial: drawn over it
      if (mn === 'bubble') {
        o.material = new THREE.MeshBasicMaterial({ color: lin(1.0, 0.78, 0.5), transparent: true, opacity: 0.55, depthTest: false });
        o.renderOrder = 5;
        v.mats.pop();
      }
    });
    if (floorMesh) {
      floorMesh.material = new THREE.MeshBasicMaterial({ map: floor, transparent: true, depthWrite: false, toneMapped: false });
      floorMesh.renderOrder = -1;
      floorMesh.removeFromParent();
    }
    // the level: the right end lifts, the bubble runs to it (the loop of scenes.py, 3 s)
    if (v.name === 'level') {
      v.lift = root.getObjectByName('lift');
      v.bubble = root.getObjectByName('bubble');
      if (v.bubble) v.bubbleX = v.bubble.position.x;
    }
    // the clipboard ticks its boxes, the envelope takes a sheet and is sealed (loops, below)
    if (LOOPS[v.name]) LOOPS[v.name].setup(v, root);

    // turn about the middle of the object
    root.updateMatrixWorld(true);
    const box = new THREE.Box3();
    root.traverse((o) => { if (o.isMesh) box.expandByObject(o); });
    const ctr = box.getCenter(new THREE.Vector3());
    v.spinner = new THREE.Group();
    v.idle = new THREE.Group();
    v.spinner.position.copy(ctr);
    root.position.sub(ctr);
    scene.add(v.spinner); v.spinner.add(v.idle); v.idle.add(root);
    if (floorMesh) scene.add(floorMesh);
    v.floor = floorMesh;
    v.rest = ctr.clone();
    v.restLow = box.min.y - ctr.y;
    v.corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      v.corners.push(new THREE.Vector3(x, y, z).sub(ctr));
    }

    const cam = new THREE.PerspectiveCamera(20, v.aspect, 0.05, 50);
    cam.position.fromArray(info.pos);
    cam.lookAt(new THREE.Vector3().fromArray(info.target));
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(info.fovH) / 2) / v.aspect));
    cam.updateProjectionMatrix();
    v.scene = scene;
    v.cam = cam;
    // upload the textures, compile the shaders (in parallel where the driver can) and draw a first frame,
    // each in its own idle slot
    await calm(urgent);
    [sun, amb, floor].forEach((t) => renderer.initTexture(t));
    await calm(urgent);
    await renderer.compileAsync(scene, cam);
    await calm(urgent);
    resize(v);
    const L = LOOPS[v.name];
    if (L) { fit(v, L); v.at = reduce ? L.fit[0] : 0; }
    v.ready = true;
    step(v, 0, performance.now());
    draw(v);
    if (v.turnWanted) { v.turnWanted = false; turn(v); }
    v.dirty = true;
    wake();
  }

  function resize(v) {
    const r = { width: v.canvas.offsetWidth || v.fig.offsetWidth };   // the canvas may be drawn larger than its figure
    if (!r.width) return;
    // the canvas keeps the still's proportions; CSS fits it to the figure as it does the still
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (r.width * r.width / v.aspect * dpr * dpr > 900000) dpr = Math.min(dpr, 1.5);
    const w = Math.round(r.width * dpr), h = Math.round(r.width / v.aspect * dpr);
    if (v.canvas.width !== w || v.canvas.height !== h) { v.canvas.width = w; v.canvas.height = h; v.dirty = true; }
    v.w = r.width;
  }

  // ---------------------------------------------------------------- input: trackball with inertia
  function bindInput(v) {
    const el = v.fig;
    let id = null, sx = 0, sy = 0, lx = 0, ly = 0, lt = 0, moved = false, hold = 0, pending = false;
    const take = (e) => {
      pending = false;
      v.grab = true;
      v.omega.set(0, 0, 0);
      v.turnT = 0;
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
      hold = setTimeout(() => { if (pending && id !== null) take(e); }, 260);
    });
    el.addEventListener('pointermove', (e) => {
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
      // a drag across the object turns it by about 200 degrees
      const ang = Math.hypot(e.clientX - lx, e.clientY - ly) * 3.4 / Math.max(160, v.w + 120);
      if (ang > 1e-6) {
        tV.set(e.clientY - ly, e.clientX - lx, 0).normalize().applyQuaternion(v.cam.quaternion);
        tQ.setFromAxisAngle(tV, ang);
        v.q.premultiply(tQ).normalize();
        v.omega.lerp(tV.clone().multiplyScalar(ang / Math.max((now - lt) / 1000, 1 / 120)), 0.5);
      }
      lx = e.clientX; ly = e.clientY; lt = now;
      v.lastTouch = now;
      wake();
    });
    const end = (e) => {
      if (e.pointerId !== id) return;
      clearTimeout(hold);
      const tap = pending || (!moved && v.grab);
      id = null; pending = false; v.grab = false;
      el.classList.remove('is-dragging');
      v.lastTouch = performance.now();
      if (performance.now() - lt > 90) v.omega.multiplyScalar(0.1);
      if (tap && e.type === 'pointerup' && !reduce) turn(v);
      wake();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    el.addEventListener('touchmove', (e) => { if (v.grab) e.preventDefault(); }, { passive: false });
    el.addEventListener('dragstart', (e) => e.preventDefault());
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !v.grab && !reduce) turn(v); });
  }

  // one full turn about the vertical (in view, on hover, on a tap), as the sprites did
  function turn(v) {
    if (LOOPS[v.name]) return;
    if (!v.ready) { v.turnWanted = true; return; }
    if (v.turnT) return;
    v.turnT = performance.now();
    wake();
  }

  // ---------------------------------------------------------------- motion of each frame
  function step(v, dt, now) {
    let moving = false;
    if (!v.grab) {
      const w = v.omega.length();
      if (w > 1e-4) {
        tQ.setFromAxisAngle(tV.copy(v.omega).divideScalar(w), w * dt);
        v.q.premultiply(tQ).normalize();
        v.omega.multiplyScalar(Math.exp(-dt * (reduce ? 8 : 2.4)));
        moving = true;
      }
      // after a pause the object turns back to its pose
      if (now - v.lastTouch > 2200 && w < 0.6 && v.q.angleTo(REST) > 0) {
        v.q.slerp(REST, 1 - Math.exp(-dt * 1.7));
        if (v.q.angleTo(REST) < 0.002) v.q.identity();
        moving = true;
      }
    } else moving = true;
    v.spinner.quaternion.copy(v.q);
    let yaw = 0;
    if (v.turnT) {
      const k = (now - v.turnT) / 1500;
      if (k >= 1) v.turnT = 0;
      else { yaw = 2 * Math.PI * (1 - Math.pow(1 - k, 3)); moving = true; }
    }
    v.idle.rotation.set(0, yaw, 0);
    const L = LOOPS[v.name];
    if (L) {
      if (!reduce) { v.at = (v.at + dt) % L.T; moving = true; }
      L.anim(v, v.at);
    }
    if (v.lift && !reduce) {
      const t = ((now / 1000) / 3) % 1;
      const a = t < 0.6 ? ease((t - 0.18) / 0.2) : 1 - ease((t - 0.6) / 0.16);
      const x = t < 0.62 ? ease((t - 0.24) / 0.22) : 1 - ease((t - 0.62) / 0.2);
      v.lift.rotation.z = THREE.MathUtils.degToRad(6) * a;
      if (v.bubble) v.bubble.position.x = v.bubbleX + 0.11 * x;
      moving = true;
    }
    // how far the object is from its baked pose: the baked sun shadow and light fade out
    qAll.copy(v.q).multiply(v.idle.quaternion);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(qAll.w)));
    up.copy(UP).applyQuaternion(qAll);
    const fSun = smooth(0.1, 0.7, ang), fAmb = smooth(0.12, 0.8, Math.acos(Math.min(1, up.y)));
    for (const m of v.mats) {
      const k = m.userData.live || 0;
      m.userData.u.uFreeSun.value = Math.max(fSun, k); m.userData.u.uFreeAmb.value = Math.max(fAmb, k); m.userData.u.uLive.value = k;
    }
    // a turned object stays on the floor: its lowest box corner never goes below it
    let low = 0;
    for (const c of v.corners) low = Math.min(low, tV.copy(c).applyQuaternion(qAll).y);
    v.spinner.position.y = v.rest.y + Math.max(0, v.restLow - low);
    if (v.floor) v.floor.material.opacity = 1 - 0.75 * fSun;
    if (L && L.frame) { v.spinner.updateMatrixWorld(true); L.frame(v); }
    return moving;
  }

  // ---------------------------------------------------------------- loop: only objects in view, only while they move
  let raf = 0, last = 0;
  function wake() {
    if (raf || lost) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }
  function draw(v) {
    const w = v.canvas.width, h = v.canvas.height;
    if (!w || !h || lost) return;
    if (w > glW || h > glH) {
      glW = Math.max(glW, w); glH = Math.max(glH, h);
      renderer.setPixelRatio(1);
      renderer.setSize(glW, glH, false);
    }
    renderer.setViewport(0, 0, w, h);
    renderer.setScissor(0, 0, w, h);
    renderer.setScissorTest(true);
    renderer.clear();
    renderer.render(v.scene, v.cam);
    // the drawing sits at the bottom left of the WebGL canvas
    const g = v.ctx;
    g.clearRect(0, 0, w, h);
    g.drawImage(glc, 0, glH - h, w, h, 0, 0, w, h);
    if (!v.shown) { v.shown = true; v.fig.classList.add('has-gl3'); }
  }
  function loop(now) {
    raf = 0;
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    let again = false;
    for (const v of views) {
      if (!v.ready || !v.visible) continue;
      const moving = step(v, dt, now);
      if (!moving && !v.dirty) continue;
      v.dirty = false;
      again = again || moving;
      draw(v);
    }
    if (again) raf = requestAnimationFrame(loop);
  }

  // ---------------------------------------------------------------- start: the objects are built one after the other
  // in idle time, in page order; one that comes near the screen goes first
  const queue = [];
  let building = false;
  const next = () => {
    if (building) return;
    const v = queue.find((x) => x.near) || queue[0];
    if (!v) return;
    queue.splice(queue.indexOf(v), 1);
    building = true;
    v.loading = true;
    build(v).catch((err) => console.warn('3D object', v.name, err)).then(() => { building = false; next(); });
  };
  figs.forEach((fig, i) => {
    const name = fig.dataset.spin;
    const sq = fig.hasAttribute('data-loop');
    const canvas = document.createElement('canvas');
    canvas.className = 'o-gl3';
    canvas.setAttribute('aria-hidden', 'true');
    fig.insertBefore(canvas, fig.querySelector('.badge'));
    const v = { name, fig, canvas, ctx: canvas.getContext('2d'), aspect: sq ? 1 : 640 / 462, idx: i,
      q: new THREE.Quaternion(), omega: new THREE.Vector3(), grab: false, lastTouch: -1e9, turnT: 0,
      ready: false, visible: false, near: false, dirty: true, shown: false, loading: false, introDone: false, at: 0 };
    views.push(v);
    queue.push(v);
    bindInput(v);
    // near: about one screen from view; its build steps no longer wait for the scroll to stop
    new IntersectionObserver((es) => {
      for (const e of es) { v.near = e.isIntersecting; if (v.near && !v.loading) next(); }
    }, { rootMargin: '100% 0px' }).observe(fig);
    new IntersectionObserver((es) => {
      for (const e of es) {
        v.visible = e.isIntersecting;
        if (v.visible) { resize(v); v.dirty = true; wake(); }
        // the first time it is well in view: one turn, as the sprites did
        if (e.intersectionRatio > 0.6 && !v.introDone && !reduce && !sq) {
          v.introDone = true;
          setTimeout(() => turn(v), (i % 4) * 160);
        }
      }
    }, { threshold: [0, 0.6, 1] }).observe(fig);
    new ResizeObserver(() => { resize(v); wake(); }).observe(fig);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { views.forEach((v) => { v.dirty = true; }); wake(); } });
  calm().then(next);
}
