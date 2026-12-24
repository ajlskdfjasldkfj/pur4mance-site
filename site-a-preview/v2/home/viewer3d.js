// pur4mance · data block: the resin block, drawn in real time (three.js)
// The host ( .data2 [data-model="resin"] ) gets a canvas with img/models/resin.glb.
// Drag turns the block about any axis (trackball, with inertia); it lifts off the floor while it turns
// and settles back after a pause. On touch, a sideways drag or a short hold takes the block;
// a vertical swipe scrolls the page. The three fact plates on the ring follow the turn.
// The block is a safe with a combination lock. The code is on the plates: 3 server locations, 0 third-party AI,
// 0 data passed on. A knock on the block does nothing (that is the point); the right code opens it into eight pieces,
// the part comes out, and the visitor picks where the data is kept: the safe closes again.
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
// waits until the driver has linked all programs, without blocking
const linked = async () => {
  const t0 = performance.now();
  while (renderer.info.programs.some((p) => !p.isReady()) && performance.now() - t0 < 6000) await new Promise((r) => setTimeout(r, 30));
};
// the blur of the shadow map as three.js r187 has it (WebGLShadowMap): the same text gives the same program
const VSM = [`void main() {
	gl_Position = vec4( position, 1.0 );
}`, `uniform sampler2D shadow_pass;
uniform vec2 resolution;
uniform float radius;
void main() {
	const float samples = float( VSM_SAMPLES );
	float mean = 0.0;
	float squared_mean = 0.0;
	float uvStride = samples <= 1.0 ? 0.0 : 2.0 / ( samples - 1.0 );
	float uvStart = samples <= 1.0 ? 0.0 : - 1.0;
	for ( float i = 0.0; i < samples; i ++ ) {
		float uvOffset = uvStart + i * uvStride;
		#ifdef HORIZONTAL_PASS
			vec2 distribution = texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( uvOffset, 0.0 ) * radius ) / resolution ).rg;
			mean += distribution.x;
			squared_mean += distribution.y * distribution.y + distribution.x * distribution.x;
		#else
			float depth = texture2D( shadow_pass, ( gl_FragCoord.xy + vec2( 0.0, uvOffset ) * radius ) / resolution ).r;
			mean += depth;
			squared_mean += depth * depth;
		#endif
	}
	mean = mean / samples;
	squared_mean = squared_mean / samples;
	float std_dev = sqrt( max( 0.0, squared_mean - mean * mean ) );
	gl_FragColor = vec4( mean, std_dev, 0.0, 1.0 );
}`];

// ---------------------------------------------------------------- the lock: state, words, keyboard (also without WebGL)
const CODE = [3, 0, 0];
const lock = host && (() => {
  const ring = host.closest('.data2').querySelector('.d-ring');
  const say = ring.querySelector('.d-say');
  const wheels = [...ring.querySelectorAll('.d-code [role="spinbutton"]')];
  const plates = [...ring.querySelectorAll('.d-facts > div')];
  const L = { ring, digits: wheels.map((w) => +w.textContent), open: false, used: false, knocks: 0, focus: -1, onSet: null, onOpen: null };
  const tell = (t) => { if (say.textContent !== t) say.textContent = t; };
  const right = (i) => L.digits[i] === CODE[i];
  L.right = right;
  function paint() {
    wheels.forEach((w, i) => { w.textContent = L.digits[i]; w.setAttribute('aria-valuenow', L.digits[i]); w.classList.toggle('is-right', right(i)); });
    plates.forEach((p, i) => p.classList.toggle('is-key', L.used && right(i)));
    ring.classList.toggle('is-open', L.open);
  }
  // user: false while the lock turns by itself
  L.set = (i, d, user) => {
    if (L.open) return;
    L.digits[i] = ((d % 10) + 10) % 10;
    if (user) L.used = true;
    if (L.onSet) L.onSet(i);
    const n = CODE.filter((x, k) => right(k)).length;
    if (user && n === 3) { L.open = true; tell('Open. Where should your data be kept?'); if (L.onOpen) L.onOpen(); }
    else if (user) tell(n ? `Locked. ${n} of 3 numbers right.` : 'Locked. The code is on the cards.');
    paint();
  };
  L.knock = () => {
    if (L.open) return;
    L.used = true; L.knocks += 1;
    tell(['Locked. Not a scratch.', 'Still locked.', 'No way in without the code. It is on the cards.'][Math.min(2, L.knocks - 1)]);
    ring.classList.remove('is-hit'); void ring.offsetWidth; ring.classList.add('is-hit');
    paint();
  };
  L.close = (place) => {
    L.open = false; L.knocks = 0;
    tell(place === 'Germany' ? 'Locked. Kept in Germany.' : `Locked. Kept in ${place === 'USA' ? 'the USA' : place}, on request.`);
    [7, 4, 9].forEach((d, i) => { L.digits[i] = d; if (L.onSet) L.onSet(i); });
    if (L.onOpen) L.onOpen();
    paint();
  };
  wheels.forEach((w, i) => {
    w.addEventListener('keydown', (e) => {
      const k = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 }[e.key];
      if (k) { e.preventDefault(); L.set(i, L.digits[i] + k, true); } else if (/^[0-9]$/.test(e.key)) L.set(i, +e.key, true);
    });
    w.addEventListener('click', () => L.set(i, L.digits[i] + 1, true));
    w.addEventListener('focus', () => { L.focus = i; });
    w.addEventListener('blur', () => { L.focus = -1; });
  });
  ring.querySelectorAll('.d-where button').forEach((b) => b.addEventListener('click', () => L.close(b.textContent)));
  ring.classList.add('is-safe');
  paint();
  return L;
})();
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
    t.mapping = THREE.EquirectangularReflectionMapping;
    const pmrem = new THREE.PMREMGenerator(renderer);
    // The generator makes two of its three shaders only while it draws, and then the page waits for them (250 ms).
    // A run without drawing makes the materials; the driver links them side by side; then the real run.
    const mats = new Set(), draw = pmrem._renderCube;
    pmrem._renderCube = (target, lod, m) => mats.add(m);
    pmrem.fromEquirectangular(t).dispose();
    pmrem._renderCube = draw;
    const tm = renderer.toneMapping, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    renderer.setRenderTarget(rt);
    renderer.toneMapping = THREE.NoToneMapping;
    mats.forEach((m) => pmrem._compileMaterial(m));
    renderer.toneMapping = tm;
    renderer.setRenderTarget(null);
    rt.dispose();
    await linked();
    await calm(urgent);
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
  const EDGE_REST = EDGE.color.clone();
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
    let block = null;
    const inside = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const mn = (o.material && o.material.name) || '';
      if (mn.startsWith('orange')) block = o; else inside.push(o);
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
    buildSafe(box, c, size, block, inside);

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
    await calm(urgent);
    await warm();
    await calm(urgent);
    v.ready = true;
    resize();
    step(0, performance.now());
    renderer.render(scene, camera);
    if (!shown) { shown = true; host.classList.add('has-gl'); }
    v.dirty = true;
    wake();
  }

  // Every shader of the first picture is linked here, side by side in the driver. A link that a picture has to wait
  // for stops the whole page (75 to 180 ms each). compile() alone leaves out: the opaque objects in the refraction
  // buffer (linear, no tone mapping), the depth of the shadow map and its two blur passes. If the scene, the shadow
  // or three.js changes: renderer.info.programs must not grow at the first render().
  async function warm() {
    const tm = renderer.toneMapping, rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
    renderer.compile(scene, camera);
    renderer.setRenderTarget(rt);
    renderer.toneMapping = THREE.NoToneMapping;
    [safe.lock, safe.part].forEach((o) => renderer.compile(o, camera, scene));
    const tri = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
    const passes = [new THREE.Mesh(safe.block.geometry, new THREE.MeshDepthMaterial())];
    [{ VSM_SAMPLES: sun.shadow.blurSamples }, { VSM_SAMPLES: sun.shadow.blurSamples, HORIZONTAL_PASS: 1 }].forEach((defines) => {
      passes.push(new THREE.Mesh(tri, new THREE.ShaderMaterial({ defines, vertexShader: VSM[0], fragmentShader: VSM[1] })));
    });
    passes.forEach((m) => renderer.compile(m, camera, scene));
    renderer.toneMapping = tm;
    renderer.setRenderTarget(null);
    rt.dispose();
    await linked();
  }

  // ---------------------------------------------------------------- the safe: eight pieces, the part, the lock
  // a box with rounded edges (each face is a grid; its outer cells bend round the edge)
  function roundedBox(w, h, d, r, seg = 4) {
    const n = seg * 2 + 1, half = 0.5 / n;
    const g = new THREE.BoxGeometry(1, 1, 1, n, n, n).toNonIndexed();
    const p = g.attributes.position, nn = g.attributes.normal;
    const q = new THREE.Vector3(), m = new THREE.Vector3(), b = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i);
      m.set(q.x - Math.sign(q.x) * half, q.y - Math.sign(q.y) * half, q.z - Math.sign(q.z) * half).normalize();
      p.setXYZ(i, Math.sign(q.x) * b.x + m.x * r, Math.sign(q.y) * b.y + m.y * r, Math.sign(q.z) * b.z + m.z * r);
      nn.setXYZ(i, m.x, m.y, m.z);
    }
    return g;
  }
  const STEP = Math.PI / 5;                          // one digit
  const WR = 0.118, WW = 0.142, FACET = 2 * WR * Math.tan(STEP / 2);
  const safe = { open: 0, vel: 0, goal: 0, spin: 0, shards: [], wheels: [], lamps: [], hits: [], block: null, knock: 9, nextTry: 1.6 };
  function digitTexture() {
    const cw = 256, ch = 136, cv = document.createElement('canvas');
    cv.width = cw; cv.height = ch * 10;
    const g = cv.getContext('2d');
    for (let d = 0; d < 10; d++) {
      const y = d * ch, sh = g.createLinearGradient(0, y, 0, y + ch);
      sh.addColorStop(0, '#CFCFCC'); sh.addColorStop(0.07, '#FFFFFF'); sh.addColorStop(0.93, '#FFFFFF'); sh.addColorStop(1, '#C4C4C1');
      g.fillStyle = sh; g.fillRect(0, y, cw, ch);
      g.fillStyle = '#11181C'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `500 116px ${getComputedStyle(document.body).fontFamily}`;
      g.fillText(String(d), cw / 2, y + ch / 2 + 7);
    }
    const t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy();
    return t;
  }
  function wheelGeometry() {
    const pos = [], nor = [], uv = [], idx = [];
    for (let d = 0; d < 10; d++) {
      const f = d * STEP, ny = Math.sin(f), nz = Math.cos(f), uy = Math.cos(f), uz = -Math.sin(f), k = d * 4;
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y]) => {
        pos.push(x * WW / 2, ny * WR + uy * y * FACET / 2, nz * WR + uz * y * FACET / 2);
        nor.push(0, ny, nz);
        uv.push((x + 1) / 2, 1 - (d + (1 - y) / 2) / 10);
      });
      idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }
  function buildSafe(box, c, size, block, inside) {
    safe.block = block;
    // the pieces: hidden while the safe is closed
    const g8 = roundedBox(size.x / 2, size.y / 2, size.z / 2, 0.034, 5);
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
      const m = new THREE.Mesh(g8, RESIN);
      m.castShadow = true; m.visible = false;
      m.userData = { dir: new THREE.Vector3(x, y, z), home: new THREE.Vector3(c.x + x * size.x / 4, c.y + y * size.y / 4, c.z + z * size.z / 4) };
      content.add(m); safe.shards.push(m);
    }
    // the part turns about its own middle
    const pg = new THREE.Group();
    pg.position.copy(c);
    content.add(pg);
    content.updateMatrixWorld(true);
    inside.forEach((o) => pg.attach(o));
    safe.part = pg;
    // the lock
    const steel = new THREE.MeshStandardMaterial({ color: lin(0.86, 0.86, 0.86), metalness: 1, roughness: 0.3 });
    const dark = new THREE.MeshStandardMaterial({ color: lin(0.012, 0.015, 0.018), metalness: 0.2, roughness: 0.5 });
    const mark = new THREE.MeshStandardMaterial({ color: lin(1, 0.22, 0), roughness: 0.4, emissive: lin(1, 0.2, 0), emissiveIntensity: 0.25 });
    const add = (geo, mat, x, y, z, parent) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; parent.add(m); return m; };
    const lg = new THREE.Group();
    safe.lockHome = new THREE.Vector3(c.x, box.min.y + size.y * 0.235, box.max.z);
    lg.position.copy(safe.lockHome);
    content.add(lg);
    safe.lock = lg;
    add(roundedBox(0.68, 0.325, 0.12, 0.035, 5), steel, 0, 0, 0.045, lg);
    const front = 0.105, wy = -0.022, tex = digitTexture(), wg = wheelGeometry();
    [-0.175, 0, 0.175].forEach((x, i) => {
      add(roundedBox(0.158, 0.222, 0.012, 0.006, 2), dark, x, wy, front - 0.003, lg);
      const w = new THREE.Group();
      w.position.set(x, wy, 0.045);
      lg.add(w);
      const face = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.42, metalness: 0, emissive: lin(1, 0.4, 0.05), emissiveIntensity: 0 });
      add(wg, face, 0, 0, 0, w);
      const lampMat = new THREE.MeshStandardMaterial({ color: lin(0.5, 0.5, 0.5), roughness: 0.35, emissive: lin(1, 0.24, 0), emissiveIntensity: 0 });
      const lamp = add(new THREE.SphereGeometry(0.0135, 20, 12), lampMat, x, 0.127, front - 0.002, lg);
      lamp.scale.z = 0.6;
      const hit = new THREE.Mesh(new THREE.BoxGeometry(0.172, 0.27, 0.1), steel);
      hit.position.set(x, wy, 0.12); hit.visible = false; hit.userData.wheel = i;
      lg.add(hit);
      safe.hits.push(hit); safe.lamps.push(lampMat);
      safe.wheels.push({ g: w, face, angle: lock.digits[i] * STEP, goal: lock.digits[i] * STEP, hover: 0 });
    });
    [-1, 1].forEach((sd) => {
      const tri = add(new THREE.ConeGeometry(0.017, 0.028, 3), mark, sd * 0.292, wy, front, lg);
      tri.rotation.z = sd * Math.PI / 2;
    });
    lock.onSet = (i) => {
      // turn the short way to the digit
      const w = safe.wheels[i], now = Math.round(w.goal / STEP);
      let d = (lock.digits[i] - now) % 10;
      if (d > 5) d -= 10; if (d < -5) d += 10;
      w.goal = (now + d) * STEP;
      wake();
    };
    lock.onOpen = () => { safe.goal = lock.open ? 1 : 0; if (lock.open) { v.omega.set(0, 0, 0); v.lastTouch = -1e9; } wake(); };
  }
  // what is under the pointer: a wheel (its number), the block (-1) or nothing (null)
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(e) {
    if (!safe.lock) return null;
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    ray.setFromCamera(ndc, camera);
    const h = ray.intersectObjects(safe.goal ? safe.shards : [...safe.hits, safe.block], false)[0];
    return h ? (h.object.userData.wheel ?? -1) : null;
  }
  const spring = { x: 0 };
  function stepSafe(dt) {
    // open: a spring with a little overshoot
    safe.vel += ((safe.goal - safe.open) * (safe.goal ? 46 : 90) - safe.vel * (safe.goal ? 8.5 : 17)) * dt;
    safe.open += safe.vel * dt;
    if (!safe.goal && safe.open < 0.002 && Math.abs(safe.vel) < 0.05) { safe.open = 0; safe.vel = 0; }
    const o = Math.max(0, safe.open), shut = o === 0;
    safe.block.visible = shut;
    safe.shards.forEach((m, i) => {
      m.visible = !shut;
      if (shut) return;
      const { dir, home } = m.userData, bob = reduce ? 0 : 0.012 * Math.sin(v.t * 1.3 + i * 1.7) * o;
      const front = dir.z > 0;                              // the front pieces go further apart: the part stands free between them
      m.position.set(home.x + dir.x * (front ? 0.4 : 0.25) * o, home.y + dir.y * ((front && dir.y > 0 ? 0.31 : 0.17) * o + bob), home.z + dir.z * 0.2 * o);
      m.rotation.set(dir.y * dir.z * 0.12 * o, dir.x * dir.z * 0.16 * o, -dir.x * dir.y * 0.12 * o);
    });
    RESIN.thickness = 1 - 0.55 * Math.min(1, o);
    stage.scale.setScalar(1 - (ring.clientWidth < 500 ? 0.42 : 0.29) * Math.min(1.1, o));     // the open safe keeps its place in the block
    // the part comes out, grows and turns; it stops at a full turn when the safe closes
    if (safe.goal && !reduce) safe.spin += dt * 0.9 * Math.min(1, o); else safe.spin += (Math.round(safe.spin / (2 * Math.PI)) * 2 * Math.PI - safe.spin) * Math.min(1, dt * 7);
    safe.part.rotation.set(0.32 * o, safe.spin, 0);
    safe.part.scale.setScalar(1 + 0.22 * o);
    // the lock drops forward and hangs open
    safe.lock.position.set(safe.lockHome.x, safe.lockHome.y - 0.25 * o, safe.lockHome.z + 0.44 * o);
    safe.lock.rotation.set(-0.34 * o, 0, 0.09 * o);
    safe.wheels.forEach((w, i) => {
      w.angle += (w.goal - w.angle) * Math.min(1, dt * (w.held ? 30 : 13));
      w.g.rotation.x = w.angle;
      const on = lock.used && lock.right(i) ? 1 : 0;
      safe.lamps[i].emissiveIntensity += (on * 3.2 - safe.lamps[i].emissiveIntensity) * Math.min(1, dt * 10);
      const h = lock.focus === i || w.over ? 1 : 0;
      w.hover += (h - w.hover) * Math.min(1, dt * 10);
      w.face.emissiveIntensity = w.hover * 0.14;
    });
    // a knock: the block jumps back and shakes, its edges flash
    safe.knock += dt;
    const k = safe.knock < 1.2 ? Math.exp(-safe.knock * 6.5) : 0;
    spring.x = k * Math.cos(safe.knock * 34);
    content.position.z = -v.center.z - 0.05 * k * Math.abs(Math.cos(safe.knock * 17));
    EDGE.color.copy(EDGE_REST).multiplyScalar(1 + 2.4 * k + 0.7 * Math.min(1, o) * (safe.goal ? 1 : 0));
    // until the visitor takes over, the lock tries numbers by itself
    if (!lock.used && !reduce && lock.focus < 0) {
      safe.nextTry -= dt;
      if (safe.nextTry < 0) {
        safe.nextTry = 0.9 + Math.random() * 1.1;
        const i = Math.floor(Math.random() * 3);
        let d = lock.digits[i] + [-3, -2, -1, 1, 2, 3][Math.floor(Math.random() * 6)];
        if (((d % 10) + 10) % 10 === CODE[i]) d += 1;          // it never finds one
        lock.set(i, d, false);
      }
    }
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
    let id = null, sx = 0, sy = 0, lx = 0, ly = 0, lt = 0, moved = false, hold = 0, pending = false, wheel = null, at = null;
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
      at = pick(e);
      if (at !== null && at >= 0 && !safe.goal) {
        // a wheel of the lock: drag it up or down, or click it for the next number
        wheel = safe.wheels[at]; wheel.held = true; wheel.from = wheel.goal;
        lock.used = true;
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* pointer already gone */ }
        e.preventDefault();
        return;
      }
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
        if (!wheel) {
          const p = pick(e);
          safe.wheels.forEach((w, i) => { w.over = p === i && !safe.goal; });
          el.classList.toggle('on-wheel', p !== null && p >= 0 && !safe.goal);
        }
        wake();
      }
      if (e.pointerId !== id) return;
      const dx = e.clientX - sx, dy = e.clientY - sy;
      if (wheel) {
        if (Math.abs(dy) > 4) moved = true;
        // the front of the wheel follows the pointer
        const unit = look.boxW * look.zoom / (2 * camera.position.distanceTo(v.target) * Math.tan(THREE.MathUtils.degToRad(FOV_H) / 2));
        if (moved) wheel.goal = wheel.from + (dy / (FACET * unit)) * STEP;
        wake();
        return;
      }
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
      if (wheel) {
        const w = wheel, i = safe.wheels.indexOf(w);
        wheel = null; w.held = false;
        v.lastTouch = performance.now();
        const d = moved ? Math.round(w.goal / STEP) : Math.round(w.from / STEP) + (e.type === 'pointerup' ? 1 : 0);
        w.goal = d * STEP;
        lock.set(i, d, true);
        wake();
        return;
      }
      v.lastTouch = performance.now();
      if (e.pointerType !== 'mouse') v.hoverGoal = 0;
      // the last move decides the throw: a pause before letting go stops it
      if (performance.now() - lt > 90) v.omega.multiplyScalar(0.1);
      if (!moved && e.type === 'pointerup' && at === -1 && !safe.goal) { safe.knock = 0; lock.knock(); }
      wake();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('lostpointercapture', end);
    // a held block keeps the page still under the finger
    el.addEventListener('touchmove', (e) => { if (v.grab || wheel) e.preventDefault(); }, { passive: false });
    // a finger on a wheel of the lock turns the wheel, not the page
    el.addEventListener('touchstart', (e) => { const p = v.ready && !safe.goal && e.touches.length === 1 ? pick(e.touches[0]) : null; if (p !== null && p >= 0 && e.cancelable) e.preventDefault(); }, { passive: false });
    el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') { v.hoverGoal = 1; wake(); } });
    el.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && !v.grab) { safe.wheels.forEach((w) => { w.over = false; }); v.hoverGoal = 0; v.pointer.x = v.pointer.y = 0; wake(); } });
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
    const key = yaw.toFixed(4) + ' ' + tip.toFixed(4) + ' ' + safe.open.toFixed(3);
    if (key === platesKey) return;
    platesKey = key;
    // the plates move out a little when the safe opens
    const R = Math.max(0, Math.min((look.rb ? look.rb * look.boxW : Math.min(look.rMax, look.ringW * look.r)) * (1 + 0.1 * safe.open), look.room));
    const tilt0 = THREE.MathUtils.degToRad(look.tilt), tilt = tilt0 + tip * 0.45;
    const y0 = look.clear ? R * Math.sin(tilt0) * 0.95 - look.clear * look.boxH - look.plateH / 2 - 14 : look.y;
    plates.forEach((el, i) => {
      const a = PLATE_AT[i] + yaw;
      const x = R * Math.sin(a), z = R * Math.cos(a);
      el.style.setProperty('--px', x.toFixed(1) + 'px');
      el.style.setProperty('--py', (z * Math.sin(tilt) * 0.95 + y0).toFixed(1) + 'px');
      el.style.setProperty('--ps', (1 + (z / R) * 0.1).toFixed(3));
      el.style.setProperty('--po', (0.93 + 0.07 * (z / R + 1) / 2).toFixed(3));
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
    if (safe.lock) stepSafe(dt);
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
    idle.rotation.set(v.tiltX + sway * 0.025 * Math.sin(v.t * 0.7 + v.seed) - 0.05 * spring.x, v.tiltY + sway * 0.05 * Math.sin(v.t * 0.45 + v.seed * 2) + 0.02 * spring.x, 0.03 * spring.x);
    // lift: the lowest box corner stays above the floor; hover adds a clear lift
    idle.updateMatrix();
    let low = 0;
    tmpQ2.copy(v.q).multiply(idle.quaternion);
    for (const c of v.corners) { corner.copy(c).applyQuaternion(tmpQ2); low = Math.min(low, corner.y); }
    const need = Math.max(0, v.restLow - low);
    const float = reduce ? 0 : 0.012 * v.radius * (1 - Math.cos(v.t * 1.1 + v.seed)) * 0.5;
    const goal = need + float + v.hover * 0.05 * v.radius + (v.grab ? 0.05 * v.radius : 0) + 0.27 * Math.max(0, safe.open);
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
    const moving = !reduce || v.grab || safe.vel || safe.goal !== safe.open || safe.knock < 1.2 || safe.wheels.some((w) => w.held || Math.abs(w.goal - w.angle) > 0.002) || v.omega.lengthSq() > 1e-4 || v.q.angleTo(rest) > 0.002 || Math.abs(v.hover - v.hoverGoal) > 0.01;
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
