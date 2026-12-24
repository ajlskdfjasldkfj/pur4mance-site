// pur4mance · closing block: the technical drawing on the right plinth, drawn live over the film (WebGL 2, no library).
// img/draw/part-N.bin holds a part: surface with normals, real edges as chained pieces (3d/export_drawing.py).
// Every picture: 1. the surface goes into the depth buffer only; 2. the outline is computed for this view, where the
// smooth surface turns away from the eye; 3. edges, outline and dimensions are drawn as strips of constant width.
// So the lines stay sharp on every screen and at every size. The visitor can turn the drawing by hand.
const BASE = new URL('./', import.meta.url).href;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const Q = 0.8 / 32767;
const NP = 4, TICK = 48, FPS = 16, ROT = [0, 20, 0, -20];
// camera of the film (3d/scenes.py, sc_closing), Blender axes
const CAM = (() => {
  const t = [-0.17, 0, 0.62], d = 10.4, a = -84 * Math.PI / 180, e = 16 * Math.PI / 180;
  const p = [t[0] + d * Math.cos(e) * Math.cos(a), t[1] + d * Math.cos(e) * Math.sin(a), t[2] + d * Math.sin(e)];
  const f = norm([t[0] - p[0], t[1] - p[1], t[2] - p[2]]), r = norm(cross(f, [0, 0, 1])), u = cross(r, f);
  return { p, f, r, u, k: 75 / 36, sy: 0.07 };                 // k = lens / sensor, film 2 : 1
})();
const AT = [1.44, 0, 0.3605];
const WIN = [0.62, 0.20, 0.38, 0.80];                          // the part of the film the canvas covers: x, y, w, h

function norm(v) { const l = Math.hypot(...v); return v.map((x) => x / l); }
function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = (u) => { u = clamp(u, 0, 1); return u < 0.5 ? 4 * u ** 3 : 1 - (-2 * u + 2) ** 3 / 2; };

document.querySelectorAll('.closing-plate').forEach(init);

function init(fig) {
  const video = fig.querySelector('.closing-video');
  if (!video) return;
  const cv = document.createElement('canvas');
  cv.className = 'closing-draw';
  cv.setAttribute('aria-hidden', 'true');
  const gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: true, powerPreference: 'low-power' });
  if (!gl) return;
  const hold = document.createElement('div');
  hold.className = 'closing-turn';
  hold.setAttribute('aria-hidden', 'true');
  const labels = [0, 1].map(() => { const s = document.createElement('span'); s.className = 'closing-mm'; hold.append(s); return s; });
  video.after(cv, hold);

  // the driver compiles and links on its own threads; nothing is drawn (and nothing asked) until it is done: a question
  // to an unfinished program stops the page
  const par = gl.getExtension('KHR_parallel_shader_compile'), made = [];
  const linked = () => { while (made.length && (!par || gl.getProgramParameter(made[0], par.COMPLETION_STATUS_KHR))) made.shift(); return !made.length; };
  const prog = (vs, fs) => {
    const p = gl.createProgram();
    [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]].forEach(([t, src]) => { const s = gl.createShader(t); gl.shaderSource(s, '#version 300 es\nprecision highp float;\n' + src); gl.compileShader(s); gl.attachShader(p, s); });
    gl.linkProgram(p);
    made.push(p);
    return new Proxy({}, { get: (o, k) => (k === 'p' ? p : (o[k] ??= gl.getUniformLocation(p, k))) });
  };
  const solid = prog('uniform mat4 M; uniform float k; layout(location=0) in vec3 a; void main(){ gl_Position = M * vec4(a * k, 1.0); }', 'out vec4 c; void main(){ c = vec4(0.0); }');
  // one piece of a line = a rectangle around it in pixels; the shader keeps the capsule, soft on half a pixel
  const line = prog(`uniform mat4 M; uniform vec2 px; uniform float w, k, bias, r0, r1;
    layout(location=0) in vec2 q; layout(location=1) in vec3 a; layout(location=2) in vec3 b; layout(location=3) in vec2 u;
    out vec2 P; flat out vec2 A; flat out vec2 B; out float U;
    void main(){
      vec4 ca = M * vec4(a * k, 1.0), cb = M * vec4(b * k, 1.0);
      vec2 sa = ca.xy / ca.w * px * 0.5, sb = cb.xy / cb.w * px * 0.5;
      vec2 d = sb - sa; float l = length(d); d = l > 1e-4 ? d / l : vec2(1.0, 0.0);
      float r = w * 0.5 + 1.0;
      vec2 s = mix(sa, sb, q.x) + d * (q.x * 2.0 - 1.0) * r + vec2(-d.y, d.x) * q.y * r;
      vec4 c = mix(ca, cb, q.x);
      P = s; A = sa; B = sb; U = mix(u.x, u.y, q.x);
      gl_Position = vec4(s / px * 2.0 * c.w, c.z - bias * c.w, c.w);
    }`, `uniform float w, r1, r0; uniform vec4 ink; in vec2 P; flat in vec2 A; flat in vec2 B; in float U; out vec4 c;
    void main(){
      if (U > r1 || U < r0) discard;
      vec2 d = B - A; float t = clamp(dot(P - A, d) / max(dot(d, d), 1e-6), 0.0, 1.0);
      float o = clamp(w * 0.5 + 0.5 - distance(P, A + d * t), 0.0, 1.0);
      if (o <= 0.0) discard;
      c = vec4(ink.rgb, 1.0) * ink.a * o;
    }`);
  const quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, -1, 1, -1, 0, 1, 1, 1]), gl.STATIC_DRAW);
  const strips = (type, normalized, stride, uoff, usage) => {
    const vao = gl.createVertexArray(), buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    const sz = type === gl.SHORT ? 2 : 4;
    [[1, 3, 0], [2, 3, 3 * sz], [3, 2, uoff]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, type, normalized && i === 3, stride, o); gl.vertexAttribDivisor(i, 1); });
    gl.bindVertexArray(null);
    return { vao, buf, n: 0 };
  };

  // ---------- parts ----------
  const parts = [];
  const load = (k) => {
    if (parts[k]) return parts[k];
    const P = parts[k] = { ok: false };
    fetch(`${BASE}img/draw/part-${k}.bin`).then((r) => { if (!r.ok) throw 0; return r.arrayBuffer(); }).then((b) => {
      const [nV, nT, nS, nF, mx, my, mz] = new Int32Array(b, 0, 7);
      let o = 28;
      const pos = new Int16Array(b, o, nV * 4); o += nV * 8;
      const oct = new Int16Array(b, o, nT * 2); o += nT * 4;
      const tri = new Uint16Array(b, o, nT * 3); o += nT * 6 + (nT % 2 ? 2 : 0);
      const seg = new Int16Array(b, o, nS * 8); o += nS * 16;
      const fold = new Uint16Array(b, o, nF * 4);
      // triangle planes: normal and distance, in file units
      const pl = new Float32Array(nT * 4);
      for (let i = 0; i < nT; i++) {
        let x = oct[i * 2] / 32767, y = oct[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y);
        if (z < 0) { const t = x; x = (1 - Math.abs(y)) * (t >= 0 ? 1 : -1); y = (1 - Math.abs(t)) * (y >= 0 ? 1 : -1); }
        const l = Math.hypot(x, y, z), v = tri[i * 3] * 4, p4 = i * 4;
        pl[p4] = x / l; pl[p4 + 1] = y / l; pl[p4 + 2] = z / l; pl[p4 + 3] = -(x * pos[v] + y * pos[v + 1] + z * pos[v + 2]) / l;
      }
      Object.assign(P, { nV, nT, nF, pos, fold, pl, mm: [mx, my, mz], front: new Uint8Array(nT), out: new Float32Array(6000 * 8) });
      P.solid = gl.createVertexArray();
      gl.bindVertexArray(P.solid);
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.SHORT, false, 8, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, tri, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      P.edges = strips(gl.SHORT, true, 16, 12);
      gl.bindBuffer(gl.ARRAY_BUFFER, P.edges.buf); gl.bufferData(gl.ARRAY_BUFFER, seg, gl.STATIC_DRAW); P.edges.n = nS;
      P.sil = strips(gl.FLOAT, false, 32, 24);
      // box, then centre and dimension lines
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < nV; i++) for (let j = 0; j < 3; j++) { const x = pos[i * 4 + j] * Q; if (x < lo[j]) lo[j] = x; if (x > hi[j]) hi[j] = x; }
      P.lo = lo; P.hi = hi;
      const L = [], h = hi[2], cz = 0.004, yd = lo[1] - 0.085, xd = hi[0] + 0.085;
      const add = (a, b2, u0 = 0, u1 = 1) => L.push(...a, ...b2, u0, u1);
      const n = Math.ceil((h + 0.13) / 0.08);
      for (let i = 0; i < n; i++) { const z = -0.03 + i * 0.08; add([0, 0, z], [0, 0, z + 0.048], i / n, (i + .6) / n); add([0, 0, z + 0.061], [0, 0, z + 0.066], (i + .7) / n, (i + .8) / n); }
      const dim = (a, c, e1, e2, side) => {                    // two halves grow from the middle; arrow heads; extension lines
        const m = a.map((x, i) => (x + c[i]) / 2), d = norm(c.map((x, i) => x - a[i])), s = 0.026, t = 0.0085;
        add(m, a, 0, .7); add(m, c, 0, .7);
        [[a, 1], [c, -1]].forEach(([p, g]) => [1, -1].forEach((w) => add(p, p.map((x, i) => x + d[i] * s * g + side[i] * t * w), .7, 1)));
        add(...e1, 0, .5); add(...e2, 0, .5);
      };
      dim([lo[0], yd, cz], [hi[0], yd, cz], [[lo[0], lo[1] - 0.018, cz], [lo[0], yd - 0.028, cz]], [[hi[0], lo[1] - 0.018, cz], [hi[0], yd - 0.028, cz]], [0, 1, 0]);
      dim([xd, 0, 0], [xd, 0, h], [[hi[0] + 0.018, 0, h], [xd + 0.028, 0, h]], [[hi[0] + 0.018, 0, 0.001], [xd + 0.028, 0, 0.001]], [1, 0, 0]);
      P.dims = strips(gl.FLOAT, false, 32, 24);
      gl.bindBuffer(gl.ARRAY_BUFFER, P.dims.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(L), gl.STATIC_DRAW); P.dims.n = L.length / 8;
      P.at = [[0, yd - 0.11, cz], [xd + 0.065, 0, h / 2]];
      P.ok = true; wake();
    }).catch(() => {});
    return P;
  };

  // the outline for an eye at `eye` (part space): the folds between a triangle that faces the eye and one that does not
  function outline(P, eye) {
    const { pos, fold, pl, front, nT, nF } = P;
    let out = P.out, n = 0;
    const ex = eye[0] / Q, ey = eye[1] / Q, ez = eye[2] / Q, h = 1 / ((P.hi[2] - P.lo[2]) / Q), z0 = P.lo[2] / Q;
    for (let i = 0, j = 0; i < nT; i++, j += 4) front[i] = pl[j] * ex + pl[j + 1] * ey + pl[j + 2] * ez + pl[j + 3] > 0 ? 1 : 0;
    for (let i = 0, e = nF * 4; i < e; i += 4) {
      if (front[fold[i + 2]] === front[fold[i + 3]]) continue;
      const a = fold[i] * 4, b = fold[i + 1] * 4, o = n * 8;
      if (o + 8 > out.length) { const big = new Float32Array(out.length * 2); big.set(out); out = P.out = big; }
      out[o] = pos[a]; out[o + 1] = pos[a + 1]; out[o + 2] = pos[a + 2];
      out[o + 3] = pos[b]; out[o + 4] = pos[b + 1]; out[o + 5] = pos[b + 2];
      out[o + 6] = (pos[a + 2] - z0) * h; out[o + 7] = (pos[b + 2] - z0) * h;
      n++;
    }
    P.sil.n = n;
    gl.bindBuffer(gl.ARRAY_BUFFER, P.sil.buf);
    gl.bufferData(gl.ARRAY_BUFFER, out.subarray(0, n * 8), gl.DYNAMIC_DRAW);
  }

  // ---------- one picture ----------
  let W = 0, H = 0, dpr = 1, box = null;
  function size() {
    // the film fills its box like object-fit: cover
    const r = video.getBoundingClientRect(), f = fig.getBoundingClientRect(), s = Math.max(r.width / 2, r.height);
    const fw = s * 2, fh = s, pos = getComputedStyle(video).objectPosition.split(' ').map((x) => parseFloat(x) / 100);
    const x = r.left - f.left + (r.width - fw) * (pos[0] ?? 0.5), y = r.top - f.top + (r.height - fh) * (pos[1] ?? 0.5);
    box = { x: x + fw * WIN[0], y: y + fh * WIN[1], w: fw * WIN[2], h: fh * WIN[3], fw };
    dpr = Math.min(devicePixelRatio || 1, 2);
    W = Math.round(box.w * dpr); H = Math.round(box.h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    [cv, hold].forEach((e) => { e.style.left = box.x + 'px'; e.style.top = box.y + 'px'; e.style.width = box.w + 'px'; e.style.height = box.h + 'px'; });
  }
  function matrix(yaw, tilt, P) {
    // part space -> world: tilt about the middle of the part (axis = camera right), then place on the plinth
    const c = Math.cos(yaw), s = Math.sin(yaw), ct = Math.cos(tilt), st = Math.sin(tilt), R = CAM.r, h = (P.hi[2] - P.lo[2]) / 2;
    const rot = (v) => { const a = [c * v[0] - s * v[1], s * v[0] + c * v[1], v[2]]; const d = dot(a, R), x = cross(R, a); return a.map((q, i) => q * ct + x[i] * st + R[i] * d * (1 - ct)); };
    const X = rot([1, 0, 0]), Y = rot([0, 1, 0]), Z = rot([0, 0, 1]);
    const T = [AT[0] - Z[0] * h, AT[1] - Z[1] * h, AT[2] + h - Z[2] * h + Math.abs(st) * Math.max(P.hi[0], P.hi[1]) * 0.8];
    const d = [T[0] - CAM.p[0], T[1] - CAM.p[1], T[2] - CAM.p[2]];
    // projection of the film, cut to WIN: ndc = scale * v / depth + offset
    const n = 4, f = 20, sx = 2 * CAM.k / WIN[2], sy = 2 * CAM.k * 2 / WIN[3];
    const ox = (0.5 - WIN[0]) / WIN[2] * 2 - 1, oy = 1 - (0.5 + CAM.sy * 2 - WIN[1]) / WIN[3] * 2;
    const col = (v, w) => { const z = dot(v, CAM.f); return [dot(v, CAM.r) * sx + z * ox, dot(v, CAM.u) * sy + z * oy, z * (f + n) / (f - n) - w * 2 * f * n / (f - n), z]; };
    const M = [...col(X, 0), ...col(Y, 0), ...col(Z, 0), ...col(d, 1)];
    const e = [-d[0], -d[1], -d[2]], eye = [dot(e, X), dot(e, Y), dot(e, Z)];
    return { M: new Float32Array(M), eye };
  }
  const INK = [0.085, 0.10, 0.115], ORANGE = [1.0, 0.44, 0.0];
  function draw(P, yaw, tilt, grow, fade) {
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0); gl.clearDepth(1); gl.depthMask(true); gl.colorMask(true, true, true, true);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    if (!P || !P.ok || grow <= 0 || fade <= 0) { labels.forEach((l) => { l.style.opacity = 0; }); return; }
    const { M, eye } = matrix(yaw, tilt, P);
    outline(P, eye);
    gl.enable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    gl.useProgram(solid.p); gl.uniformMatrix4fv(solid.M, false, M); gl.uniform1f(solid.k, Q);
    gl.colorMask(false, false, false, false); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(2.5, 6);
    gl.bindVertexArray(P.solid); gl.drawElements(gl.TRIANGLES, P.nT * 3, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.POLYGON_OFFSET_FILL); gl.colorMask(true, true, true, true); gl.depthMask(false);
    gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(line.p); gl.uniformMatrix4fv(line.M, false, M); gl.uniform2f(line.px, W, H);
    const unit = dpr * clamp(box.fw / 1440, 0.72, 1.25);
    const pass = (S, k, w, rgb, a, to, bias) => { if (!S.n || to <= 0) return; gl.uniform1f(line.k, k); gl.uniform1f(line.w, Math.max(1, w * unit)); gl.uniform1f(line.bias, bias); gl.uniform1f(line.r0, -1); gl.uniform1f(line.r1, to); gl.uniform4f(line.ink, rgb[0] * 1, rgb[1], rgb[2], a * fade); gl.bindVertexArray(S.vao); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, S.n); };
    pass(P.edges, Q, 1.15, INK, 0.82, ease(grow / 0.8) * 1.001, 0.00035);
    pass(P.sil, Q, 1.75, INK, 1, ease((grow - 0.1) / 0.7) * 1.001, 0.00045);
    gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    const dg = ease((grow - 0.55) / 0.45);
    pass(P.dims, 1, 1.3, ORANGE, 1, dg * 1.001, 0.0003);
    gl.bindVertexArray(null);
    // the two sizes of the part in millimetres
    const near = box.w < 240 ? 6 : 0;                  // small drawing: the figures step off their lines
    P.at.forEach((p, i) => {
      const x = M[0] * p[0] + M[4] * p[1] + M[8] * p[2] + M[12], y = M[1] * p[0] + M[5] * p[1] + M[9] * p[2] + M[13], w = M[3] * p[0] + M[7] * p[1] + M[11] * p[2] + M[15];
      labels[i].style.transform = `translate(-50%, -50%) translate(${((x / w + 1) / 2 * box.w + (i ? near : 0)).toFixed(1)}px, ${((1 - y / w) / 2 * box.h + (i ? 0 : near)).toFixed(1)}px)`;
      labels[i].style.opacity = clamp(dg * 3 - 2, 0, 1) * fade;
      const mm = P.mm[i === 0 ? 0 : (parts.indexOf(P) === 3 ? 1 : 2)];
      if (labels[i].dataset.v !== String(mm)) { labels[i].dataset.v = mm; labels[i].textContent = mm; }
    });
  }

  // ---------- time and hand ----------
  let on = false, raf = 0, clock = 0, last = 0, yaw = 0, tilt = 0, vy = 0, held = false, shownPart = -1, x0 = 0, y0 = 0, still = 0;
  const frame = (now) => {
    raf = 0;
    if (!on) return;
    if (!linked()) { last = now; raf = requestAnimationFrame(frame); return; }
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    // the film time moves in steps: follow it smoothly
    if (!video.paused) clock += dt * video.playbackRate;
    const len = NP * TICK / FPS;
    let d = video.currentTime - clock; if (d > len / 2) d -= len; if (d < -len / 2) d += len;
    clock += Math.abs(d) > 0.25 || video.paused ? d : d * Math.min(1, dt * 6);
    clock = (clock + len) % len;
    const f = clock * FPS, T = Math.floor(f / TICK) % NP, l = f % TICK;
    const leaving = l < 4.5, k = leaving ? T : (T + 1) % NP;
    if (k !== shownPart) { shownPart = k; if (!held) { yaw = 0; tilt = 0; vy = 0; } load(k); load((k + 1) % NP); }
    if (!held) { yaw += vy * dt; vy *= Math.exp(-dt * 2.2); tilt *= Math.exp(-dt * (Math.abs(vy) < 0.4 ? 1.2 : 0)); }
    const s = l + (leaving ? TICK : 0);
    const P = parts[k];
    draw(P, (ROT[k] + 34 - 0.62 * s) * Math.PI / 180 + yaw, tilt, leaving ? 1 : (l - 5) / 17, leaving ? 1 - l / 4 : 1);
    still = !video.paused || held || Math.abs(vy) > 0.01 || Math.abs(tilt) > 0.002 || !P.ok ? 0 : still + 1;
    if (still < 3) raf = requestAnimationFrame(frame);
  };
  function wake() { still = 0; if (!raf && on) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  hold.addEventListener('pointerdown', (e) => { held = true; x0 = e.clientX; y0 = e.clientY; vy = 0; hold.setPointerCapture(e.pointerId); hold.classList.add('is-held'); wake(); });
  let tm = 0;
  hold.addEventListener('pointermove', (e) => {
    if (!held) return;
    const now = performance.now(), dx = (e.clientX - x0) * 0.011;
    yaw += dx; tilt = clamp(tilt + (e.clientY - y0) * 0.007, -0.5, 1.1);
    vy = reduce ? 0 : clamp(dx / Math.max(0.008, (now - tm) / 1000), -6, 6); tm = now; x0 = e.clientX; y0 = e.clientY; wake();
  });
  const drop = () => { held = false; if (performance.now() - tm > 90) vy = 0; hold.classList.remove('is-held'); wake(); };
  hold.addEventListener('pointerup', drop); hold.addEventListener('pointercancel', drop);
  ['play', 'playing', 'seeked', 'timeupdate', 'loadeddata'].forEach((t) => video.addEventListener(t, wake));
  new ResizeObserver(() => { size(); wake(); }).observe(fig);
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); on = false; cv.remove(); hold.remove(); });
  size();
  new IntersectionObserver((es) => { on = es[es.length - 1].isIntersecting; if (on) { size(); wake(); } }, { rootMargin: '80px' }).observe(fig);
}
