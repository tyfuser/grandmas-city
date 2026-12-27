/* GRID.cells: [列, 行, 区序号, 便利店, 八件事的设施数 x8, 名称含养老类关键词的设施] */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], num = n => Math.round(n).toLocaleString('zh-CN'), wait = ms => new Promise(r => setTimeout(r, ms));
const NEED = [['买菜', '#ffc857', '060703|060705|060706|060400'], ['看病', '#ff5d5d', '090100|090300'], ['买药', '#ff8a4c', '090601'], ['逛公园', '#7fe0a7', '110101'], ['坐公交', '#59c3e8', '150700'], ['上厕所', '#a99bff', '200300'], ['下馆子', '#ff9ec4', '050100'], ['去银行', '#e8dfc8', '160100']].map(([k, c, type]) => ({ k, c, type, rgb: [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16) / 255) }));
const AGE = [['年轻人', 1.3], ['60 多岁', 1.0], ['70 多岁', .93], ['80 多岁', .78], ['大病初愈', .46]], MIN = 15, DETOUR = 1.3, PICK = 5, FULL = 7;
const KX = GRID.step[0] * 111.32 * Math.cos(37.85 * Math.PI / 180), KY = GRID.step[1] * 110.95;
const cells = GRID.cells.map((r, i) => ({ i, x: r[0], y: r[1], X: r[0] * KX, Y: r[1] * KY, d: r[2], shop: r[3], n: r.slice(4, 12), old: r[12], pos: [GRID.origin[0] + r[0] * GRID.step[0], GRID.origin[1] + r[1] * GRID.step[1]] }));
const at = new Map(cells.map(c => [c.x + ',' + c.y, c])), get = (x, y) => at.get(x + ',' + y), lived = cells.filter(c => c.shop > 0), tot = p => p.reduce((a, b) => a + b, 0);
const speedAt = t => { const i = Math.min(3, t | 0); return AGE[i][1] + (AGE[i + 1][1] - AGE[i][1]) * (t - i); };

/* ---------- 走得到吗 ---------- */
function reach(v) { // 以街坊中心为圆心，半径 = 步速 × 15 分钟 ÷ 绕路系数；假设设施在格内均匀分布，算每件事至少有一处的概率
  const R = v * MIN * .06 / DETOUR, W = [], S = 8;
  for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { let h = 0; for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) if (Math.hypot((a + (i + .5) / S - .5) * KX, (b + (j + .5) / S - .5) * KY) <= R) h++; if (h) W.push([a, b, h / S / S]); }
  return cells.map(c => { const p = [0, 0, 0, 0, 0, 0, 0, 0]; for (const [a, b, w] of W) { const o = get(c.x + a, c.y + b); if (o) for (let k = 0; k < 8; k++) p[k] += o.n[k] * w; } return p.map(l => 1 - Math.exp(-l)); });
}
const YOUNG = reach(1.3), OLD = reach(.78);
cells.forEach((c, i) => { c.young = tot(YOUNG[i]); c.loss = c.young - tot(OLD[i]); });
const base = lived.filter(c => c.young >= FULL).length;

/* ---------- 花田：每根花丝一个实例 ---------- */
const cv = $('#gl'), gl = cv.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true });
const PER = 4, SEG = 9, hash = n => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const VS = `#version 300 es
precision highp float; precision highp sampler2D;
layout(location=0) in float t; layout(location=1) in vec2 c; layout(location=2) in vec4 h; layout(location=3) in vec2 id;
uniform mat4 M; uniform sampler2D P; uniform float R,time,grow,px,tip,zoom,near; uniform vec3 pal[8]; uniform int only; uniform vec2 far;
out vec4 col;
vec3 ramp(float x){ vec3 a=vec3(.20,.17,.42),b=vec3(.62,.16,.50),c=vec3(1.,.36,.30),d=vec3(1.,.74,.32),e=vec3(1.,.95,.78);
  return x<.35?mix(a,b,x/.35):x<.62?mix(b,c,(x-.35)/.27):x<.86?mix(c,d,(x-.62)/.24):mix(d,e,(x-.86)/.14); }
void main(){
  int k=int(id.x), n=int(id.y); float T=0.; for(int i=0;i<8;i++) T+=texelFetch(P,ivec2(i,n),0).r; T/=8.; bool stem=k==8; float p=stem?T:texelFetch(P,ivec2(k,n),0).r;
  float g=smoothstep(0.,1.,clamp(grow*1.9-length(c-far)/26.,0.,1.));
  float open=smoothstep(.04,.95,p), L=R*(.42+.58*h.x)*(.1+.9*open)*g, s=tip>.5?1.:t;
  float a=(id.x+.08+.84*h.y)/8.*6.28318+h.w*.5, bend=(h.z-.5)*.9*s;
  vec2 dir=vec2(cos(a+bend),sin(a+bend));
  float lift=.22+.78*h.z; float z=L*(sin(s*1.75)*lift*.95)*(.35+.65*open);
  vec2 wind=vec2(sin(time*.7+c.x*.55+c.y*.3+h.x*2.),cos(time*.55+c.y*.6))*L*.07*s*s;
  float H=2.7*pow(T,2.2)*(.82+.36*h.w)*g; vec2 root=c+(vec2(h.w,fract(h.w*7.3))-.5)*.34, sway=vec2(sin(time*.5+c.x*.4),cos(time*.43+c.y*.4))*H*.035;
  vec3 w=stem?vec3(root+sway*s*s,H*s):vec3(root+sway+dir*L*s*(1.-.22*lift*s)+wind,H+z*.8);
  gl_Position=M*vec4(w,1.); float fog=mix(1.,exp(-max(0.,gl_Position.w-9.)*.16),near); gl_PointSize=clamp(px*(.8+1.9*h.x*h.x)*zoom,1.,9.*px)*(.4+.6*open);
  float sel=only<0?1.:(only==k?1.9:.05);
  vec3 q=stem?ramp(T)*.8:only>=0?pal[k]:mix(ramp(T),pal[k],near*.8); if(stem) sel=only<0?1.:.25;
  col=vec4(q,(stem?(tip>.5?0.:.05+.3*s):(tip>.5?.8:mix(.10,.42,s))*(.1+.9*open)*(.35+.65*T))*sel*g*fog);
}`, FS = `#version 300 es
precision highp float; in vec4 col; out vec4 o; uniform float tip,gain;
void main(){ float a=col.a*gain; if(tip>.5){ float d=length(gl_PointCoord-.5)*2.; a*=1.-smoothstep(.45,1.,d);} o=vec4(col.rgb*a,1.); }`;
const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
const prog = gl.createProgram(); gl.attachShader(prog, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
const U = n => gl.getUniformLocation(prog, n), u = Object.fromEntries(['M', 'P', 'R', 'time', 'grow', 'px', 'tip', 'zoom', 'pal', 'only', 'far', 'gain', 'near'].map(n => [n, U(n)]));
const inst = []; cells.forEach((c, i) => { for (let k = 0; k < 8; k++) if (YOUNG[i][k] > .06) for (let j = 0; j < PER; j++) { const s = i * 40 + k * 4 + j; inst.push(c.X, c.Y, hash(s), (j + hash(s + .3)) / PER, hash(s + .7), hash(i + .5), k, i); } if (tot(YOUNG[i]) > .5) inst.push(c.X, c.Y, .5, .5, .5, hash(i + .5), 8, i); });
const count = inst.length / 8, buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(inst), gl.STATIC_DRAW);
const tb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(SEG).map((_, i) => i / (SEG - 1)), gl.STATIC_DRAW);
const vao = div => { const v = gl.createVertexArray(); gl.bindVertexArray(v); if (div) { gl.bindBuffer(gl.ARRAY_BUFFER, tb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 1, gl.FLOAT, false, 0, 0); } gl.bindBuffer(gl.ARRAY_BUFFER, buf); [[1, 2, 0], [2, 4, 8], [3, 2, 24]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, 32, o); gl.vertexAttribDivisor(l, div); }); return v; };
const lineV = vao(1), dotV = vao(0), tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
const setP = p => gl.texImage2D(gl.TEXTURE_2D, 0, gl.R32F, 8, cells.length, 0, gl.RED, gl.FLOAT, new Float32Array(p.flat()));
gl.uniform3fv(u.pal, NEED.flatMap(n => n.rgb)); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.clearColor(14 / 255, 11 / 255, 18 / 255, 1);

/* ---------- 镜头 ---------- */
const mass = lived.reduce((s, c) => s + c.shop, 0), CX = lived.reduce((s, c) => s + c.X * c.shop, 0) / mass, CY = lived.reduce((s, c) => s + c.Y * c.shop, 0) / mass;
const HOME = { x: CX - 2.6, y: CY - .2, d: 43, tilt: 1.08, yaw: -.5 }; let cam = { ...HOME }, M = null, mode = 0, grow = 0, only = -1, level = 0, P1 = null;
const mul = (a, b) => { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; };
function matrix() {
  const f = 1 / Math.tan(.29), as = cv.width / cv.height, n = .1, r = 400, c = Math.cos, s = Math.sin, { x, y, d, tilt: t, yaw: w } = cam;
  const proj = [f / as, 0, 0, 0, 0, f, 0, 0, 0, 0, (r + n) / (n - r), -1, 0, 0, 2 * r * n / (n - r), 0];
  const rot = [c(w), s(w) * c(t), s(w) * s(t), 0, -s(w), c(w) * c(t), c(w) * s(t), 0, 0, -s(t) * -1, c(t), 0, 0, 0, -d, 1]; rot[9] = s(t); rot[6] = -c(w) * s(t); rot[2] = -s(w) * s(t); rot[10] = c(t);
  return mul(proj, mul(rot, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -x, -y, 0, 1]));
}
const project = (X, Y, Z = 0) => { const w = M[3] * X + M[7] * Y + M[11] * Z + M[15]; return [(M[0] * X + M[4] * Y + M[8] * Z + M[12]) / w * .5 * innerWidth + innerWidth / 2, innerHeight / 2 - (M[1] * X + M[5] * Y + M[9] * Z + M[13]) / w * .5 * innerHeight, w]; };
let flyId = 0; const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
function fly(to, ms = 2200) { const a = { ...cam }, t0 = performance.now(), id = ++flyId; return new Promise(r => { const f = () => { if (id !== flyId) return r(); const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k); for (const q in to) cam[q] = q === 'd' ? a.d * (to.d / a.d) ** e : a[q] + (to[q] - a[q]) * e; k < 1 ? requestAnimationFrame(f) : r(); }; f(); }); }
const DIST = GRID.districts.map((n, d) => { const g = lived.filter(c => c.d === d), w = g.reduce((s, c) => s + c.shop, 0); return { n: n.replace('区', ''), X: g.reduce((s, c) => s + c.X * c.shop, 0) / w, Y: g.reduce((s, c) => s + c.Y * c.shop, 0) / w }; });
let last = 0, tags = [];
function frame(ms) {
  requestAnimationFrame(frame); const dt = Math.min(60, ms - last); last = ms; if (document.body.classList.contains('inside') && mode > 1200) return; mode = document.body.classList.contains('inside') ? mode + dt : 0;
  grow = Math.min(1, grow + dt / 3800); if (!drag && !flying()) cam.yaw += dt * .0000085;
  M = matrix(); gl.viewport(0, 0, cv.width, cv.height); gl.clear(gl.COLOR_BUFFER_BIT); gl.uniformMatrix4fv(u.M, false, M);
  const z = Math.max(.7, Math.min(3.2, 46 / cam.d)); gl.uniform1f(u.R, speedAt(level) * MIN * .06 / DETOUR * .56); gl.uniform1f(u.near, Math.max(0, Math.min(1, (30 - cam.d) / 16))); gl.uniform1f(u.time, ms / 1000); gl.uniform1f(u.grow, grow); gl.uniform1f(u.px, cv.width / innerWidth); gl.uniform1f(u.zoom, z); gl.uniform1i(u.only, only); gl.uniform2f(u.far, CX, CY);
  gl.uniform1f(u.gain, Math.min(1.9, .62 + .34 * z)); gl.bindVertexArray(lineV); gl.uniform1f(u.tip, 0); gl.drawArraysInstanced(gl.LINE_STRIP, 0, SEG, count);
  gl.uniform1f(u.gain, .8); gl.bindVertexArray(dotV); gl.uniform1f(u.tip, 1); gl.drawArrays(gl.POINTS, 0, count);
  for (const t of tags) { const [x, y, w] = project(t.X, t.Y, t.Z || 0); t.el.style.transform = `translate(${x}px,${y}px)` + (t.pin ? ' translateY(-100%)' : ' translate(-50%,-50%)'); t.el.style.display = w > 0 && x > 0 && x < innerWidth ? '' : 'none'; }
}
let flyingUntil = 0; const flying = () => performance.now() < flyingUntil;
function drawTags() {
  $('#labels').innerHTML = ''; tags = [];
  const add = (html, X, Y, cls, pin) => { const el = document.createElement('span'); el.className = cls; el.innerHTML = html; $('#labels').append(el); tags.push({ el, X, Y, pin, Z: pin ? 1.6 : 3.1 }); };
  DIST.forEach(d => add(d.n, d.X, d.Y, ''));
  if (mending) { mine.forEach((c, i) => add(`<b>${i + 1}</b>你选的`, c.X, c.Y, 'pin', 1)); if (showAI) ai.forEach((c, i) => add(`<b>${i + 1}</b>${GRID.districts[c.d]}`, c.X, c.Y, 'pin ai', 1)); }
}
function size() { const p = Math.min(2, devicePixelRatio); cv.width = innerWidth * p; cv.height = innerHeight * p; drawSteps(); }

/* ---------- 手势 ---------- */
let drag = null;
cv.onpointerdown = e => { flyId++; drag = { x: e.clientX, y: e.clientY, m: 0, turn: e.shiftKey || e.button === 2 }; cv.setPointerCapture(e.pointerId); };
cv.onpointermove = e => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.m += Math.abs(dx) + Math.abs(dy); if (drag.turn) { cam.yaw += dx * .005; cam.tilt = Math.max(0, Math.min(1.25, cam.tilt - dy * .004)); } else { const k = cam.d * .597 / innerHeight, c = Math.cos(cam.yaw), s = Math.sin(cam.yaw), b = dy / Math.cos(Math.min(1.1, cam.tilt)); cam.x -= (dx * c + b * -s * -1 * -1) * k * 1; cam.y -= (-dx * s - b * c) * k; } };
cv.onpointerup = e => { const tap = drag && drag.m < 6; drag = null; if (!tap) return; let b = null, m = 26; for (const c of lived) { const [x, y, w] = project(c.X, c.Y, 2.7 * (tot(P1[c.i]) / 8) ** 2.2); if (w < 0) continue; const d = Math.hypot(x - e.clientX, y - e.clientY); if (d < m) { m = d; b = c; } } if (!b) return; if (mending) { if (mine.length < PICK && !mine.includes(b)) { mine.push(b); drawMend(); } } else enter(b); };
cv.oncontextmenu = e => e.preventDefault();
cv.addEventListener('wheel', e => { e.preventDefault(); flyId++; cam.d = Math.max(4, Math.min(90, cam.d * Math.exp(e.deltaY * .0012))); }, { passive: false });

/* ---------- 年纪 ---------- */
function setAge(t) {
  level = t; $('#age').value = t; const v = speedAt(t), p = reach(v), i = Math.round(t); P1 = p; setP(p);
  $$('#ages button').forEach((b, k) => b.setAttribute('aria-pressed', k === i));
  const n = lived.filter(c => tot(p[c.i]) >= FULL).length;
  $('#say').innerHTML = i === 0 ? `年轻时，太原约有<b>${num(n)}</b>个街坊，走 15 分钟就能办齐日子里的八件小事。` : `${['', '六十多岁', '七十多岁', '八十多岁', '大病初愈'][i]}，还剩<b>${num(n)}</b>个。店没有关，路没有断，只是${i === 4 ? '走不动了' : '走得慢了'}。`;
  drawSteps(); if (document.body.classList.contains('inside')) judge();
}
function drawSteps() { // 脚印：左右脚交替，步子随年纪变短
  const W = $('#steps').clientWidth || 1000; let x = 0, h = '', k = 0; while (x < W) { const t = x / W * 4, on = t <= level, v = speedAt(t); h += `<ellipse cx="${x.toFixed(1)}" cy="${k % 2 ? 19 : 11}" rx="${(2.2 + v * 2.2).toFixed(1)}" ry="2" fill="${on ? '#ff7a59' : '#f4ece2'}" opacity="${on ? 1 : .32}"/>`; x += 5 + v * 11; k++; } $('#steps').innerHTML = h;
}
let slideId = 0; function slideTo(to, ms = 1500) { const a = level, t0 = performance.now(), id = ++slideId; return new Promise(r => { const f = () => { if (id !== slideId) return r(); const k = Math.min(1, (performance.now() - t0) / ms); setAge(a + (to - a) * ease(k)); k < 1 ? requestAnimationFrame(f) : r(); }; f(); }); }
$('#ages').innerHTML = AGE.map((a, i) => `<button style="left:${i * 25}%" data-a="${i}">${a[0]}</button>`).join(''); $$('#ages button').forEach(b => b.onclick = () => slideTo(+b.dataset.a)); $('#age').oninput = e => { slideId++; setAge(+e.target.value); };
$('#needs').innerHTML = NEED.map((n, k) => `<button style="--c:${n.c}" data-k="${k}">${n.k}</button>`).join(''); $$('#needs button').forEach(b => b.onclick = () => focus(only === +b.dataset.k ? -1 : +b.dataset.k));
function focus(k) { only = k; $('#needs').classList.toggle('one', k >= 0); $$('#needs button').forEach((b, i) => b.setAttribute('aria-pressed', i === k)); }

/* ---------- 如果只能建五座养老服务站 ---------- */
let mending = false, mine = [], showAI = false; const ring = c => { const o = []; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) { const q = get(c.x + a, c.y + b); if (q) o.push(q); } return o; };
cells.forEach(c => c.want = ring(c).some(o => o.old) ? 0 : c.loss * Math.min(1, c.shop / 8)); // 80 多岁少掉的事 × 街坊有多热闹；附近已有养老设施的不计
const gain = l => [...new Set(l.flatMap(ring))].reduce((s, c) => s + c.want, 0);
const ai = (() => { const o = []; for (let k = 0; k < PICK; k++) { const had = new Set(o.flatMap(ring)); let b, m = -1; for (const c of lived) { const g = ring(c).reduce((s, q) => s + (had.has(q) ? 0 : q.want), 0); if (g > m) { m = g; b = c; } } o.push(b); } return o; })();
function drawMend() {
  const n = mine.length, r = n ? gain(mine) / gain(ai.slice(0, n)) * 100 : 0;
  $('#mend').innerHTML = `${n ? `<b>${Math.round(r)}</b>分，算法放 ${n} 座是 100 分。` : '在花田里点五个地方，建养老服务站。'}<br>失去越多、住得越密、附近又没有养老设施的地方，得分越高。${n < PICK && n ? `还能建 ${PICK - n} 座。` : ''}<br><button id="aiB">${showAI ? '收起算法的选择' : '看算法选哪里'}</button><button id="re">重来</button>`;
  $('#aiB').onclick = () => { showAI = !showAI; drawMend(); }; $('#re').onclick = () => { mine = []; showAI = false; drawMend(); }; drawTags();
}
function setMend(on) { mending = on; $('#mend').hidden = !on; $('#mendBtn').setAttribute('aria-pressed', on); if (on) { leave(); if (level < 2.9) slideTo(3); drawMend(); } else drawTags(); }
$('#mendBtn').onclick = () => setMend(!mending);

/* ---------- 走进一户：高德地图与真实步行路线 ---------- */
let map = null, AM = null, ready = null, things = [], found = [], run = 0, origin = null; const cache = new Map();
const load = () => ready || (ready = (async () => {
  const cfg = window.AMAP_CONFIG || {}; if (!cfg.key) throw Error('还没有配置高德 Key'); window._AMapSecurityConfig = { securityJsCode: cfg.securityJsCode };
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://webapi.amap.com/loader.js'; s.onload = ok; s.onerror = () => no(Error('连不上高德地图')); document.head.append(s); });
  AM = await AMapLoader.load({ key: cfg.key, version: '2.0', plugins: ['AMap.Geocoder', 'AMap.PlaceSearch', 'AMap.Walking'] });
  map = new AM.Map('map', { viewMode: '3D', zoom: 16, pitch: 48, rotation: -18, center: [112.56, 37.86], mapStyle: 'amap://styles/dark', skyColor: '#0e0b12', showLabel: false });
})().catch(e => { ready = null; throw e; }));
const ask1 = f => new Promise(r => { const t = setTimeout(() => r(['timeout']), 9000); f((s, d) => { clearTimeout(t); r([s, d]); }); }), ask = async f => { let o; for (let i = 0; i < 4; i++) { o = await ask1(f); if (o[0] === 'complete' || o[0] === 'no_data') break; await wait(500 + 600 * i); } return o; }, safe = s => String(s || '').replace(/[<>&"]/g, '');
const meters = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (a[1] - b[1]) * 110950);
const mark = (p, html, anchor, z = 120) => { const m = new AM.Marker({ position: p, anchor, zIndex: z, content: html }); map.add(m); things.push(m); return m; };
async function enter(c) { flyingUntil = performance.now() + 1500; fly({ x: c.X, y: c.Y, d: 7, tilt: .95 }, 1500); load().catch(() => {}); const id = ++run; await wait(1150); if (id === run) openAt(c.pos); }
function leave() { run++; if (!document.body.classList.contains('inside')) return; document.body.classList.remove('inside'); $('#house').hidden = true; mode = 0; fly(HOME, 2000); }
$('#back').onclick = leave;
async function openAt(pos, name) {
  const id = ++run; document.body.classList.add('inside'); $('#house').hidden = false; $('#home').textContent = name || '　'; $('#verdict').textContent = '正在问高德，从这里怎么走…'; $('#list').innerHTML = ''; found = [];
  try { await load(); } catch (e) { $('#verdict').textContent = e.message; return; } if (id !== run) return;
  map.remove(things); things = []; origin = pos; map.setZoomAndCenter(16, pos, true); mark(pos, '<div class="me"></div>', 'center', 200);
  const key = pos.map(v => v.toFixed(4)).join(), had = cache.get(key) || { r: [] }; cache.set(key, had);
  if (!had.addr) { const [s, d] = await ask(cb => new AM.Geocoder({ radius: 500 }).getAddress(pos, cb)); if (s === 'complete' && d.regeocode) { had.addr = safe(d.regeocode.formattedAddress.replace(/^山西省太原市/, '')); had.city = d.regeocode.addressComponent.adcode; } }
  if (id !== run) return; $('#home').textContent = name || had.addr || '这个街坊';
  const one = async k => {
    let r = had.r[k];
    if (!r) {
      const [s, d] = await ask(cb => new AM.PlaceSearch({ type: NEED[k].type, pageSize: 1, city: had.city || '太原' }).searchNearBy('', pos, 3000, cb)); if (id !== run) return;
      if (s === 'complete' && d.poiList.pois.length) {
        const p = d.poiList.pois[0], to = [p.location.lng, p.location.lat], [ws, w] = await ask(cb => new AM.Walking().search(pos, to, cb)); if (id !== run) return;
        const rt = ws === 'complete' && w.routes && w.routes[0]; r = { k, name: safe(p.name), to, m: rt ? rt.distance : null, err: rt ? 0 : 1, path: rt ? [pos, ...rt.steps.flatMap(q => q.path.map(l => [l.lng, l.lat])), to] : null }; if (rt) had.r[k] = r;
      } else r = s === 'no_data' || s === 'complete' ? had.r[k] = { k, none: 1 } : { k, err: 1 };
    }
    r = { ...r }; found.push(r);
    if (r.path) { const c = NEED[k].c, L = (w, o, st) => { const l = new AM.Polyline({ path: r.path, strokeColor: c, strokeWeight: w, strokeOpacity: o, strokeStyle: st || 'solid', strokeDasharray: [3, 7], lineJoin: 'round', lineCap: 'round', zIndex: 60 + k }); map.add(l); things.push(l); return l; }; r.rest = L(2, .55, 'dashed'); r.halo = L(12, .16); r.go = L(3.5, 1); r.halt = mark(pos, `<div class="halt" style="--c:${c}"></div>`, 'center', 150); }
    if (r.to) { r.dot = mark(r.to, '<div></div>', 'center'); const right = r.to[0] >= pos[0]; r.tip = mark(r.to, '<div></div>', right ? 'middle-left' : 'middle-right', 130); r.tip.setOffset(new AM.Pixel(right ? 10 : -10, 0)); }
    judge();
  };
  const q = [0, 1, 2, 3, 4, 5, 6, 7]; await Promise.all([0, 1, 2].map(async () => { while (q.length && id === run) await one(q.shift()); }));
  if (id === run) map.setFitView(things.filter(t => t.CLASS_NAME !== 'x'), false, [90, 190, 560, 90], 17);
}
function judge() {
  const v = speedAt(level), far = v * MIN * 60; let ok = 0, all = 0;
  $('#list').innerHTML = [...found].sort((a, b) => a.k - b.k).map(r => {
    const n = NEED[r.k], t = r.m == null ? null : r.m / v / 60, out = t == null || t > MIN; if (!r.err) all++; if (!out) ok++;
    if (r.path) { let s = 0, cut = null, path = [r.path[0]]; const len = r.path.reduce((a, p, i) => i ? a + meters(r.path[i - 1], p) : 0, 0), lim = out ? far / r.m * len : Infinity; for (let i = 1; i < r.path.length; i++) { const a = r.path[i - 1], b = r.path[i], d = meters(a, b); if (s + d > lim) { const f = (lim - s) / d; cut = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; path.push(cut); break; } s += d; path.push(b); } r.go.setPath(path); r.halo.setPath(path); cut ? (r.halt.setPosition(cut), r.halt.show()) : r.halt.hide(); }
    if (r.dot) { r.dot.setContent(`<div class="dot ${out ? 'far' : ''}" style="--c:${n.c}"></div>`); r.tip.setContent(`<div class="tip ${out ? 'far' : ''}" style="--c:${n.c}"><b>${n.k}</b> ${t == null ? '' : Math.round(t) + ' 分钟'}</div>`); }
    return `<li class="${out ? 'far' : ''}"><b style="color:${n.c}">${n.k}</b><span title="${r.name || ''}">${r.none ? '3 公里内没有' : r.err ? '没查到路线' : r.name}</span><em style="font-style:normal">${t == null ? '' : Math.round(t) + ' 分钟'}</em></li>`;
  }).join('');
  const who = AGE[Math.round(level)][0]; $('#verdict').innerHTML = found.length < 8 ? `正在问高德，从这里怎么走… ${found.length} / 8` : ok === all ? `${who}从这里出发，15 分钟内 <b>${ok}</b> 件事都走得到。` : `${who}从这里出发，15 分钟内走得到 <b>${ok}</b> 件，共 ${all} 件。圆圈是 15 分钟用完时，停在路上的地方。`;
}
$('#find').onsubmit = async e => {
  e.preventDefault(); const q = $('#addr').value.trim(); if (!q) return; if (mending) setMend(false); $('#addr').blur(); document.body.classList.add('inside'); $('#house').hidden = false; $('#home').textContent = q; $('#verdict').textContent = '正在找…'; $('#list').innerHTML = '';
  try { await load(); } catch (x) { $('#verdict').textContent = x.message; return; }
  let [s, d] = await ask(cb => new AM.PlaceSearch({ pageSize: 1 }).search(q, cb)), p = s === 'complete' && d.poiList && d.poiList.pois[0]; if (!p) { [s, d] = await ask(cb => new AM.Geocoder().getLocation(q, cb)); p = s === 'complete' && d.geocodes && d.geocodes[0]; }
  if (!p) { $('#verdict').textContent = '没找到这个地址，换个写法试试。'; return; } openAt([p.location.lng, p.location.lat], safe(p.name || p.formattedAddress || q));
};

/* ---------- 播放 ---------- */
let telling = 0;
async function tell() {
  if (telling) { telling = 0; $('#tellBtn').textContent = '播放'; return; } const id = telling = Date.now(), on = () => telling === id, beat = async ms => { for (let t = 0; t < ms && on(); t += 100) await wait(100); };
  const say = h => { if (on()) $('#say').innerHTML = h; }; $('#tellBtn').textContent = '停止'; setMend(false); leave(); focus(-1); setAge(0); grow = 0; Object.assign(cam, { ...HOME, d: 26, tilt: 1.12, yaw: -1 }); flyingUntil = Infinity;
  const demo = lived.filter(c => c.young > 7.6 && c.shop >= 8).sort((a, b) => b.loss - a.loss)[0];
  load().catch(() => {}); fly({ ...HOME }, 7500); say('这是太原。每朵花是一个 500 米见方的街坊。走 15 分钟能办的事越多，花开得越高、越亮。'); await beat(9000);
  if (on()) fly({ x: CX, y: CY, d: 12, tilt: 1.1, yaw: -.1 }, 4000); say('八种颜色，是日子里的八件小事：买菜、看病、买药、逛公园、坐公交、上厕所、下馆子、去银行。'); await beat(8000);
  if (on()) fly({ ...HOME, d: 48 }, 3500); await beat(3000); if (on()) await slideTo(3, 7000); await beat(3500); if (on()) await slideTo(4, 3500); await beat(3500);
  if (on()) { setAge(0); flyingUntil = 0; enter(demo); } for (let i = 0; i < 26 && on() && !(i > 3 && found.length === 8); i++) await beat(1000); await beat(4500); if (on()) await slideTo(3, 5000); await beat(6000);
  if (on()) { setMend(true); showAI = true; drawMend(); say('六区名称含“日间照料”的地方只有 9 处。如果只能先建五座养老服务站，你会放在哪里？'); } await beat(8000);
  if (telling === id) { telling = 0; flyingUntil = 0; $('#tellBtn').textContent = '播放'; }
}
$('#tellBtn').onclick = tell; $('#source').textContent = GRID.source + ' · 步速：Bohannon 2008、Peel 2013，年轻人为设定值';
addEventListener('resize', size); size(); setAge(0); drawTags(); requestAnimationFrame(frame);
