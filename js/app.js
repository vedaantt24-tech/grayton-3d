// Grayton — render-driven luxury viewer.
// Photoreal Blender Cycles stills + 3-second clips played forward/backward between views,
// an invisible 3D layer for floor picking, and 360° panoramas for walking the home and grounds.
import { WINGS, UNIT_TYPES, AMENITIES, ROOM_VIEWS, AVAIL, TOURS, unitsOnFloor, floorKind, formatPrice } from './data.js';
import { PickLayer } from './picklayer.js';
import { PanoViewer } from './pano.js';
import { OrbitView } from './orbit.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const R = 'renders/';

let SHOTS = {};
const state = { view: 'hero', time: 'golden', sel: null, hover: null, busy: false, unit: null, tour: 'home', pano: null };

// ------------------------------------------------------------------ stage (16:9, covers the viewport)
const stage = $('#stage');
function layoutStage() {
  const vw = innerWidth, vh = innerHeight, ar = 16 / 9;
  let w = vw, h = vw / ar;
  if (h < vh) { h = vh; w = vh * ar; }
  Object.assign(stage.style, { width: `${w}px`, height: `${h}px`, left: `${(vw - w) / 2}px`, top: `${(vh - h) / 2}px` });
  const info = currentCam();
  if (pick && info && info.type === 'persp') pick.setCamera(info, w, h);
  if (orbitOn) orbit.draw();
  placePins();
}
addEventListener('resize', layoutStage);

// ------------------------------------------------------------------ still images with crossfade
const imgs = [$('#imgA'), $('#imgB')];
let front = 0;
const cache = new Map();
function preload(src) {
  if (!cache.has(src)) cache.set(src, new Promise((res) => { const i = new Image(); i.onload = () => res(src); i.onerror = () => res(null); i.src = src; }));
  return cache.get(src);
}
function variant(shot, time = state.time) {
  const av = AVAIL[shot] || ['golden'];
  const pref = { day: ['day', 'golden', 'night'], golden: ['golden', 'day', 'night'], night: ['night', 'golden', 'day'] }[time];
  const t = pref.find((x) => av.includes(x));
  return `${R}${shot}_${t}.jpg`;
}
async function showStill(shot, { fade = 900 } = {}) {
  const src = variant(shot);
  await preload(src);
  const next = imgs[1 - front];
  next.style.transition = 'none'; next.style.opacity = 0;
  next.src = src;
  next.classList.remove('kb'); void next.offsetWidth; next.classList.add('kb');
  next.style.zIndex = 2; imgs[front].style.zIndex = 1;
  requestAnimationFrame(() => { next.style.transition = `opacity ${fade}ms ease`; next.style.opacity = 1; });
  front = 1 - front;
  setTimeout(() => { imgs[1 - front].style.opacity = 0; }, fade + 50);
}

// ------------------------------------------------------------------ clips (forward / reverse)
const video = $('#clip');
const CLIP_EDGES = { 'hero>aerial': ['approach', 1], 'aerial>hero': ['approach', -1], 'aerial>cutaway': ['dive', 1], 'cutaway>aerial': ['dive', -1], 'cutaway_roof>cutaway': ['roof', 1], 'cutaway>cutaway_roof': ['roof', -1] };
async function playClip(name, dir) {
  const src = `${R}clip_${name}_golden${dir < 0 ? '_rev' : ''}.mp4`;
  return new Promise((res) => {
    let done = false;
    const finish = (ok) => { if (done) return; done = true; res(ok); };
    video.src = src;
    video.currentTime = 0;
    video.oncanplay = () => { video.oncanplay = null; video.classList.add('on'); video.play().catch(() => finish(false)); };
    video.onended = () => finish(true);
    video.onerror = () => finish(false);
    setTimeout(() => finish(false), 9000);
  });
}
async function travel(to) {
  const from = state.view;
  const edge = CLIP_EDGES[`${from}>${to}`];
  if (edge && state.time === 'golden') {
    hideOverlays();
    const ok = await playClip(edge[0], edge[1]);
    if (ok) {
      // clip's last frame == destination still: swap underneath, then drop the video
      const src = variant(to); await preload(src);
      imgs.forEach((i) => { i.style.transition = 'none'; i.style.opacity = 0; });
      imgs[front].src = src; imgs[front].style.opacity = 1; imgs[front].classList.remove('kb');
      setTimeout(() => video.classList.remove('on'), 60);
      return;
    }
    video.classList.remove('on');
  }
  await showStill(to);
}

// ------------------------------------------------------------------ drag-to-spin (orbit frames)
const orbit = new OrbitView($('#orbitCanvas'));
let orbitOn = null; // 'campus' | 'cutaway' | null
const orbitMeta = (kind) => SHOTS[`orbit_${kind}`];
function orbitTime(kind) {
  const av = ((SHOTS._orbit_times || {})[kind]) || [];
  const pref = { day: ['day', 'golden', 'night'], golden: ['golden', 'day', 'night'], night: ['night', 'golden', 'day'] }[state.time];
  return pref.find((t) => av.includes(t));
}
function currentCam() {
  if (orbitOn) { const m = orbitMeta(orbitOn); return m && m.cams[orbit.index()]; }
  return SHOTS[state.view];
}
async function enterOrbit(kind, keepFrame = false) {
  const m = orbitMeta(kind), t = orbitTime(kind);
  if (!m || !t) { orbitOn = null; $('#orbitCanvas').classList.remove('on'); $('#dragHint').classList.remove('on'); return false; }
  orbitOn = kind;
  orbit.onFrame = () => {
    const cam = currentCam();
    if (cam && pick && !(drag && drag.moved > 4)) {
      const r = stage.getBoundingClientRect();
      pick.highlight(state.sel, state.hover, false);
      pick.setCamera(cam, r.width, r.height);
    }
    placePins();
  };
  await orbit.show(kind, t, m.frames, keepFrame ? orbit.index() : 0);
  $('#orbitCanvas').classList.add('on');
  $('#dragHint').classList.add('on');
  return true;
}
async function leaveOrbit() {
  if (!orbitOn) return;
  orbit.stop();
  if (orbit.index() !== 0) await orbit.spinTo(0, 700);
  orbitOn = null;
  $('#orbitCanvas').classList.remove('on');
  $('#dragHint').classList.remove('on');
  orbit.onFrame = null;
}
let drag = null;
stage.addEventListener('pointerdown', (e) => {
  if (!orbitOn || state.busy || e.target.closest('.pin')) return;
  orbit.stop();
  drag = { x: e.clientX, f: orbit.f, moved: 0, lastX: e.clientX, lastT: performance.now(), v: 0 };
  stage.setPointerCapture(e.pointerId);
  stage.classList.add('dragging');
});
stage.addEventListener('pointermove', (e) => {
  if (!drag) return;
  const pxPerFrame = stage.getBoundingClientRect().width / orbit.n * 1.15;
  const dx = e.clientX - drag.x;
  drag.moved = Math.max(drag.moved, Math.abs(dx));
  const now = performance.now();
  if (now - drag.lastT > 16) { // velocity over >=16 ms windows, clamped, for gentle inertia
    drag.v = Math.max(-0.03, Math.min(0.03, -((e.clientX - drag.lastX) / pxPerFrame) / (now - drag.lastT)));
    drag.lastX = e.clientX; drag.lastT = now;
  }
  orbit.setFrame(drag.f - dx / pxPerFrame);
  if (drag.moved > 4) { tip.classList.remove('on'); }
});
const endDrag = () => {
  if (!drag) return;
  stage.classList.remove('dragging');
  const moved = drag.moved > 4;
  if (moved && Math.abs(drag.v) > 0.004) orbit.coast(drag.v);
  else if (moved) orbit.setFrame(Math.round(orbit.f), true);
  setTimeout(() => {
    drag = null;
    if (moved && pick && orbitOn) {
      const cam = currentCam();
      const r = stage.getBoundingClientRect();
      if (cam) { pick.highlight(state.sel, state.hover, false); pick.setCamera(cam, r.width, r.height); }
    }
  }, 0);
};
stage.addEventListener('pointerup', endDrag);
stage.addEventListener('pointercancel', endDrag);

// ------------------------------------------------------------------ pick layer (floor selection)
let pick = null;
const tip = $('#tip');
const sameFloor = (a, b) => a === b || (!!a && !!b && a.wing === b.wing && a.floor === b.floor);
let _pickRaf = 0, _lastPE = null;
stage.addEventListener('pointermove', (e) => {
  if (!pick || !pick.enabled || state.busy || (drag && drag.moved > 4)) return;
  _lastPE = e;
  if (_pickRaf) return;
  _pickRaf = requestAnimationFrame(() => {
    _pickRaf = 0;
    const ev = _lastPE;
    if (!ev || !pick || !pick.enabled || state.busy || (drag && drag.moved > 4)) return;
    const r = stage.getBoundingClientRect();
    const h = pick.pick(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    if (!sameFloor(h, state.hover)) { state.hover = h; pick.highlight(state.sel, h); }
    if (h) {
      const w = WINGS[h.wing], kind = floorKind(h.wing, h.floor), units = unitsOnFloor(h.wing, h.floor);
      const av = units.filter((u) => u.status === 'Available').length;
      const label = { lobby: 'Grand lobby', halo: 'The Halo · sky club', garden: 'Sky garden', penthouse: 'Duplex penthouse' }[kind] || `${av} of ${units.length} residences available`;
      tip.innerHTML = `<small>Choose your floor</small><b>${h.floor === 0 ? 'G' : h.floor}${w.id} <em>${w.name}</em></b><span>${label}</span>`;
      tip.style.transform = `translate3d(${ev.clientX + 22}px, ${ev.clientY - 20}px, 0)`;
      tip.classList.add('on'); stage.style.cursor = 'pointer';
    } else { tip.classList.remove('on'); stage.style.cursor = ''; }
  });
});
stage.addEventListener('pointerleave', () => { tip.classList.remove('on'); if (pick) { state.hover = null; pick.highlight(state.sel, null); } });
stage.addEventListener('click', () => { if (drag && drag.moved > 4) return; if (pick && pick.enabled && state.hover) selectFloor(state.hover.wing, state.hover.floor); });

// ------------------------------------------------------------------ pins
const pinsEl = $('#pins');
let pins = [];
function setPins(list) { pins = list; pinsEl.innerHTML = ''; for (const p of list) { const b = document.createElement('button'); b.className = 'pin'; b.innerHTML = `<i>${p.n}</i><span>${p.label}</span>`; b.onclick = (e) => { e.stopPropagation(); p.onClick(); }; pinsEl.appendChild(b); p.el = b; } placePins(); }
function placePins() { for (const p of pins) { const [x, y, vis = true] = typeof p.at === 'function' ? p.at() : p.at; p.el.style.left = `${x * 100}%`; p.el.style.top = `${y * 100}%`; p.el.style.display = vis ? '' : 'none'; } }

// ------------------------------------------------------------------ panels & navigation
const panel = $('#panel');
const caption = $('#caption');
const strip = $('#strip');
function showPanel(html) {
  panel.innerHTML = `<button class="pclose" aria-label="Hide details" title="Hide details">›</button>${html}`;
  panel.classList.add('on');
  $('.pclose', panel).onclick = () => setPanelMini(true);
  setPanelMini(panelMini);
}
function hidePanel() { panel.classList.remove('on'); $('#panelOpen').classList.remove('on'); }
// the visitor can tuck the details away to see the whole model; the choice sticks between views
let panelMini = false;
function setPanelMini(on) {
  panelMini = on;
  panel.classList.toggle('mini', on);
  $('#panelOpen').classList.toggle('on', on && panel.classList.contains('on'));
}
$('#panelOpen').onclick = () => setPanelMini(false);
function setCaption(eyebrow, title, text) { caption.innerHTML = `<div class="eyebrow">${eyebrow}</div><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}`; caption.classList.add('on'); }
function hideOverlays() { tip.classList.remove('on'); pinsEl.classList.remove('on'); caption.classList.remove('on'); }
function setNav(id) { $$('nav [data-go]').forEach((b) => b.classList.toggle('on', b.dataset.go === id)); }
function setStrip(items, active) {
  if (!items) { strip.classList.remove('on'); return; }
  strip.innerHTML = items.map((it) => `<button data-k="${it.k}" class="${it.k === active ? 'on' : ''}"><img src="${R}thumbs/${it.thumb}.jpg" alt="" loading="lazy" onerror="this.src='${variant(it.shot)}'"/><span>${it.label}</span></button>`).join('');
  strip.querySelectorAll('button').forEach((b) => b.onclick = () => items.find((i) => i.k === b.dataset.k).go());
  strip.classList.add('on');
}

async function go(view, opts = {}) {
  if (state.busy) return;
  state.busy = true;
  try {
    closePano();
    const base = view.split(':')[0];
    await leaveOrbit();
    pinsEl.classList.remove('on');
    if (pick) pick.enabled = false;
    tip.classList.remove('on');
    $('#roofBtn').classList.toggle('on', base === 'cutaway' || base === 'cutaway_roof');
    setStrip(null);
    if (base === 'hero' || base === 'aerial' || base === 'cutaway' || base === 'cutaway_roof') {
      await travel(view);
      state.view = view;
      layoutStage();
      if (base === 'hero') onHero(); else if (base === 'aerial') onAerial(); else onCutaway(view);
    } else if (base === 'room') {
      const rv = ROOM_VIEWS.find((r) => r.id === view.split(':')[1]);
      await showStill(rv.id);
      state.view = view;
      onRoom(rv);
    } else if (base === 'amenity') {
      const a = AMENITIES.find((x) => x.id === view.split(':')[1]);
      await showStill(a.id);
      state.view = view;
      onAmenity(a);
    } else if (base === 'tour') {
      state.view = view;
      await openPano(opts.tour || 'home', opts.id);
    }
  } finally { state.busy = false; }
}

function onHero() {
  setNav('hero');
  pick.enabled = true; pick.highlight(state.sel, null);
  enterOrbit('campus');
  hidePanel();
  $('#hero').classList.add('on');
  setCaption('Grayton · 3 acres', 'Hover a tower,<br/><em>choose your floor.</em>', '');
  caption.classList.remove('on');
}
function onAerial() {
  setNav('aerial');
  $('#hero').classList.remove('on');
  pick.enabled = true; pick.highlight(state.sel, null);
  setPins(AMENITIES.map((a, i) => ({ n: String(i + 1).padStart(2, '0'), label: a.name, at: () => pick.project(a.pin), onClick: () => go(`amenity:${a.id}`) })));
  pinsEl.classList.add('on');
  if (!state.sel) renderWings();
}
function onCutaway(view) {
  setNav('residence');
  $('#hero').classList.remove('on');
  const roofOn = view === 'cutaway_roof';
  $('#roofBtn').textContent = roofOn ? 'Lift the roof' : 'Replace the roof';
  const info = SHOTS.cutaway;
  if (!roofOn && info && info.pins) {
    const pinAt = (id) => () => { const c = orbitOn === 'cutaway' ? currentCam() : info; return (c && c.pins && c.pins[id]) || info.pins[id]; };
    setPins(ROOM_VIEWS.map((rv) => ({ n: String(rv.room).padStart(2, '0'), label: rv.name, at: pinAt(String(rv.room)), onClick: () => go('tour', { tour: 'home', id: rv.pano }) })));
    pinsEl.classList.add('on');
    enterOrbit('cutaway');
  }
  renderResidence();
}
function onRoom(rv) {
  setNav('residence');
  $('#hero').classList.remove('on');
  hidePanel();
  setCaption('Sample residence · Wing C, level 16', rv.name, rv.sub);
  $('#caption').insertAdjacentHTML('beforeend', `<div class="row"><button class="cta" id="enter360">Look around in 360°</button><button class="ghost" id="backRes">← Back to residence</button></div>`);
  $('#enter360').onclick = () => go('tour', { tour: 'home', id: rv.pano });
  $('#backRes').onclick = () => go('cutaway');
  setStrip(ROOM_VIEWS.map((r) => ({ k: r.id, label: r.name, shot: r.id, thumb: `${r.id}_${pickT(r.id)}`, go: () => go(`room:${r.id}`) })), rv.id);
}
function onAmenity(a) {
  setNav('amenities');
  $('#hero').classList.remove('on');
  hidePanel();
  setCaption('Life at Grayton', a.name, a.text);
  setStrip(AMENITIES.map((x) => ({ k: x.id, label: x.name, shot: x.id, thumb: `${x.id}_${pickT(x.id)}`, go: () => go(`amenity:${x.id}`) })), a.id);
}
const pickT = (shot) => variant(shot).split('_').pop().replace('.jpg', '');

// ----- right panel contents
function wingCard(w, i) {
  const units = Array.from({ length: w.floors }, (_, f) => unitsOnFloor(i, f)).flat();
  const av = units.filter((u) => u.status === 'Available').length;
  return `<button class="wing" data-wing="${i}"><span class="wid">${w.id}</span><span class="wtx"><b>${w.name}</b><small>${w.floors} levels · ${w.facing}</small></span><span class="wav">${av}<small>available</small></span></button>`;
}
function renderWings() {
  const total = WINGS.reduce((s, w, i) => s + Array.from({ length: w.floors }, (_, f) => unitsOnFloor(i, f).length).reduce((a, b) => a + b, 0), 0);
  showPanel(`<div class="eyebrow">Masterplan · 3 acres</div><h3>Four wings</h3>
    <p class="muted">Four twisting petal towers bloom around a private garden, joined at level 11 by <b>The Halo</b>. Double-height sky gardens with sculpted V-columns break each tower at levels 7 and 19.</p>
    <div class="stats"><div><b>3</b><small>acres</small></div><div><b>4</b><small>wings</small></div><div><b>${total}</b><small>homes</small></div><div><b>72%</b><small>open</small></div></div>
    <div class="wings">${WINGS.map(wingCard).join('')}</div>
    <p class="hint">Hover any tower to scan its floors · click to open a level</p>`);
  $$('[data-wing]', panel).forEach((b) => b.onclick = () => selectFloor(+b.dataset.wing, Math.min(16, WINGS[+b.dataset.wing].floors - 2)));
}
function selectFloor(wi, f) {
  const w = WINGS[wi];
  f = Math.max(0, Math.min(w.floors - 1, f));
  state.sel = { wing: wi, floor: f };
  panelMini = false; // picking a floor always shows its details
  pick.highlight(state.sel, state.hover);
  $('#hero').classList.remove('on');
  const kind = floorKind(wi, f), units = unitsOnFloor(wi, f);
  const note = { lobby: 'Double-height arrival lobby with concierge and residents’ lounge.', halo: '<b>The Halo</b> — this level opens onto the 200 m sky-ring: lounge, gym and rooftop running track.', garden: 'Double-height sky garden with trees, lawn and sculpted V-columns — shared by every resident of the wing.', penthouse: 'Crown level — a single duplex penthouse with a private rooftop pool.' }[kind] || '';
  const rows = units.map((u) => {
    const t = UNIT_TYPES[u.type];
    return `<div class="unit ${u.status.toLowerCase()}" data-code="${u.code}"><div><b>${u.code}</b><small>${t.name}</small></div><div><span>${t.area.toLocaleString('en-IN')} sq ft</span><small>${u.facing} facing</small></div><div class="r"><span>${u.status === 'Sold' ? '—' : formatPrice(t.priceCr * u.premium)}</span><i class="pill">${u.status}</i></div></div>`;
  }).join('');
  showPanel(`<div class="eyebrow">${w.id} Wing · ${w.name}</div>
    <div class="floorpick"><button data-f="-1" aria-label="Floor down">−</button><div><small>Level</small><b>${f === 0 ? 'G' : f}</b></div><button data-f="1" aria-label="Floor up">+</button></div>
    <p class="muted small">${w.facing}</p>${note ? `<p class="muted">${note}</p>` : ''}
    <div class="units">${rows}</div>
    ${units.length ? '<button class="cta wide" id="explore">Explore the residence in 3D</button>' : ''}
    <button class="ghost wide" id="allWings">← All wings</button>`);
  $$('[data-f]', panel).forEach((b) => b.onclick = () => selectFloor(wi, f + +b.dataset.f));
  $$('.unit:not(.sold)', panel).forEach((r) => r.onclick = () => { state.unit = r.dataset.code; goResidence(); });
  const ex = $('#explore'); if (ex) ex.onclick = () => { state.unit = (units.find((u) => u.status !== 'Sold') || units[0]).code; goResidence(); };
  $('#allWings').onclick = () => { state.sel = null; pick.highlight(null, null); renderWings(); };
}
async function goResidence() {
  if (state.view === 'hero') { await go('aerial'); }
  await go('cutaway');
}
function renderResidence() {
  const t = UNIT_TYPES.S3;
  showPanel(`<div class="eyebrow">Sample residence${state.unit ? ` · shown for ${state.unit}` : ' · Wing C, level 16'}</div><h3>${t.name}</h3>
    <div class="stats"><div><b>${t.area.toLocaleString('en-IN')}</b><small>sq ft</small></div><div><b>${t.beds}</b><small>beds</small></div><div><b>${t.baths}</b><small>baths</small></div><div><b>2.85 m</b><small>ceilings</small></div></div>
    <p class="muted">${t.deck}. Floor-to-ceiling glazing, Italian marble living floors, engineered oak bedrooms. Drag the model to spin it; tap a numbered pin to stand inside that room and look around in 360°.</p>
    <div class="rooms">${ROOM_VIEWS.map((r) => `<button data-room="${r.id}"><i>${String(r.room).padStart(2, '0')}</i>${r.name}</button>`).join('')}</div>
    <button class="cta wide" id="walkHome">Walk through in 360°</button>
    <button class="ghost wide" id="roomPhotos">Room photos · day & night</button>
    <button class="ghost wide" id="bookUnit">Book a private viewing</button>`);
  $('#roomPhotos').onclick = () => go('room:living');
  $$('[data-room]', panel).forEach((b) => b.onclick = () => go('tour', { tour: 'home', id: ROOM_VIEWS.find((r) => r.id === b.dataset.room).pano }));
  $('#walkHome').onclick = () => go('tour', { tour: 'home', id: 'pano_foyer' });
  $('#bookUnit').onclick = () => openBooking(state.unit || 'C-1601');
}

// ------------------------------------------------------------------ 360° tours
let pano = null;
async function openPano(tour, id, heading) {
  state.tour = tour;
  const list = TOURS[tour];
  const node = list.find((n) => n.id === id) || list[0];
  state.pano = node.id;
  hidePanel(); caption.classList.remove('on'); setStrip(null); $('#hero').classList.remove('on');
  setNav(tour === 'home' ? 'residence' : 'walk');
  document.body.classList.add('pano-on');
  if (!pano) pano = new PanoViewer($('#pano'), $('#panoSpots'));
  pano.start();
  const spots = list.filter((n) => node.links.includes(n.id)).map((n) => {
    const dx = n.at[0] - node.at[0], dz = n.at[1] - node.at[1];
    const d = Math.hypot(dx, dz);
    const yaw = Math.atan2(dx, -dz);
    return { label: n.name, yaw, y: -1.5 / Math.max(2, d), onClick: () => openPano(tour, n.id, yaw) }; // keep walking the same way
  });
  await pano.show(variant(node.id), spots, false, heading ?? node.look * Math.PI / 180);
  $('#panoTitle').innerHTML = `<div class="eyebrow">${tour === 'home' ? 'Sample residence · 360°' : 'The grounds · 360°'}</div><h2>${node.name}</h2>`;
  $$('#panoTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tour === tour));
  $('#panoRooms').innerHTML = list.map((n) => `<button data-id="${n.id}" class="${n.id === node.id ? 'on' : ''}">${n.name}</button>`).join('');
  $$('#panoRooms button').forEach((b) => b.onclick = () => openPano(tour, b.dataset.id));
  drawMap(tour, node);
}
function closePano() {
  if (!document.body.classList.contains('pano-on')) return;
  document.body.classList.remove('pano-on');
  pano && pano.stop();
}
function drawMap(tour, node) {
  const c = $('#panoMap'), x = c.getContext('2d');
  const W = c.width, H = c.height;
  x.clearRect(0, 0, W, H);
  const list = TOURS[tour];
  const xs = list.map((n) => n.at[0]), zs = list.map((n) => n.at[1]);
  const pad = 26, minx = Math.min(...xs), maxx = Math.max(...xs), minz = Math.min(...zs), maxz = Math.max(...zs);
  const s = Math.min((W - pad * 2) / Math.max(1, maxx - minx), (H - pad * 2) / Math.max(1, maxz - minz));
  const P = (n) => [pad + (n.at[0] - minx) * s + ((W - pad * 2) - (maxx - minx) * s) / 2, pad + (n.at[1] - minz) * s + ((H - pad * 2) - (maxz - minz) * s) / 2];
  if (tour === 'home') { // outline of the plan
    const toP = (px, pz) => [pad + (px - minx) * s + ((W - pad * 2) - (maxx - minx) * s) / 2, pad + (pz - minz) * s + ((H - pad * 2) - (maxz - minz) * s) / 2];
    x.strokeStyle = 'rgba(244,239,230,0.35)'; x.lineWidth = 1;
    const [ax, az] = toP(0, -2.9), [bx, bz] = toP(20, 12);
    x.strokeRect(ax, az, bx - ax, bz - az);
    const [cx, cz] = toP(0, 0); const [dx] = toP(20, 0); x.beginPath(); x.moveTo(cx, cz); x.lineTo(dx, cz); x.stroke();
  }
  x.font = '600 10px Inter, sans-serif'; x.textAlign = 'center';
  for (const n of list) {
    const [px, pz] = P(n);
    x.fillStyle = n.id === node.id ? '#d8bf8f' : 'rgba(244,239,230,0.75)';
    x.beginPath(); x.arc(px, pz, n.id === node.id ? 6 : 4, 0, 7); x.fill();
    x.fillText(n.name, px, pz - 10);
  }
  c.onclick = (e) => {
    const r = c.getBoundingClientRect();
    const mx = (e.clientX - r.left) * (W / r.width), mz = (e.clientY - r.top) * (H / r.height);
    let best = null, bd = 1e9;
    for (const n of list) { const [px, pz] = P(n); const d = Math.hypot(px - mx, pz - mz); if (d < bd) { bd = d; best = n; } }
    if (best && bd < 30) openPano(tour, best.id);
  };
}
$$('#panoTabs button').forEach((b) => b.onclick = () => openPano(b.dataset.tour));
$('#panoClose').onclick = () => go(state.tour === 'home' ? 'cutaway' : 'aerial');

// ------------------------------------------------------------------ time of day
$$('#tod button').forEach((b) => b.onclick = async () => {
  state.time = b.dataset.t;
  $$('#tod button').forEach((x) => x.classList.toggle('on', x === b));
  if (document.body.classList.contains('pano-on')) { await pano.show(variant(state.pano), pano.spots, true); return; }
  const base = state.view.split(':');
  const shot = base[0] === 'room' ? base[1] : base[0] === 'amenity' ? base[1] : state.view;
  await showStill(shot, { fade: 1400 });
  if (orbitOn) await enterOrbit(orbitOn, true);
});

// ------------------------------------------------------------------ roof, nav, booking
$('#roofBtn').onclick = () => go(state.view === 'cutaway_roof' ? 'cutaway' : 'cutaway_roof');
$$('[data-go]').forEach((b) => b.addEventListener('click', () => {
  const g = b.dataset.go;
  if (g === 'residence') return goResidence();
  if (g === 'amenities') return go('amenity:lagoon');
  if (g === 'walk') return go('tour', { tour: 'grounds' });
  go(g);
}));
function openBooking(code) { $('#modal').classList.add('on'); if (code) $('#bkUnit').value = code; $('#bkDone').hidden = true; $('#bkForm').hidden = false; }
$('#bookBtn').onclick = () => openBooking(state.sel ? `${WINGS[state.sel.wing].id} Wing, level ${state.sel.floor}` : '');
$('#modal').addEventListener('click', (e) => { if (e.target.id === 'modal' || e.target.hasAttribute('data-close')) $('#modal').classList.remove('on'); });
$('#bkForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const all = JSON.parse(localStorage.getItem('grayton-leads') || '[]');
  all.push({ ...Object.fromEntries(new FormData(e.target)), at: new Date().toISOString() });
  localStorage.setItem('grayton-leads', JSON.stringify(all));
  $('#bkForm').hidden = true; $('#bkDone').hidden = false;
});
addEventListener('keydown', (e) => { if (e.key === 'Escape') { $('#modal').classList.remove('on'); if (document.body.classList.contains('pano-on')) $('#panoClose').click(); } });

// ------------------------------------------------------------------ boot
(async function boot() {
  const bar = $('#loader i');
  try { SHOTS = await (await fetch(`${R}shots.json`, { cache: 'no-cache' })).json(); } catch { SHOTS = {}; }
  pick = new PickLayer($('#pickCanvas'));
  const first = [variant('hero'), variant('aerial'), variant('cutaway')];
  let n = 0;
  await Promise.all(first.map((s) => preload(s).then(() => { n++; bar.style.width = `${(n / first.length) * 100}%`; })));
  imgs[front].src = variant('hero'); imgs[front].style.opacity = 1; imgs[front].classList.add('kb');
  layoutStage();
  onHero();
  $('#loader').classList.add('done');
  // warm the cache for clips and the other times of day
  for (const t of ['day', 'night']) preload(variant('hero', t));
})();

window.grayton = { go, state, orbit };
