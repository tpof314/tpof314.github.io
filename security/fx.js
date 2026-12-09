'use strict';

// WebGL effects for the cyberdeck UI:
//  - backdrop: a perspective grid floor under a slowly turning "topology" of
//    nodes and data packets that reacts to answers;
//  - sparks: an additive particle layer drawn above the UI.
// Every entry point is a safe no-op when WebGL is missing, and the effects are
// skipped (or drawn as a still frame) when the user prefers reduced motion.
const FX = (() => {
  const reducedQuery = matchMedia('(prefers-reduced-motion: reduce)');
  const RGB = {
    cyan: [0.16, 0.94, 1.0],
    steel: [0.42, 0.66, 0.82],
    magenta: [1.0, 0.17, 0.84],
    ok: [0.22, 1.0, 0.61],
    bad: [1.0, 0.23, 0.36],
    amber: [1.0, 0.69, 0.13],
    white: [1.0, 1.0, 1.0],
  };
  const FLOATS = 8; // x, y, z, r, g, b, a, size
  const MAX_VERTS = 2048;

  const dpr = () => Math.min(window.devicePixelRatio || 1, 1.5);
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

  // ---------- GL helpers ----------

  function getGL(canvas) {
    if (!canvas) return null;
    try {
      return canvas.getContext('webgl', { antialias: true, alpha: true, premultipliedAlpha: true });
    } catch (e) {
      return null;
    }
  }

  function makeProgram(gl, vsSrc, fsSrc) {
    const compile = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
      return sh;
    };
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
    gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const loc = {};
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
      const name = gl.getActiveUniform(p, i).name;
      loc[name] = gl.getUniformLocation(p, name);
    }
    for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_ATTRIBUTES); i++) {
      const name = gl.getActiveAttrib(p, i).name;
      loc[name] = gl.getAttribLocation(p, name);
    }
    return { p, loc };
  }

  // Binds the shared interleaved layout used by every point/line draw.
  function bindVerts(gl, prog, buf, data, count) {
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data.subarray(0, count * FLOATS), gl.DYNAMIC_DRAW);
    const stride = FLOATS * 4;
    gl.enableVertexAttribArray(prog.loc.aPos);
    gl.vertexAttribPointer(prog.loc.aPos, 3, gl.FLOAT, false, stride, 0);
    gl.enableVertexAttribArray(prog.loc.aColor);
    gl.vertexAttribPointer(prog.loc.aColor, 4, gl.FLOAT, false, stride, 12);
    gl.enableVertexAttribArray(prog.loc.aSize);
    gl.vertexAttribPointer(prog.loc.aSize, 1, gl.FLOAT, false, stride, 28);
  }

  function unbindVerts(gl, prog) {
    gl.disableVertexAttribArray(prog.loc.aPos);
    gl.disableVertexAttribArray(prog.loc.aColor);
    gl.disableVertexAttribArray(prog.loc.aSize);
  }

  function pushVert(data, n, p, c, a, size) {
    if (n >= MAX_VERTS) return n;
    const o = n * FLOATS;
    data[o] = p[0]; data[o + 1] = p[1]; data[o + 2] = p[2] || 0;
    data[o + 3] = c[0]; data[o + 4] = c[1]; data[o + 5] = c[2];
    data[o + 6] = a; data[o + 7] = size;
    return n + 1;
  }

  // ---------- shaders ----------

  const GRID_VS = `
attribute vec2 aQuad;
void main() { gl_Position = vec4(aQuad, 0.0, 1.0); }`;

  const GRID_FS = `
precision mediump float;
uniform vec2 uRes;
uniform float uTravel;
uniform vec4 uRipple;      // xy: centre (device px), z: age (s), w: strength
uniform vec3 uRippleColor;
uniform vec3 uTint;        // flash colour, already scaled by its strength

void main() {
  vec2 frag = gl_FragCoord.xy;
  vec2 uv = (frag - 0.5 * uRes) / uRes.y;
  float horizon = -0.12;
  vec3 col = mix(vec3(0.012, 0.016, 0.026), vec3(0.045, 0.028, 0.075), smoothstep(-0.5, 0.5, uv.y));

  float d = horizon - uv.y;
  if (d > 0.0) {
    float z = 0.32 / d;
    vec2 g = vec2(uv.x * z * 2.2, z * 1.4 + uTravel);
    // Analytic line width (no derivatives extension needed).
    vec2 fw = vec2(2.2 * z / uRes.y, 0.448 / (d * d * uRes.y)) * 1.3;
    vec2 dist = abs(fract(g - 0.5) - 0.5);
    vec2 l = 1.0 - clamp(dist / fw, 0.0, 1.0);
    l *= 1.0 - smoothstep(0.08, 0.45, fw);
    float fog = exp(-z * 0.16);
    col = mix(col, vec3(0.018, 0.022, 0.032), 0.65);
    col += vec3(0.10, 0.72, 0.95) * max(l.x, l.y) * fog * 0.5;
    col += vec3(0.30, 0.90, 1.00) * l.x * l.y * fog * 0.7;
  }
  col += vec3(1.0, 0.17, 0.75) * exp(-abs(d) * 22.0) * 0.3;
  col += vec3(0.16, 0.6, 1.0) * exp(-abs(d) * 6.0) * 0.05;

  if (uRipple.w > 0.0) {
    float r = length(frag - uRipple.xy) / uRes.y;
    float k = (r - uRipple.z * 0.9) / 0.035;
    col += uRippleColor * exp(-k * k) * exp(-uRipple.z * 2.2) * uRipple.w * 0.6;
  }

  col += uTint * (0.25 + length(uv) * 0.6);
  vec2 v = uv * vec2(0.8, 1.1);
  col *= 1.0 - 0.6 * dot(v, v);
  col *= 0.95 + 0.05 * sin(frag.y * 1.8);
  gl_FragColor = vec4(col, 1.0);
}`;

  const GRAPH_VS = `
attribute vec3 aPos;
attribute vec4 aColor;
attribute float aSize;
uniform float uAngle;
uniform float uFocal;
uniform float uAspect;
uniform float uLift;
uniform float uPx;
varying vec4 vColor;
void main() {
  float c = cos(uAngle), s = sin(uAngle);
  vec3 p = vec3(c * aPos.x + s * aPos.z, aPos.y, -s * aPos.x + c * aPos.z);
  p = vec3(p.x, 0.96 * p.y - 0.28 * p.z, 0.28 * p.y + 0.96 * p.z);
  float w = p.z + 3.6;
  gl_Position = vec4(p.x * uFocal / uAspect, p.y * uFocal + uLift * w, 0.0, w);
  gl_PointSize = aSize * uPx / w;
  vColor = vec4(aColor.rgb, aColor.a * clamp(1.6 - (w - 3.6) * 0.45, 0.3, 1.0));
}`;

  const SPARK_VS = `
attribute vec3 aPos;
attribute vec4 aColor;
attribute float aSize;
uniform vec2 uView;
uniform float uPx;
varying vec4 vColor;
void main() {
  vec2 ndc = aPos.xy / uView * 2.0 - 1.0;
  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);
  gl_PointSize = aSize * uPx;
  vColor = aColor;
}`;

  const POINT_FS = `
precision mediump float;
uniform float uPoint;
varying vec4 vColor;
void main() {
  float a = 1.0;
  if (uPoint > 0.5) {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    a = exp(-r * r * 5.0) + 0.55 * (1.0 - smoothstep(0.18, 0.3, r));
  }
  float k = vColor.a * a;
  gl_FragColor = vec4(vColor.rgb * k, k * 0.5);
}`;

  // ---------- topology graph ----------

  function buildGraph(count) {
    const nodes = [];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
    for (let guard = 0; nodes.length < count && guard < 5000; guard++) {
      const p = [rand(-1.7, 1.7), rand(-0.75, 0.75), rand(-1.1, 1.1)];
      if (nodes.every(o => dist(o.p, p) > 0.42)) {
        nodes.push({ p, glow: 0, color: RGB.ok, fault: 0, phase: rand(0, 6.28) });
      }
    }
    const edges = [];
    const seen = new Set();
    nodes.forEach((a, i) => {
      nodes
        .map((b, j) => [j, dist(a.p, b.p)])
        .filter(([j]) => j !== i)
        .sort((x, y) => x[1] - y[1])
        .slice(0, 2 + (i % 2))
        .forEach(([j]) => {
          const key = Math.min(i, j) + '-' + Math.max(i, j);
          if (seen.has(key)) return;
          seen.add(key);
          edges.push({ a: i, b: j, glow: 0, color: RGB.ok });
        });
    });
    const adj = nodes.map(() => []);
    edges.forEach((e, k) => { adj[e.a].push(k); adj[e.b].push(k); });
    return { nodes, edges, adj };
  }

  const other = (e, n) => (e.a === n ? e.b : e.a);

  // ---------- state ----------

  let bg = null;      // { gl, grid, graph, quadBuf, vertBuf, canvas }
  let sparks = null;  // { gl, prog, vertBuf, canvas }
  let graph = null;
  const packets = [];
  const particles = [];
  const verts = new Float32Array(MAX_VERTS * FLOATS);
  const fx = {
    time: 0, travel: 0, boost: 0, angle: 0,
    ripple: { x: 0, y: 0, t0: -99, strength: 0, color: RGB.cyan },
    tint: { color: RGB.cyan, amt: 0 },
  };
  let raf = 0;
  let last = 0;
  let sparksDirty = false;

  const animated = () => !reducedQuery.matches;

  function init() {
    const bgCanvas = document.getElementById('bg');
    const fxCanvas = document.getElementById('fx');
    try {
      const gl = getGL(bgCanvas);
      if (gl) {
        const quadBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
        bg = {
          gl, canvas: bgCanvas, quadBuf, vertBuf: gl.createBuffer(),
          grid: makeProgram(gl, GRID_VS, GRID_FS),
          graph: makeProgram(gl, GRAPH_VS, POINT_FS),
        };
        graph = buildGraph(28);
        for (let i = 0; i < 14; i++) spawnAmbient();
        bgCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); bg = null; bgCanvas.remove(); });
      } else if (bgCanvas) {
        bgCanvas.remove();
      }
    } catch (e) {
      bg = null;
      if (bgCanvas) bgCanvas.remove();
    }
    try {
      const gl = getGL(fxCanvas);
      if (gl) {
        sparks = { gl, canvas: fxCanvas, vertBuf: gl.createBuffer(), prog: makeProgram(gl, SPARK_VS, POINT_FS) };
        fxCanvas.addEventListener('webglcontextlost', e => { e.preventDefault(); sparks = null; fxCanvas.remove(); });
      } else if (fxCanvas) {
        fxCanvas.remove();
      }
    } catch (e) {
      sparks = null;
      if (fxCanvas) fxCanvas.remove();
    }

    resize();
    window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
    reducedQuery.addEventListener('change', () => { stop(); start(); });
    start();
  }

  function resize() {
    for (const layer of [bg, sparks]) {
      if (!layer) continue;
      const w = Math.round(innerWidth * dpr());
      const h = Math.round(innerHeight * dpr());
      if (layer.canvas.width !== w || layer.canvas.height !== h) {
        layer.canvas.width = w;
        layer.canvas.height = h;
      }
      layer.gl.viewport(0, 0, w, h);
    }
    if (!animated()) drawBackdrop();
  }

  function start() {
    if (raf || document.hidden) return;
    if (!animated()) {
      drawBackdrop();
      return;
    }
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
  }

  function tick(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    step(dt);
    drawBackdrop();
    drawSparks();
    raf = requestAnimationFrame(tick);
  }

  // ---------- simulation ----------

  function spawnAmbient() {
    if (!graph || !graph.edges.length) return;
    const k = (Math.random() * graph.edges.length) | 0;
    packets.push({
      edge: k, from: graph.edges[k].a, t: Math.random(), speed: rand(0.25, 0.5),
      color: RGB.cyan, size: 7, path: null,
    });
  }

  function step(dt) {
    fx.time += dt;
    fx.boost = Math.max(0, fx.boost - dt * 3.2);
    fx.travel += dt * (0.12 + fx.boost * 1.6);
    fx.angle += dt * (0.05 + fx.boost * 0.25);
    fx.tint.amt = Math.max(0, fx.tint.amt - dt * 0.7);

    if (graph) {
      for (const n of graph.nodes) {
        n.glow = Math.max(0, n.glow - dt * 0.7);
        n.fault = Math.max(0, n.fault - dt * 0.45);
      }
      for (const e of graph.edges) e.glow = Math.max(0, e.glow - dt * 0.9);
      for (let i = packets.length - 1; i >= 0; i--) {
        if (!advancePacket(packets[i], dt)) packets.splice(i, 1);
      }
    }

    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life -= dt;
      p.px = p.x; p.py = p.y;
      if (p.home && p.age > p.delay) {
        const dx = p.home.x - p.x, dy = p.home.y - p.y;
        p.vx += (dx * 26 - p.vx * 5.5) * dt;
        p.vy += (dy * 26 - p.vy * 5.5) * dt;
        if (dx * dx + dy * dy < 220) { p.home.arrive(); p.life = 0; }
      } else {
        p.vy += p.gravity * dt;
        p.vx *= 1 - p.drag * dt;
        p.vy *= 1 - p.drag * dt;
      }
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.life <= 0) {
        if (p.home) p.home.arrive();
        particles.splice(i, 1);
      }
    }
  }

  // Moves a packet along its edge; returns false once it should be removed.
  function advancePacket(p, dt) {
    p.t += dt * p.speed;
    if (p.t < 0) return true;
    const edge = graph.edges[p.edge];
    if (p.path) {
      edge.glow = Math.max(edge.glow, 0.9);
      edge.color = p.color;
    }
    while (p.t >= 1) {
      const to = other(graph.edges[p.edge], p.from);
      if (p.path) {
        const n = graph.nodes[to];
        n.glow = 1;
        n.color = p.color;
        if (!p.path.length) return false;
        p.edge = p.path.shift();
      } else {
        const choices = graph.adj[to].filter(k => k !== p.edge);
        p.edge = choices.length ? pick(choices) : p.edge;
      }
      p.from = to;
      p.t -= 1;
    }
    return true;
  }

  function walk(start, steps) {
    const path = [];
    const visited = new Set([start]);
    let at = start;
    for (let i = 0; i < steps; i++) {
      const options = graph.adj[at].filter(k => !visited.has(other(graph.edges[k], at)));
      if (!options.length) break;
      const k = pick(options);
      path.push(k);
      at = other(graph.edges[k], at);
      visited.add(at);
    }
    return path;
  }

  // ---------- drawing ----------

  function drawBackdrop() {
    if (!bg) return;
    const { gl, grid, graph: prog } = bg;
    const w = bg.canvas.width, h = bg.canvas.height;

    gl.disable(gl.BLEND);
    gl.useProgram(grid.p);
    gl.bindBuffer(gl.ARRAY_BUFFER, bg.quadBuf);
    gl.enableVertexAttribArray(grid.loc.aQuad);
    gl.vertexAttribPointer(grid.loc.aQuad, 2, gl.FLOAT, false, 0, 0);
    const r = fx.ripple;
    gl.uniform2f(grid.loc.uRes, w, h);
    gl.uniform1f(grid.loc.uTravel, fx.travel);
    gl.uniform4f(grid.loc.uRipple, r.x, r.y, fx.time - r.t0, r.strength);
    gl.uniform3fv(grid.loc.uRippleColor, r.color);
    gl.uniform3fv(grid.loc.uTint, fx.tint.color.map(c => c * fx.tint.amt * 0.12));
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.disableVertexAttribArray(grid.loc.aQuad);

    if (!graph) return;
    let n = 0;
    for (const e of graph.edges) {
      const c = mix(RGB.steel, e.color, e.glow);
      const a = 0.16 + e.glow * 0.7;
      n = pushVert(verts, n, graph.nodes[e.a].p, c, a, 0);
      n = pushVert(verts, n, graph.nodes[e.b].p, c, a, 0);
    }
    const lineCount = n;
    for (const node of graph.nodes) {
      let c = mix(RGB.steel, node.color, node.glow);
      let a = 0.75 + node.glow * 0.25;
      let size = 9 + Math.sin(fx.time * 1.5 + node.phase) * 1.2 + node.glow * 16;
      if (node.fault > 0) {
        c = RGB.bad;
        a = node.fault > 0.45 ? (Math.sin(fx.time * 40) > 0 ? 1 : 0.25) : 0.12;
        size = 9 + node.fault * 12;
      }
      n = pushVert(verts, n, node.p, c, a * 0.18, size * 2.6);
      n = pushVert(verts, n, node.p, c, a, size);
    }
    for (const p of packets) {
      if (p.t < 0) continue;
      const e = graph.edges[p.edge];
      const A = graph.nodes[p.from].p, B = graph.nodes[other(e, p.from)].p;
      const pos = mix(A, B, p.t);
      n = pushVert(verts, n, pos, p.color, 0.22, p.size * 2.8);
      n = pushVert(verts, n, pos, p.color, 1, p.size);
    }

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(prog.p);
    const aspect = w / h;
    gl.uniform1f(prog.loc.uAngle, fx.angle);
    gl.uniform1f(prog.loc.uFocal, 1.6 * Math.min(1, aspect * 1.25));
    gl.uniform1f(prog.loc.uAspect, aspect);
    gl.uniform1f(prog.loc.uLift, 0.3);
    gl.uniform1f(prog.loc.uPx, dpr() * 3.4);
    bindVerts(gl, prog, bg.vertBuf, verts, n);
    gl.uniform1f(prog.loc.uPoint, 0);
    gl.drawArrays(gl.LINES, 0, lineCount);
    gl.uniform1f(prog.loc.uPoint, 1);
    gl.drawArrays(gl.POINTS, lineCount, n - lineCount);
    unbindVerts(gl, prog);
  }

  function drawSparks() {
    if (!sparks) return;
    if (!particles.length && !sparksDirty) return;
    const { gl, prog } = sparks;
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    sparksDirty = particles.length > 0;
    if (!particles.length) return;

    let n = 0;
    for (const p of particles) {
      const fade = Math.min(1, p.life / 0.25);
      n = pushVert(verts, n, [(p.x + p.px) / 2, (p.y + p.py) / 2], p.color, 0.5 * fade, p.size * 0.8);
      n = pushVert(verts, n, [p.x, p.y], p.color, fade, p.size);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.useProgram(prog.p);
    gl.uniform2f(prog.loc.uView, innerWidth, innerHeight);
    gl.uniform1f(prog.loc.uPx, dpr());
    gl.uniform1f(prog.loc.uPoint, 1);
    bindVerts(gl, prog, sparks.vertBuf, verts, n);
    gl.drawArrays(gl.POINTS, 0, n);
    unbindVerts(gl, prog);
  }

  // ---------- effects ----------

  function ripple(x, y, color, strength) {
    const k = dpr();
    fx.ripple = { x: x * k, y: (innerHeight - y) * k, t0: fx.time, strength, color };
  }

  function burst(x, y, count, opts) {
    if (!sparks || !animated()) return;
    for (let i = 0; i < count && particles.length < 600; i++) {
      const ang = rand(0, Math.PI * 2);
      const speed = rand(opts.speed[0], opts.speed[1]);
      const life = rand(opts.life[0], opts.life[1]);
      particles.push({
        x, y, px: x, py: y,
        vx: Math.cos(ang) * speed,
        vy: Math.sin(ang) * speed - (opts.lift || 0),
        life, age: 0, delay: opts.delay || 0,
        gravity: opts.gravity || 0, drag: opts.drag || 2,
        color: pick(opts.colors), size: rand(opts.size[0], opts.size[1]),
        home: opts.home || null,
      });
    }
    sparksDirty = true;
  }

  return {
    init,

    // A button was pressed: small ripple through the grid plus a few sparks.
    press(x, y) {
      ripple(x, y, RGB.cyan, 0.6);
      burst(x, y, 10, { speed: [80, 220], life: [0.2, 0.4], size: [2, 4], colors: [RGB.cyan, RGB.white] });
    },

    // Correct answer: sparks fly from (x, y) into (tx, ty), then onArrive runs
    // once; a green packet stream lights a path through the graph.
    correct(x, y, tx, ty, onArrive, streak = 1) {
      let done = false;
      const arrive = () => { if (!done) { done = true; onArrive && onArrive(); } };
      if (!sparks || !animated()) arrive();
      else setTimeout(arrive, 900);
      ripple(x, y, RGB.ok, 1);
      fx.tint = { color: RGB.ok, amt: 1 };
      burst(x, y, 46, {
        speed: [180, 420], life: [0.9, 1.4], size: [3, 6], drag: 2, delay: 0.12,
        colors: [RGB.ok, RGB.ok, RGB.white, RGB.cyan], home: { x: tx, y: ty, arrive },
      });
      burst(x, y, 18, { speed: [60, 200], life: [0.3, 0.6], size: [2, 4], colors: [RGB.white, RGB.ok] });
      if (!graph) return;
      const start = (Math.random() * graph.nodes.length) | 0;
      const path = walk(start, 4 + Math.min(streak, 4));
      if (!path.length) return;
      graph.nodes[start].glow = 1;
      graph.nodes[start].color = RGB.ok;
      for (let i = 0; i < 3 + Math.min(streak, 3); i++) {
        packets.push({
          edge: path[0], from: start, t: -i * 0.12, speed: 3.2,
          color: RGB.ok, size: 13 - i * 1.5, path: path.slice(1),
        });
      }
      fx.boost = Math.max(fx.boost, 0.6);
    },

    // Wrong answer: red sparks fall from (x, y) and a node in the graph faults.
    wrong(x, y) {
      ripple(x, y, RGB.bad, 1.2);
      fx.tint = { color: RGB.bad, amt: 1.3 };
      burst(x, y, 36, {
        speed: [150, 480], life: [0.45, 0.9], size: [2, 5], gravity: 900, drag: 1.5,
        colors: [RGB.bad, RGB.bad, RGB.amber, RGB.white],
      });
      if (!graph) return;
      const candidates = graph.nodes.map((_, i) => i).filter(i => graph.adj[i].length);
      if (!candidates.length) return;
      const node = pick(candidates);
      graph.nodes[node].fault = 1;
      for (const k of graph.adj[node]) {
        graph.edges[k].glow = 1;
        graph.edges[k].color = RGB.bad;
        packets.push({ edge: k, from: node, t: 0, speed: 2.2, color: RGB.bad, size: 10, path: [] });
      }
    },

    // Moving to the next screen: the grid surges forward.
    warp() {
      fx.boost = 1.4;
    },

    // A strong result: a wide spray of sparks from (x, y).
    celebrate(x, y) {
      ripple(x, y, RGB.magenta, 1.2);
      burst(x, y, 170, {
        speed: [200, 700], life: [1.1, 2], size: [3, 6], gravity: 520, drag: 1.2, lift: 160,
        colors: [RGB.cyan, RGB.magenta, RGB.ok, RGB.amber, RGB.white],
      });
    },
  };
})();

FX.init();
