/* GRID.cells: [列, 行, 区序号, 便利店, 八类设施数 x8, 养老类设施] */
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)], wait = ms => new Promise(r => setTimeout(r, ms)), safe = s => String(s || '').replace(/[<>&"]/g, '');
const NEED = [['买菜', '#3f8f3c', '060703|060705|060400', '菜市场或超市', '菜'], ['看病', '#d0243a', '090100|090300', '医院或诊所', '医'], ['买药', '#e87a12', '090601', '药店', '药'], ['公园', '#13806a', '110101', '公园', '园'], ['公交', '#2a67ad', '150700', '公交站', '车'], ['厕所', '#7455bd', '200300', '公厕', '厕'], ['吃饭', '#bd3f79', '050100', '餐馆', '饭'], ['银行', '#80602a', '160100', '银行', '银']].map(([k, c, type, full, ch]) => ({ k, c, type, full, ch }));
const AGE = [['年轻时', 1.3], ['60 多岁', 1.0], ['70 多岁', .93], ['80 多岁', .78], ['生病后', .46]], MIN = 15, DETOUR = 1.3, ADD = 5, DIRS = 16;
const KX = GRID.step[0] * 111.32 * Math.cos(37.85 * Math.PI / 180), KY = GRID.step[1] * 110.95;
const cells = GRID.cells.map((r, i) => ({ i, x: r[0], y: r[1], d: r[2], shop: r[3], n: r.slice(4, 12), pos: [GRID.origin[0] + r[0] * GRID.step[0], GRID.origin[1] + r[1] * GRID.step[1]] }));
const at = new Map(cells.map(c => [c.x + ',' + c.y, c])), get = (x, y) => at.get(x + ',' + y), lived = cells.filter(c => c.shop > 0);

/* ---------- 估算：15 分钟内走得到哪几件事 ---------- */
function weights(v) { const R = v * MIN * .06 / DETOUR, W = [], S = 8; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) { let h = 0; for (let i = 0; i < S; i++) for (let j = 0; j < S; j++) if (Math.hypot((a + (i + .5) / S - .5) * KX, (b + (j + .5) / S - .5) * KY) <= R) h++; if (h) W.push([a, b, h / S / S]); } return W; }
const WT = AGE.map(a => weights(a[1]));
const LAM = WT.map(W => cells.map(c => { const l = Array(8).fill(0); for (const [a, b, w] of W) { const o = get(c.x + a, c.y + b); if (o) for (let k = 0; k < 8; k++) l[k] += o.n[k] * w; } return l; }));
const HALF = Math.log(2), can = l => l >= HALF, count = l => l.filter(can).length; // 至少有一处的概率 ≥ 50% 记为走得到
const stat = LAM.map(L => ({ avg: lived.reduce((s, c) => s + count(L[c.i]), 0) / lived.length, need: NEED.map((_, k) => lived.filter(c => can(L[c.i][k])).length) }));

let mode = 'addr', age = 3, only = -1, siteK = 3, mine = null, map = null, AM = null;
const val = (a, c) => only >= 0 ? 1 - Math.exp(-LAM[a][c.i][only]) : LAM[a][c.i].reduce((s, l) => s + 1 - Math.exp(-l), 0) / 8;

/* ---------- 三维柱子：画在高德地图的 WebGL 图层里 ---------- */
const TALL = 4600; let gl, prog, U = {}, bS, bD, nV = 0, xy, MVP = null, from = [], to = [], young = [], t0 = 0, fade = 1, fadeTo = 1;
const VS = `attribute vec3 p; attribute vec3 uv; attribute vec3 v; uniform mat4 M; uniform float k,ghost,H; varying vec3 q; varying float t,z;
void main(){ float a=mix(v.x,v.y,k), h=pow(a,2.3), y=pow(v.z,2.3); z=p.z; t=ghost>.5?v.z:a; q=uv; float e=ghost>.5?mix(h,max(h,y),p.z):h*p.z; gl_Position=M*vec4(p.xy,e*H+2.,1.); if((ghost>.5&&y-h<.015)||(ghost<.5&&a<.02)) gl_Position=vec4(2.,2.,2.,1.); }`;
const FS = `precision highp float; varying vec3 q; varying float t,z; uniform float ghost,fade;
vec3 ramp(float x){ vec3 a=vec3(1.,.90,.62),b=vec3(1.,.76,.26),c=vec3(.96,.48,.16),d=vec3(.86,.21,.14),e=vec3(.56,.07,.14); return x<.35?mix(a,b,x/.35):x<.6?mix(b,c,(x-.35)/.25):x<.85?mix(c,d,(x-.6)/.25):mix(d,e,(x-.85)/.15); }
void main(){ vec2 d=min(q.xy,1.-q.xy); float rim=1.-smoothstep(.0,.07,min(d.x,q.z>.95?d.y:1.)); vec3 c=ramp(t);
 if(ghost>.5){ float a=(.07+.33*rim)*fade; gl_FragColor=vec4(vec3(.50,.20,.12)*a,a); return; }
 float s=mix(.62,1.08,q.z)*mix(.86,1.,z); c=min(c*s+rim*.10*q.z,1.); gl_FragColor=vec4(c*fade,fade); }`;
function initGL(g) {
  gl = g; const mk = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
  prog = gl.createProgram(); gl.attachShader(prog, mk(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, mk(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); for (const n of ['M', 'k', 'ghost', 'H', 'fade']) U[n] = gl.getUniformLocation(prog, n);
  const cc = map.customCoords; cc.setCenter(GRID.origin); xy = cc.lngLatsToCoords(cells.map(c => c.pos)); const e = cc.lngLatsToCoords([GRID.origin, [GRID.origin[0] + GRID.step[0], GRID.origin[1] + GRID.step[1]]]), w = Math.abs(e[1][0] - e[0][0]) * .39, h = Math.abs(e[1][1] - e[0][1]) * .39, S = [];
  const quad = (a, b, c, d, s) => [[a, 0, 0], [b, 1, 0], [c, 1, 1], [a, 0, 0], [c, 1, 1], [d, 0, 1]].forEach(([p, u, v]) => S.push(...p, u, v, s));
  for (const [x, y] of xy) { const A = [x - w, y - h], B = [x + w, y - h], C = [x + w, y + h], D = [x - w, y + h]; [[A, B, .78], [B, C, .55], [C, D, .4], [D, A, .66]].forEach(([p, q, s]) => quad([...p, 0], [...q, 0], [...q, 1], [...p, 1], s)); quad([...A, 1], [...B, 1], [...C, 1], [...D, 1], 1); }
  nV = S.length / 6; bS = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, bS); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(S), gl.STATIC_DRAW); bD = gl.createBuffer(); fill();
}
function fill() { if (!gl) return; const D = new Float32Array(nV * 3); cells.forEach((c, i) => { for (let j = 0; j < 30; j++) D.set([from[i], to[i], young[i]], (i * 30 + j) * 3); }); gl.bindBuffer(gl.ARRAY_BUFFER, bD); gl.bufferData(gl.ARRAY_BUFFER, D, gl.DYNAMIC_DRAW); }
const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2, prog01 = () => ease(Math.min(1, (performance.now() - t0) / 1100));
function morph() { const k = prog01(); from = cells.map((c, i) => from[i] == null ? 0 : from[i] + (to[i] - from[i]) * k); to = cells.map(c => val(age, c)); young = cells.map(c => val(0, c)); t0 = performance.now(); fill(); }
function draw() {
  const cc = map.customCoords; cc.setCenter(GRID.origin); MVP = cc.getMVPMatrix(); if (fade < .01) return;
  gl.useProgram(prog); const loc = ['p', 'uv', 'v'].map(n => gl.getAttribLocation(prog, n)); gl.bindBuffer(gl.ARRAY_BUFFER, bS); gl.enableVertexAttribArray(loc[0]); gl.vertexAttribPointer(loc[0], 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(loc[1]); gl.vertexAttribPointer(loc[1], 3, gl.FLOAT, false, 24, 12); gl.bindBuffer(gl.ARRAY_BUFFER, bD); gl.enableVertexAttribArray(loc[2]); gl.vertexAttribPointer(loc[2], 3, gl.FLOAT, false, 0, 0);
  gl.uniformMatrix4fv(U.M, false, MVP); gl.uniform1f(U.k, prog01()); gl.uniform1f(U.H, TALL); gl.uniform1f(U.fade, fade); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.CULL_FACE); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  gl.uniform1f(U.ghost, 0); gl.drawArrays(gl.TRIANGLES, 0, nV); if (age) { gl.depthMask(false); gl.uniform1f(U.ghost, 1); gl.drawArrays(gl.TRIANGLES, 0, nV); gl.depthMask(true); } loc.forEach(l => gl.disableVertexAttribArray(l));
}
const project = (c, z) => { if (!MVP) return [0, 0, -1]; const [x, y] = xy[c.i], m = MVP, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2 * $('#map').clientWidth, (1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2 * $('#map').clientHeight, w]; };
const top_ = c => Math.pow(val(age, c), 2.3) * TALL;
function pick(x, y) { let b = null, m = 16; for (const c of lived) { const [a, e, w] = project(c, top_(c)); if (w > 0) { const d = Math.hypot(a - x, e - y); if (d < m) { m = d; b = c; } } } return b; }
let tags = [];
function setTags() {
  $('#labels').innerHTML = ''; tags = []; if (mode === 'addr') return; const add = (h, c, cls) => { const el = document.createElement('span'); el.className = cls; el.innerHTML = h; $('#labels').append(el); tags.push([el, c]); };
  if (mode === 'city') GRID.districts.forEach((n, d) => { const g = lived.filter(c => c.d === d), w = g.reduce((s, c) => s + c.shop, 0), X = g.reduce((s, c) => s + c.x * c.shop, 0) / w, Y = g.reduce((s, c) => s + c.y * c.shop, 0) / w; add(n, g.reduce((a, c) => Math.hypot(c.x - X, c.y - Y) < Math.hypot(a.x - X, a.y - Y) ? c : a), ''); });
  else { spots(siteK).forEach((s, i) => add(i + 1, s.c, 'pin')); if (mine) add('你', mine, 'pin'); }
}
function loop() { requestAnimationFrame(loop); if (map) stepWalk(); if (!map || !gl) return; fade += (fadeTo - fade) * .09; if (performance.now() - t0 < 1300 || Math.abs(fade - fadeTo) > .005) map.render(); for (const [el, c] of tags) { const [x, y, w] = project(c, top_(c) + 500); el.style.transform = `translate(${x}px,${y}px) translate(-50%,-50%)`; el.style.display = w > 0 && (innerWidth < 900 || x > 480) ? '' : 'none'; } }

/* ---------- 地图 ---------- */
const VIEW = { center: [112.488, 37.822], zoom: 11.62, pitch: 61, rotation: 28 };
const ready = (async () => {
  const cfg = window.AMAP_CONFIG || {}; if (!cfg.key) throw Error('请先在 config.js 填入高德 Key'); window._AMapSecurityConfig = { securityJsCode: cfg.securityJsCode };
  await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://webapi.amap.com/loader.js'; s.onload = ok; s.onerror = () => no(Error('连不上高德地图')); document.head.append(s); });
  AM = await AMapLoader.load({ key: cfg.key, version: '2.0', plugins: ['AMap.Geocoder', 'AMap.PlaceSearch', 'AMap.Walking'] });
  map = new AM.Map('map', { viewMode: '3D', ...VIEW, mapStyle: 'amap://styles/whitesmoke', skyColor: '#fbeccb', showLabel: true, pitchEnable: true });
  await new Promise(r => map.on('complete', r)); map.add(new AM.GLCustomLayer({ zIndex: 130, init: initGL, render: draw }));
  map.on('click', e => { if (mode === 'addr') return go([e.lnglat.lng, e.lnglat.lat]); const c = pick(e.pixel.x, e.pixel.y); if (!c) return; if (mode === 'site') { mine = c; panel(); setTags(); } else go(c.pos); });
  map.on('moveend', () => { if (mode === 'addr' && addr && addr.r.length) paint(); });
  map.on('mousemove', e => { const c = mode !== 'addr' && pick(e.pixel.x, e.pixel.y), t = $('#tip'); t.hidden = !c; if (c) { const l = LAM[age][c.i], no = NEED.filter((_, k) => !can(l[k])).map(n => n.k); t.innerHTML = `${GRID.districts[c.d]}　走得到 ${count(l)} 件<br>${no.length ? '缺：' + no.join('、') : '八件都走得到'}`; t.style.left = e.pixel.x + 'px'; t.style.top = e.pixel.y + 'px'; } });
})();

/* ---------- 选位置：每次选让最多街坊走得到的地方 ---------- */
const memo = {}, gainAt = (c, k, L) => WT[3].reduce((s, [a, b, w]) => { const o = get(c.x + a, c.y + b); return s + (o && o.shop >= 3 && !can(L[o.i]) && can(L[o.i] + w) ? 1 : 0); }, 0);
function spots(k) { return memo[k] ||= (() => { const L = LAM[3].map(l => l[k]), o = []; for (let i = 0; i < ADD; i++) { let b = null, g = 0, s = -1; for (const c of lived) { const n = gainAt(c, k, L), q = n * 1000 + c.shop; if (n && q > s) { s = q; g = n; b = c; } } if (!b) break; for (const [a, e, w] of WT[3]) { const q = get(b.x + a, b.y + e); if (q) L[q.i] += w; } o.push({ c: b, g }); } return o; })(); }

/* ---------- 查地址 ---------- */
let addr = null, run = 0, things = [], rays = [], area = null, areaY = null; const speed = () => AGE[age][1];
const once = f => new Promise(r => { const t = setTimeout(() => r(['timeout']), 9000); f((s, d) => { clearTimeout(t); r([s, d]); }); }), ask = async f => { let o; for (let i = 0; i < 4; i++) { o = await once(f); if (o[0] === 'complete' || o[0] === 'no_data') break; await wait(400 + 500 * i); } return o; };
const meters = (a, b) => Math.hypot((a[0] - b[0]) * 111320 * Math.cos(a[1] * Math.PI / 180), (a[1] - b[1]) * 110950);
function cut(path, lim) { let s = 0; const o = [path[0]]; for (let i = 1; i < path.length; i++) { const d = meters(path[i - 1], path[i]); if (s + d >= lim) { const f = d ? (lim - s) / d : 0; o.push([path[i - 1][0] + (path[i][0] - path[i - 1][0]) * f, path[i - 1][1] + (path[i][1] - path[i - 1][1]) * f]); return o; } s += d; o.push(path[i]); } return o; }
const put = o => { map.add(o); things.push(o); return o; }, line = (path, c, w, op, z, st) => put(new AM.Polyline({ path, strokeColor: c, strokeWeight: w, strokeOpacity: op, zIndex: z, lineJoin: 'round', lineCap: 'round', strokeStyle: st || 'solid', strokeDasharray: [4, 8] }));
const mark = (p, html, anchor, z = 160) => put(new AM.Marker({ position: p, anchor, content: html, zIndex: z }));
const walk = async (a, b) => { const [s, d] = await ask(cb => new AM.Walking().search(a, b, cb)), r = s === 'complete' && d.routes && d.routes[0]; return r ? { m: r.distance, path: [a, ...r.steps.flatMap(q => q.path.map(l => [l.lng, l.lat]))] } : null; };
const km2 = v => { const p = rays.map(r => cut(r.path, v * 900).at(-1)); return p.length > 2 ? AM.GeometryUtil.ringArea(p) / 1e6 : 0; };
const aim = (p, ms) => innerWidth < 900 ? map.setZoomAndCenter(14.1, p, false, ms) : map.setZoomAndCenter(15.6, [p[0] - .0045, p[1] - .001], false, ms); // 让家落在没被面板挡住的位置
async function go(pos, name) {
  await ready; const id = ++run; map.remove(things); things = []; rays = []; area = areaY = null; addr = { pos, name: name || '', r: [], done: false }; setMode('addr'); if (!name) $('#q').value = ''; aim(pos, 1600); map.setPitch(52, false, 1600);
  mark(pos, HOUSE, 'bottom-center', 190); gran = null; panel();
  const [s, d] = await ask(cb => new AM.Geocoder({ radius: 500 }).getAddress(pos, cb)); if (id !== run) return; if (s === 'complete' && d.regeocode) { addr.city = d.regeocode.addressComponent.adcode; const a = d.regeocode.addressComponent; addr.name ||= safe([a.district, a.township, a.street, a.streetNumber].filter(x => typeof x === 'string').join('')) || safe(d.regeocode.formattedAddress); if (!name && $('#q')) $('#q').value = (typeof a.city === 'string' ? a.city : '') + addr.name; addr.q = $('#q') ? $('#q').value : ''; } panel();
  const job = [];
  const look = async k => {
    const [s, d] = await ask(cb => new AM.PlaceSearch({ type: NEED[k].type, pageSize: 1, city: addr.city || '太原' }).searchNearBy('', pos, 3000, cb)); if (id !== run) return; const p = s === 'complete' && d.poiList && d.poiList.pois[0]; let r = { k, none: s === 'no_data' || (s === 'complete' && !p) };
    if (p) { const q = [p.location.lng, p.location.lat], w = await walk(pos, q); if (id !== run) return; r = { k, name: safe(p.name), to: q, m: w && w.m }; if (w) { r.path = w.path; r.line = line(w.path, NEED[k].c, 5, .95, 90); } r.dot = mark(q, '<i></i>', 'center'); } addr.r = addr.r.filter(o => o.k !== k); addr.r.push(r); paint(); };
  for (let k = 0; k < 8; k++) job.push(() => look(k));
  for (let j = 0; j < DIRS; j++) job.push(async () => { const a = j / DIRS * 6.28318, q = [pos[0] + Math.cos(a) * 1200 / (111320 * Math.cos(pos[1] * Math.PI / 180)), pos[1] + Math.sin(a) * 1200 / 110950], w = await walk(pos, q); if (id !== run || !w) return; const f = w.path.reduce((s, p, i) => i ? s + meters(w.path[i - 1], p) : 0, 0) / w.m || 1; rays.push({ a, path: w.path, f, dim: line(cut(w.path, 1170), '#8a4a35', 3, .4, 60), lit: line([pos, pos], '#df3b26', 7, .9, 70) }); rays.sort((x, y) => x.a - y.a); paint(); });
  const q = job; await Promise.all([0, 1, 2].map(async () => { while (q.length && id === run) await q.shift()(); })); for (let n = 0; n < 2; n++) for (const r of addr.r.filter(r => !r.none && !r.m)) { if (id !== run) return; if (r.dot) map.remove(r.dot); await wait(700); await look(r.k); } // 查询失败的再查，不能当成走不到
  if (id === run) { addr.done = true; paint(); startWalk(); }
}
function paint() {
  const v = speed(), lim = v * 900; for (const r of rays) r.lit.setPath(cut(r.path, lim));
  if (rays.length > 4) { const ring = u => rays.map(r => cut(r.path, u * 900).at(-1)); if (!area) { areaY = put(new AM.Polygon({ path: ring(1.3), fillColor: '#ffc23d', fillOpacity: .16, strokeColor: '#7a2f28', strokeOpacity: .85, strokeWeight: 2, strokeStyle: 'dashed', zIndex: 40 })); area = put(new AM.Polygon({ path: ring(v), fillColor: '#ff7a3d', fillOpacity: .34, strokeColor: '#df3b26', strokeOpacity: 1, strokeWeight: 3, zIndex: 45 })); } areaY.setPath(ring(1.3)); area.setPath(ring(v)); }
  const used = [], px = q => { const p = map.lngLatToContainer(q); return [p.x, p.y]; }, hx = px(addr.pos)[0]; // 标签避让：西边的放左侧，重叠的往下挪
  for (const r of addr.r.filter(r => r.dot).sort((a, b) => px(a.to)[1] - px(b.to)[1])) { const [x, y] = px(r.to), L = x < hx; let dy = 0; while (used.some(u => u[0] === L && Math.abs(u[1] - y - dy) < 21 && Math.abs(u[2] - x) < 130)) dy += 4; used.push([L, y + dy, x]); r.lab = [L, dy]; }
  for (const r of addr.r) if (r.dot) { const far = r.m > lim; r.dot.setContent(`<div class="poi ${far ? 'far' : ''}" style="--c:${NEED[r.k].c}"><i class="dot" style="font-style:normal">${NEED[r.k].ch}</i><span style="${r.lab[0] ? 'right' : 'left'}:37px;top:${r.lab[1] + 7}px">${NEED[r.k].k}${r.m ? ' ' + Math.ceil(r.m / v / 60) + ' 分钟' : ''}</span></div>`); r.line && r.line.setOptions({ strokeOpacity: far ? .28 : .95 }); } panel();
}
async function find(q) { await ready; if (mode !== 'addr') setMode('addr'); $('#say').innerHTML = '<p class="sum">正在找…</p>'; let [s, d] = await ask(cb => new AM.PlaceSearch({ pageSize: 1 }).search(q, cb)), p = s === 'complete' && d.poiList && d.poiList.pois[0]; if (!p) { [s, d] = await ask(cb => new AM.Geocoder().getLocation(q, cb)); p = s === 'complete' && d.geocodes && d.geocodes[0]; } if (!p) { $('#say').innerHTML = '<p class="sum">没找到，请写上城市名再试。</p>'; return; } return go([p.location.lng, p.location.lat], safe(p.name || p.formattedAddress || q)); }
/* 奶奶沿真实路线走：15 分钟用完就停下 */
const GRAN = `<svg viewBox="0 0 64 80"><ellipse cx="31" cy="77" rx="20" ry="3" fill="#4b1622" opacity=".2"/><g class="l1"><path d="M27 60v14h8" stroke="#4b1622" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g><g class="l2"><path d="M36 60v14h8" stroke="#6b2a2e" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g><g class="bd"><path d="M52 48v27" stroke="#8a5524" stroke-width="3.500" stroke-linecap="round"/><path d="M52 49c0-6 8-6 8 0" stroke="#8a5524" stroke-width="3.500" fill="none" stroke-linecap="round"/><path d="M20 63c-2-16 1-30 14-31 11 0 15 14 14 31z" fill="#df3b26"/><g fill="#ffc23d"><circle cx="28" cy="44" r="2"/><circle cx="38" cy="50" r="2"/><circle cx="29" cy="56" r="2"/></g><path d="M34 40c4 7 10 9 17 9" stroke="#b92c1b" stroke-width="7" fill="none" stroke-linecap="round"/><circle cx="51" cy="49" r="3.500" fill="#f5c49b"/><circle cx="15" cy="16" r="7" fill="#d9d2cb"/><circle cx="33" cy="20" r="14" fill="#f5c49b"/><path d="M19 22C17 6 30 2 38 5c6 2 9 7 9 11-8 1-14-1-17-5-1 6-5 10-11 11z" fill="#e8e2db"/><circle cx="39" cy="21" r="4.500" fill="none" stroke="#4b1622" stroke-width="1.500"/><path d="M34.500 21H25" stroke="#4b1622" stroke-width="1.500"/><circle cx="40" cy="21" r="1.300" fill="#4b1622"/><path d="M37 28c2 2 5 2 7 0" stroke="#4b1622" stroke-width="1.600" fill="none" stroke-linecap="round"/><circle cx="33" cy="27" r="2.600" fill="#ee8f73" opacity=".7"/></g></svg>`;
const HOUSE = '<svg width="46" height="44" viewBox="0 0 46 44" style="display:block"><path d="M7 20v21h32V20" fill="#fff8e8" stroke="#4b1622" stroke-width="3"/><path d="M2 22L23 4l21 18" fill="#df3b26" stroke="#4b1622" stroke-width="3" stroke-linejoin="round"/><path d="M19 41V29h8v12" fill="#ffc23d" stroke="#4b1622" stroke-width="2.500"/></svg>';
let gran = null;
function startWalk(k) {
  const L = addr.r.filter(r => r.path); if (!L.length) return; const far = r => r.m > speed() * 900; L.sort((a, b) => far(b) - far(a) || (far(a) ? a.m - b.m : b.m - a.m)); if (k != null) L.sort((a, b) => (b.k === k) - (a.k === k));
  const m = gran ? gran.m : mark(addr.pos, `<div class="gran">${GRAN}<p></p></div>`, 'bottom-center', 300); gran = { m, L, i: 0, t: performance.now() }; highlight();
}
function highlight() { $$('.list button').forEach(b => b.classList.toggle('on', !!gran && +b.dataset.k === gran.L[gran.i].k)); }
function stepWalk() {
  if (!gran || mode !== 'addr') return; const r = gran.L[gran.i], v = speed(), el = (performance.now() - gran.t) / 1000, need = r.m / v / 60, stop = Math.min(MIN, need), min = Math.min(stop, el * 2.6), out = need > MIN, done = min >= stop;
  if (done && el > stop / 2.6 + 2.4) { gran.i = (gran.i + 1) % gran.L.length; gran.t = performance.now(); return highlight(); }
  const len = r.len ||= r.path.reduce((s, p, i) => i ? s + meters(r.path[i - 1], p) : 0, 0), done_ = cut(r.path, min / need * len), p = done_.at(-1), q = done_.at(-2) || p; gran.m.setPosition(p);
  const e = gran.m.dom && gran.m.dom.querySelector('.gran') || $('.gran'); if (!e) return; if (Math.abs(p[0] - q[0]) > 1e-7) e.classList.toggle('left', p[0] < q[0]); e.classList.toggle('go', !done); const b = e.querySelector('p'), t = done ? out ? `15 分钟到了，离${NEED[r.k].full}还差 ${Math.round((need - MIN) * v * 60)} 米` : `${NEED[r.k].full}到了，走了 ${Math.ceil(need)} 分钟` : `去${NEED[r.k].full}，走了 ${Math.floor(min)} 分钟`; if (b.textContent !== t) b.textContent = t; b.classList.toggle('stop', done && out);
}
function report() {
  const mins = (r, v) => r.none ? '3 公里内没有' : r.m ? Math.ceil(r.m / v / 60) + ' 分钟' : '没查到', R = [...addr.r].sort((a, b) => a.k - b.k), T = [0, 1, 2, 3, 4];
  $('#report').innerHTML = `<h1>步行 15 分钟报告</h1><p>${addr.name}</p><table><tr><th>要办的事</th><th>最近的地方</th>${T.map(i => `<th>${AGE[i][0]}</th>`).join('')}</tr>${R.map(r => `<tr><td>${NEED[r.k].k}</td><td>${r.name || ''}</td>${T.map(i => `<td class="${r.none || r.m > AGE[i][1] * 900 ? 'no' : ''}">${mins(r, AGE[i][1])}</td>`).join('')}</tr>`).join('')}<tr><td>活动范围</td><td></td>${T.map(i => `<td>${km2(AGE[i][1]).toFixed(2)} 平方公里</td>`).join('')}</tr></table><p>红字表示 15 分钟内走不到。路线来自高德步行规划，未计红灯、坡度和休息。${new Date().toLocaleDateString('zh-CN')}</p>`; print();
}

/* ---------- 界面 ---------- */
const say = () => age === 0 ? '奶奶<b>年轻时</b>' : age === 4 ? '奶奶<b>生病后</b>' : `奶奶 <b>${AGE[age][0]}</b>`, ages = () => `<div class="ages">${AGE.map((a, i) => `<button data-a="${i}" aria-pressed="${i === age}">${a[0]}</button>`).join('')}</div>`, bindAges = () => $$('.ages button').forEach(b => b.onclick = () => setAge(+b.dataset.a));
function panel() {
  const P = $('#panel'), S = stat[age], Y = stat[0];
  if (mode === 'city') {
    P.innerHTML = `<p class="ask">太原的${say()}，走 15 分钟，平均办得到 <b>${S.avg.toFixed(1)}</b> 件事</p>${ages()}<div class="need">${NEED.map((n, k) => { const a = S.need[k] / lived.length * 100, b = Y.need[k] / lived.length * 100; return `<button data-k="${k}" aria-pressed="${only === k}"><i class="dot" style="font-style:normal;--c:${n.c}">${n.ch}</i>${n.k}<span class="bar"><i style="width:${b}%"></i><i style="width:${a}%"></i></span><em>${age ? `<span>${Math.round(b)}→</span>` : ''}${Math.round(a)}%</em></button>`; }).join('')}</div><p class="note">百分比是走得到的街坊占多少，浅色是年轻时。共 8 件事，${lived.length.toLocaleString()} 个有便利店的 500 米街坊。设施数据：高德千舆，2026-12-27。全城为估算，点柱子可查真实路线。</p>`;
    $$('.need button').forEach(b => b.onclick = () => { only = only === +b.dataset.k ? -1 : +b.dataset.k; morph(); panel(); key(); }); bindAges();
  } else if (mode === 'addr') {
    const v = speed(), R = addr ? [...addr.r].sort((a, b) => a.k - b.k) : [], yes = R.filter(r => r.m && r.m <= v * 900), miss = R.filter(r => !r.m && !r.none), no = R.filter(r => !yes.includes(r) && !miss.includes(r));
    if (!$('#find')) { P.innerHTML = `<p class="ask"><span id="who"></span>，住在</p><form id="find"><input id="q" placeholder="输入地址，全国都行" aria-label="地址" autocomplete="off"><button>看看</button></form><p class="ask">走 15 分钟能到哪儿？</p><div id="ageBox"></div><div id="say"></div>`; $('#find').onsubmit = e => { e.preventDefault(); const q = $('#q').value.trim(); if (q) find(q); }; if (addr) $('#q').value = addr.q || addr.name; }
    $('#who').innerHTML = say(); $('#ageBox').innerHTML = ages(); bindAges(); if (!addr) return;
    $('#say').innerHTML = `<p class="sum">${addr.done ? `走得到 <b>${yes.length}</b> 样${no.length ? `，走不到${no.map(r => NEED[r.k].full).join('、')}` : miss.length ? '' : '，八样都走得到'}${miss.length ? `，${miss.map(r => NEED[r.k].full).join('、')}没查到` : ''}` : `正在查真实步行路线 ${R.length + rays.length} / ${8 + DIRS}`}</p>${R.length ? `<ul class="list">${R.map(r => { const far = no.includes(r), n = NEED[r.k]; return `<li><button data-k="${r.k}" class="${far ? 'far' : ''}"><i class="dot" style="font-style:normal;--c:${n.c}">${n.ch}</i>${n.k}<span title="${r.name || ''}">${r.name || (r.none ? '3 公里内没有' : '没查到')}</span><em>${r.m ? Math.ceil(r.m / v / 60) + ' 分钟' : ''}</em></button></li>`; }).join('')}</ul>` : ''}${addr.done ? `<div class="foot"><span>活动范围 ${km2(v).toFixed(2)} 平方公里${age ? `，年轻时 ${km2(1.3).toFixed(2)}` : ''}</span><button id="save">导出报告</button></div>` : ''}`;
    $$('.list button').forEach(b => b.onclick = () => addr.done && startWalk(+b.dataset.k)); if (addr.done) $('#save').onclick = report; highlight();
  } else {
    const L = spots(siteK), sum = L.reduce((s, x) => s + x.g, 0), base = lived.filter(c => c.shop >= 3 && can(LAM[3][c.i][siteK])).length, all = lived.filter(c => c.shop >= 3).length;
    P.innerHTML = `<p class="ask">想让更多奶奶走得到<b>${NEED[siteK].full}</b>，该建在哪儿？</p><div class="chips">${NEED.map((n, k) => `<button data-k="${k}" aria-pressed="${k === siteK}">${n.full}</button>`).join('')}</div><p class="sum">建这 ${L.length} 处，多帮到 <b>${sum}</b> 个街坊</p><p class="try">${mine ? `你选的位置（${GRID.districts[mine.d]}）能帮到 <b>${gainAt(mine, siteK, LAM[3].map(l => l[siteK]))}</b> 个街坊` : '也可以点地图上的柱子，自己选位置'}</p><div class="spots">${L.map((s, i) => `<button data-i="${i}"><b>${i + 1}</b><span id="nm${i}">${s.name || GRID.districts[s.c.d]}</span><em style="font-style:normal">+${s.g} 个</em></button>`).join('')}</div><p class="note">按 80 多岁的步速，走得到的街坊从 ${base} 个增到 ${base + sum} 个，共 ${all} 个。只计有 3 家以上便利店的街坊。没有老年人口数据，动工前请先实地核实。</p>`;
    $$('.chips button').forEach(b => b.onclick = () => { siteK = only = +b.dataset.k; mine = null; morph(); panel(); setTags(); key(); }); $$('.spots button').forEach(b => b.onclick = () => go(L[+b.dataset.i].c.pos)); names(L, siteK);
  }
}
async function names(L, k) { await ready; for (let i = 0; i < L.length; i++) { const s = L[i]; if (!s.name) { const [st, d] = await ask(cb => new AM.Geocoder({ radius: 500 }).getAddress(s.c.pos, cb)); if (st === 'complete' && d.regeocode) { const a = d.regeocode.addressComponent; s.name = safe(a.district + ' ' + (a.township || '')); } } if (mode !== 'site' || siteK !== k) return; if (s.name && $('#nm' + i)) $('#nm' + i).textContent = s.name; } }
function key() { $('#key').innerHTML = mode === 'addr' ? `${age ? `${AGE[age][0]}走得到<i style="background:#f28c5c;border:2px solid #df3b26"></i><br>` : ''}年轻时走得到<i style="border:2px dashed #7a2f28"></i>` : `柱子越高，${only >= 0 ? NEED[only].full + '越容易走到' : '走得到的事越多'}<i style="width:90px;background:linear-gradient(90deg,#ffe69e,#ffc242,#f57a29,#db3624,#8f1224)"></i>${age ? '<br>变老后走不到的<i style="background:rgba(128,51,30,.12);border:1.5px solid rgba(128,51,30,.5)"></i>' : ''}`; }
function setAge(i) { age = i; morph(); if (mode === 'addr' && addr) { paint(); if (addr.done) startWalk(); } else panel(); key(); }
function setMode(m) {
  const was = mode; mode = m; $('#tip').hidden = true; $$('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.m === m)); fadeTo = m === 'addr' ? 0 : 1; if (m !== 'addr') $('#panel').innerHTML = '';
  if (m === 'site') { age = 3; only = siteK; } else if (m === 'city' && was === 'site') only = -1; if (m !== 'addr') morph();
  if (map) map.setFeatures(m === 'addr' ? ['bg', 'road', 'building'] : ['bg', 'road', 'point']);
  if (map && m !== 'addr') { if (addr && !addr.done) { run++; addr = null; map.remove(things); things = []; } things.forEach(t => t.hide()); innerWidth < 900 ? map.setZoomAndCenter(9.9, [112.54, 37.80], false, 1500) : map.setZoomAndCenter(VIEW.zoom, VIEW.center, false, 1500); map.setPitch(VIEW.pitch, false, 1500); map.setRotation(VIEW.rotation, false, 1500); } else if (map && addr && was !== 'addr') { things.forEach(t => t.show()); aim(addr.pos, 1500); }
  panel(); setTags(); key(); $('#panel').scrollTop = 0;
}
$('#face').innerHTML = GRAN; $$('#tabs button').forEach(b => b.onclick = () => setMode(b.dataset.m));
from = cells.map(() => 0); to = cells.map(() => 0); fade = 0; morph(); setMode('addr'); $('#q').value = '太原桃园南路';
ready.then(() => { map.setZoomAndCenter(15.6, [112.545, 37.862], true); if (!addr && mode === 'addr') find('太原桃园南路'); }).catch(e => { $('#say').innerHTML = `<p class="sum">${e.message}</p>`; }); loop();
