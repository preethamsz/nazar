/* 7. Cockpit. The real thing: the video with the AI's boxes, the same moment as a 3D road, and every vehicle's time in the video.
   Pick a vehicle on either side and a line connects the two. */
import * as THREE from './lib/three.js';
import { COLOURS, SIZE } from './kit.js';
import { clamp, ease } from './world.js';
import { closeCalls } from './drive.js';
import { Own, clock } from './own.js';
import { Clip } from './clip.js';

const $ = (id) => document.getElementById(id), STEPS = ['Look', 'Follow', 'Measure', 'Map', 'Warn'];
const VIEWS = { behind: ['Behind', [0, 5.6, 7.4], [0, 0, -9.6], 37], above: ['Above', [0, 27, -11.5], [0, 0, -12.5], 42], driver: ['Driver', [0, 1.35, 0.1], [0, 1.2, -10], 40] };

export class Cockpit {
  constructor(stage) {
    this.stage = stage; this.desk = $('desk'); this.film = $('film'); this.floor = $('floor'); this.bars = $('bars'); this.lanes = $('lanes'); this.card = $('card');
    this.camera = new THREE.PerspectiveCamera(40, 1.6, 0.1, 200); this.view = 'behind'; this.yaw = this.lift_ = 0; this.at = new THREE.Vector3(...VIEWS.behind[1]); this.to = new THREE.Vector3(...VIEWS.behind[2]); this.fov = 40; this.v = new THREE.Vector3();
    this.show = { Boxes: true, Metres: true, Paths: true, 'Real road': true }; this.pick = null; this.hover = null; this.growth = 0; this.phase = 0; this.ai = 'normal'; this.mine = new Own(stage, this); this.clip = new Clip(stage, this);
    this.desk.classList.add('unbuilt'); $('build').innerHTML = STEPS.map((s) => `<li>${s}</li>`).join('');
    $('layers').innerHTML = Object.keys(this.show).map((k) => `<li><label><input type="checkbox" checked data-layer="${k}">${k}</label></li>`).join('');
    $('layers').onchange = (e) => { this.show[e.target.dataset.layer] = e.target.checked; };
    $('views').innerHTML = Object.entries(VIEWS).map(([k, [name]]) => `<button type="button" data-view="${k}" aria-pressed="${k === 'behind'}">${name}</button>`).join('');
    $('views').onclick = (e) => { const k = e.target.dataset.view; if (!k) return; this.view = k; this.yaw = this.lift_ = 0; for (const b of $('views').children) b.setAttribute('aria-pressed', b.dataset.view === k); };
    $('save').onclick = () => { const own = this.ai === 'own'; this.clip.start(`nazar-${own ? this.mine.name.replace(/\.[^.]*$/, '') : 'india'}`, (words, over) => { $('save').textContent = words + (over && own && this.clip.saved ? '. Faces and number plates are not blurred' : ''); clearTimeout(this.saying); if (over) this.saying = setTimeout(() => { $('save').textContent = 'Save a clip'; }, 7000); }); };
    $('calls').onclick = (e) => { const b = e.target.closest('button'); if (b) this.visit(+b.dataset.frame, +b.dataset.id); };
    $('mine').onclick = (e) => { const what = e.target.dataset.do; if (what === 'again') { this.setting(false); this.mine.drive = null; this.choose('own', true); } if (what === 'camera') this.setting(); };
    this.switches(); $('play').onclick = () => this.toggle(); this.scrubbing();
    this.film.addEventListener('pointermove', (e) => { this.hover = this.under(e)?.id ?? null; this.film.style.cursor = this.hover ? 'pointer' : ''; }); this.film.addEventListener('pointerleave', () => { this.hover = null; }); this.film.addEventListener('click', (e) => { this.pick = this.under(e)?.id ?? null; });
    this.floor.addEventListener('keydown', (e) => { const step = { ArrowLeft: [-0.12, 0], ArrowRight: [0.12, 0], ArrowUp: [0, 0.08], ArrowDown: [0, -0.08] }[e.key]; if (step) { e.preventDefault(); this.yaw += step[0]; this.lift_ = clamp(this.lift_ + step[1], -0.35, 0.8); } });
    addEventListener('keydown', (e) => { if (this.active && e.key === ' ' && !e.target.closest('button, input, a')) { e.preventDefault(); this.toggle(); } });
  }

  /* which AI is looking? The normal one, or the best one we taught. The last button is for the visitor's own video */
  switches() {
    const { drives, brains } = this.stage.facts, best = drives.india.filter((n) => n !== 'normal').at(-1), box = $('which'), button = (ai, words, kind = '') => `<button type="button" class="${kind}" data-ai="${ai}" aria-pressed="${ai === this.ai}">${words}</button>`;
    box.innerHTML = button('normal', 'Normal AI') + (best ? button(best, 'Nazar', 'nazar') : '<button type="button" class="nazar" disabled>Nazar is still learning</button>') + (brains?.length ? button('own', 'Your own video', 'nazar') : '');
    box.onclick = (e) => { const name = e.target.closest('button')?.dataset.ai; if (name) this.choose(name); }; this.grade();
  }

  /* show our road through the eyes of one AI, or go to the visitor's own road */
  async choose(name, again = false) {
    if (name === this.ai && !again) return; const { stage, mine } = this; if (name !== 'own') stage.drives[name] ||= await fetch(`drives/india/${name}.json`).then((r) => r.json());
    this.ai = name; this.pick = this.hover = null; this.growth = 0; this.setting(false); for (const b of $('which').children) b.setAttribute('aria-pressed', b.dataset.ai === name); stage.seeing = name === 'normal' ? 'normal' : 'nazar';
    if (name === 'own') { this.phase = 7; this.desk.classList.remove('building', 'unbuilt'); mine.wake().catch(() => {}); if (!mine.busy && !mine.drive) mine.go('ask'); } this.load(); this.grade();
  }

  /* put the right video and the right drive on the stage */
  load() {
    const { stage, mine } = this, own = this.ai === 'own'; stage.seeing = this.ai === 'normal' ? 'normal' : 'nazar'; const ready = own && mine.step === 'done' && mine.drive; this.desk.classList.toggle('own', own); $('own').hidden = !own || mine.step === 'done'; $('mine').hidden = !ready; $('save').hidden = own && !ready;
    stage.playhead = own && !ready ? () => Math.max(0, (mine.done - 1) * (mine.every || 1)) : null;
    if (ready) stage.use({ video: mine.film, picture: mine.picture, drive: mine.drive, from: mine.from, until: mine.from + mine.long, cut: mine.share() });
    else if (own) { stage.video.pause(); this.fresh(); }
    else stage.use({ video: $('video'), picture: stage.picture, drive: stage.drives[this.ai] });
    this.pack();
  }
  fresh() { if (this.ai === 'own' && this.active) { const { mine, stage } = this; stage.lay(mine.picture, mine.share()); stage.world.load(mine.drive || mine.empty()); this.pack(); } }      // the AI has found something new
  own() { if (this.ai === 'own' && this.active) { this.growth = 0; this.load(); this.grade(); } }

  /* the small window for the camera: a cross shows where the AI thinks the road disappears */
  setting(on = $('tune').hidden) { $('tune').hidden = !on; $('mine').querySelector('[data-do=camera]').setAttribute('aria-expanded', on); this.crossed = on; }

  /* jump to one moment, and show who it is about */
  visit(frame, id) { const { stage } = this; this.toggle(false); stage.video.currentTime = stage.from + (frame + 0.2) / stage.world.drive.rate; this.pick = id; }

  /* next to the switch: how good is this AI? The number comes from the big exam. People and animals are not vehicles, so they don't count here */
  grade() { const near = this.stage.facts.road?.close, right = near?.right[this.ai], sum = (o) => ['auto', 'bike', 'car', 'bus', 'truck', 'cycle'].reduce((a, kind) => a + o[kind], 0); $('grade').textContent = right ? `finds ${Math.round(100 * sum(right) / sum(near.there))} of 100 close vehicles` : ''; $('grade').hidden = !right; }

  toggle(on = this.stage.video.paused) { const { video } = this.stage; this.stage.stopped = !on; on ? video.play().catch(() => {}) : video.pause(); }

  scrubbing() {
    const seek = (e) => { if (this.stage.playhead) return; const r = this.lanes.getBoundingClientRect(), d = this.stage.world.drive; this.stage.video.currentTime = this.stage.from + clamp((e.clientX - r.left) / r.width) * (d.frames - 1) / d.rate; };
    this.lanes.addEventListener('pointerdown', (e) => { this.lanes.setPointerCapture(e.pointerId); this.wasOn = !this.stage.video.paused; this.toggle(false); seek(e); const hit = this.barAt(e); if (hit) this.pick = hit; this.sliding = true; });
    this.lanes.addEventListener('pointermove', (e) => { if (this.sliding) seek(e); });
    for (const end of ['pointerup', 'pointercancel']) this.lanes.addEventListener(end, () => { if (this.sliding && this.wasOn) this.toggle(true); this.sliding = false; });
    this.lanes.addEventListener('keydown', (e) => { const step = { ArrowLeft: -1, ArrowRight: 1, PageDown: -24, PageUp: 24 }[e.key]; if (!step) return; e.preventDefault(); this.toggle(false); this.stage.video.currentTime += step / this.stage.world.drive.rate; });
  }

  resize() {
    const sharp = Math.min(devicePixelRatio || 1, 2); this.sharp = sharp; for (const c of [this.film, this.bars]) { const r = c.getBoundingClientRect(); c.width = Math.max(2, r.width * sharp); c.height = Math.max(2, r.height * sharp); } this.pack();
  }

  /* put every vehicle's time in the video into a few rows. If there is no room for all, the near and long ones win */
  pack() {
    const drive = this.stage.world?.drive; if (!drive) return; const total = this.total = this.stage.playhead ? Math.max(this.mine.total || 1, drive.frames) : drive.frames, rows = [], w = this.bars.width / this.sharp, h = this.bars.height / this.sharp;
    const most = Math.max(4, Math.floor(h / 17)), worth = (t) => t.far.length / (6 + Math.min(...t.far)); this.list = [];
    for (const t of [...drive.things].sort((p, q) => worth(q) - worth(p))) { const a = t.first, b = t.first + t.far.length; let row = rows.findIndex((taken) => taken.every(([c, d]) => b < c - 2 || a > d + 2)); if (row < 0) { if (rows.length >= most) continue; row = rows.push([]) - 1; } rows[row].push([a, b]); this.list.push({ t, a: (a / total) * w, b: (b / total) * w, row }); }
    this.rowTall = Math.min(26, h / Math.max(1, rows.length)); this.lanes.setAttribute('aria-valuemax', drive.frames); this.drawn = null;
    const start = this.ai === 'own' ? this.mine.from : 0, calls = this.stage.playhead ? [] : closeCalls(drive), many = drive.warnings.length;
    $('calls').innerHTML = calls.length ? `<li>${many ? `${many} close call${many > 1 ? 's' : ''}` : 'Nobody cuts in. The closest moments:'}</li>` + calls.map((c) => `<li><button type="button" class="${c.cut ? 'cut' : ''}" data-frame="${c.frame}" data-id="${c.id}"><b>${clock(start + c.frame / drive.rate)}</b> ${c.name} ${c.id}${c.cut ? ` cuts in from the ${c.side}` : ''}, about ${Math.round(c.metres)} m</button></li>`).join('') : this.ai === 'own' && !this.stage.playhead ? `<li>${drive.things.length ? 'Nobody comes close here' : 'The AI found no vehicles here'}</li>` : '';
  }
  barAt(e) { const r = this.lanes.getBoundingClientRect(), x = e.clientX - r.left, row = Math.floor((e.clientY - r.top) / this.rowTall); return this.list.find((b) => b.row === row && x >= b.a && x <= b.b)?.t.id; }

  drawBars() {
    const key = `${this.pick}|${this.hover}|${this.bars.width}|${this.ai}`; if (key === this.drawn) return; this.drawn = key;
    const g = this.bars.getContext('2d'), k = this.rowTall; g.setTransform(this.sharp, 0, 0, this.sharp, 0, 0); g.clearRect(0, 0, 9999, 999); g.font = `600 ${Math.min(15, k * 0.74)}px "Anek Latin", sans-serif`; g.textBaseline = 'middle';
    for (const { t, a, b, row } of this.list) { const on = t.id === this.pick || t.id === this.hover; g.globalAlpha = this.pick && !on ? 0.4 : 1; g.fillStyle = COLOURS[t.name]; g.beginPath(); g.roundRect(a, row * k + 1, Math.max(3, b - a - 2), k - 2, 3); g.fill(); if (on) { g.strokeStyle = '#fff'; g.lineWidth = 2.5; g.stroke(); } if (b - a > 54 && k > 11) { g.fillStyle = '#1c1a15'; g.fillText(`${t.name} ${t.id}`, a + 7, row * k + k / 2 + 1); } } g.globalAlpha = 1;
  }

  /* video pixels <-> places on the film */
  size() { const { mine } = this; return this.ai === 'own' && mine.wide ? [mine.wide, mine.tall, mine.cut] : [1280, 720, [0, 0, 1280, 720]]; }
  fit() { const w = this.film.width, h = this.film.height, [W, H] = this.size(), own = this.ai === 'own', k = (own ? Math.min : Math.max)(w / W, h / H); return [k, (w - W * k) / 2, (h - H * k) / 2]; }
  under(e) { const r = this.film.getBoundingClientRect(), [k, ox, oy] = this.fit(), x = ((e.clientX - r.left) * this.sharp - ox) / k, y = ((e.clientY - r.top) * this.sharp - oy) / k; return this.stage.world.list?.filter((h) => x > h.box[0] && x < h.box[2] && y > h.box[1] && y < h.box[3]).sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0]; }

  drawFilm(list) {
    const { video, stage } = { video: this.stage.video, stage: this.stage }, g = this.film.getContext('2d'), [k, ox, oy] = this.fit(), size = clamp(this.film.width / this.sharp / 42, 12, 19) * this.sharp, [W, H, cut] = this.size(); g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.ai === 'own') { g.fillStyle = '#1c1a15'; g.fillRect(0, 0, this.film.width, this.film.height); if (stage.playhead) return this.mine.draw(g, k, ox, oy, this.sharp); }
    if (video.readyState > 1) g.drawImage(video, ...(this.ai === 'own' ? cut : [0, 0, video.videoWidth, video.videoHeight]), ox, oy, W * k, H * k); if (this.crossed) this.cross(g, k, ox, oy, W, H); if (this.phase < 1.5 || !this.show.Boxes) return;
    const used = [], sorted = [...list].filter((h) => h.box[3] - h.box[1] > 14).reverse();
    for (const h of sorted) { const on = h.id === this.pick || h.id === this.hover, [l, t, r, b] = h.box.map((v, i) => v * k + (i % 2 ? oy : ox)); g.globalAlpha = h.grow * (this.pick && !on ? 0.45 : 1) * (h.seen ? 1 : 0.5); g.strokeStyle = COLOURS[h.name]; g.lineWidth = (on ? 5 : r - l < 60 ? 2 : 3) * this.sharp; if (!h.seen) g.setLineDash([8, 6]); g.strokeRect(l, t, r - l, b - t); g.setLineDash([]); }
    for (const h of [...list].sort((a, b) => (b.id === this.pick) - (a.id === this.pick) || a.far - b.far)) {
      const [l, t, r, b] = h.box.map((v, i) => v * k + (i % 2 ? oy : ox)); if (r - l < 30 * this.sharp || h.grow < 0.5) continue; const words = `${h.name}${this.phase >= 2.5 ? ' ' + h.id : ''}${!h.seen ? ', hidden' : this.phase >= 3.5 && this.show.Metres ? (h.far > 30 || !h.sureMetres ? ', far' : `, ${Math.round(h.far)} m`) : ''}`;
      g.font = `600 ${size}px "Anek Latin", sans-serif`; const w = g.measureText(words).width + size * 0.7, top = Math.max(t, size * 1.4 + 2), room = [l, top - size * 1.35, l + w, top]; if (used.some((o) => room[0] < o[2] && room[2] > o[0] && room[1] < o[3] && room[3] > o[1])) continue; used.push(room); g.globalAlpha = h.grow; stage.label(words, l - 1, top, COLOURS[h.name], '#1c1a15', size, g);
    }
    g.globalAlpha = 1;
  }

  /* where the road disappears: this cross decides where "straight ahead" is and how far away everything is */
  cross(g, k, ox, oy, W, H) {
    const { drive } = this.stage.world, f = clamp(Math.round(this.stage.frame), 0, drive.frames - 1), x = drive.ahead[f] * k + ox, y = drive.horizon[f] * k + oy; g.globalAlpha = 1;
    for (const [colour, wide] of [['#1c1a15', 6], ['#ffc21a', 2.5]]) { g.strokeStyle = colour; g.lineWidth = wide * this.sharp; g.beginPath(); g.moveTo(ox, y); g.lineTo(ox + W * k, y); g.moveTo(x, oy); g.lineTo(x, oy + H * k); g.stroke(); }
  }

  drawCard(list) {
    const h = list.find((one) => one.id === this.pick); this.card.hidden = !h; if (!h) return; if (!this.card.firstChild) { this.card.innerHTML = '<canvas width="232" height="168"></canvas><b></b><span></span>'; }
    const g = this.card.firstChild.getContext('2d'), [l, t, r, b] = h.box, [W, H, cut] = this.size(), film = this.stage.video, w = Math.min(W, Math.max(r - l, (b - t) * 1.38) * 1.2), x = clamp((l + r) / 2 - w / 2, 0, W - w), y = clamp((t + b) / 2 - w / 2.76, 0, Math.max(0, H - w / 1.38)), z = (this.ai === 'own' ? cut[2] : film.videoWidth) / W, from = this.ai === 'own' ? cut : [0, 0]; if (film.readyState > 1) g.drawImage(film, from[0] + x * z, from[1] + y * z, w * z, w / 1.38 * z, 0, 0, 232, 168);
    this.card.children[1].textContent = `${h.name} ${h.id}`; this.card.children[2].innerHTML = `${h.far > 30 || !h.sureMetres ? 'Too far to measure well' : `${h.far.toFixed(1)} m away`}<br>${h.seen ? `${h.sure}% sure` : 'Hidden right now'}, followed for ${(h.index / this.stage.world.drive.rate).toFixed(1)} s`;
  }

  /* a line between the two worlds */
  thread(list, rect) {
    const h = list.find((one) => one.id === (this.hover ?? this.pick)); if (!h || !h.one.copy.visible || this.phase < 5) return; const g = this.stage.marks, f = this.film.getBoundingClientRect(), [k, ox, oy] = this.fit(), s = this.sharp;
    const x0 = clamp(f.left + (h.box[2] * k + ox) / s, f.left, f.right), y0 = f.top + (((h.box[1] + h.box[3]) / 2) * k + oy) / s; this.v.copy(h.one.copy.position); this.v.y += SIZE[h.name][1] * 0.6; this.v.project(this.camera); const x1 = (this.v.x + 1) / 2 * this.stage.w, y1 = (1 - this.v.y) / 2 * this.stage.h;
    g.strokeStyle = '#1c1a15'; g.lineWidth = 7; const path = () => { g.beginPath(); g.moveTo(x0, y0); const m = Math.abs(x1 - x0) * 0.45; g.bezierCurveTo(x0 + m, y0, x1 - m, y1, x1, y1); g.stroke(); }; path(); g.strokeStyle = COLOURS[h.name]; g.lineWidth = 3.5; path();
    for (const [x, y] of [[x0, y0], [x1, y1]]) { g.fillStyle = '#1c1a15'; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); g.fillStyle = COLOURS[h.name]; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); }
  }

  /* the 3D side: drag to look around, click to pick */
  inFloor(x, y) { const r = this.floor.getBoundingClientRect(); return x > r.left && x < r.right && y > r.top && y < r.bottom; }
  hit(x, y) { const ray = this.stage.ray(x, y, this.camera); let best = null; for (const one of this.stage.world.things) if (one.copy.visible) { const q = ray.intersectObject(one.copy, true)[0]; if (q && (!best || q.distance < best[0])) best = [q.distance, one]; } return best?.[1]; }
  press(x, y, e) { if (!this.inFloor(x, y) || !e.target.closest('#floor') || e.target.closest('#card')) return; this.grip = { x, y, x0: x, y0: y, one: this.hit(x, y) }; }
  move(x, y, e) { const g = this.grip; if (!g) { if (e.pointerType === 'mouse' && this.inFloor(x, y) && e.target.closest('#floor')) this.hover = this.hit(x, y)?.data.id ?? null; else if (e.target !== this.film) this.hover = null; return; } this.yaw += (x - g.x) * 0.006; if (e.pointerType === 'mouse') this.lift_ = clamp(this.lift_ + (y - g.y) * 0.004, -0.35, 0.8); g.x = x; g.y = y; }
  lift(x, y) { const g = this.grip; this.grip = null; if (!g || Math.hypot(x - g.x0, y - g.y0) > 6) return; if (g.one) { this.pick = g.one.data.id; this.stage.world.push(g.one); } else this.pick = null; }

  enter() { document.body.classList.add('flying'); this.active = true; if (this.stage.seeing === undefined) this.stage.seeing = 'normal'; if (this.ai === 'own') this.load(); this.resize(); }
  leave() { const { stage } = this; document.body.classList.remove('flying'); this.active = false; stage.world.camera.clearViewOffset(); if (this.ai === 'own') { stage.playhead = null; stage.seeing = 'normal'; stage.use({ video: $('video'), picture: stage.picture, drive: stage.drives.normal }); } }

  construct(dt) {
    if (this.phase >= 6.5) return; const before = Math.floor(this.phase); this.phase = this.stage.calm ? 7 : this.phase + dt * 2.1; const now = Math.floor(this.phase), list = this.desk.classList;
    if (before === 0 && this.phase > 0.2) list.add('building'); for (let i = 1; i <= 6; i++) list.toggle(`b${i}`, now >= i); [...$('build').children].forEach((li, i) => li.classList.toggle('done', this.phase > i + 1)); if (this.phase >= 6.4) { list.remove('building', 'unbuilt'); this.phase = 7; }
  }

  draw(p, dt, now) {
    const { stage, camera, floor } = this, world = stage.world, rect = floor.getBoundingClientRect(), desk = this.desk.getBoundingClientRect(); if (desk.top < stage.h * 0.3) this.construct(dt);
    this.growth = Math.min(1, this.growth + (this.phase >= 4 ? dt * 2.2 : 0)); world.theme(stage.seeing || 'normal', stage.calm ? 1 : Math.min(1, dt * 5));
    const [, at, to, fov] = VIEWS[this.view], soft = stage.calm ? 1 : Math.min(1, dt * 5); this.at.lerp(this.v.set(...at), soft); this.to.lerp(this.v.set(...to), soft); this.fov += (fov - this.fov) * soft;
    // turn around the middle of the road when somebody drags
    const arm = this.at.clone().sub(this.to), r = arm.length(), flat = Math.atan2(arm.x, arm.z) - this.yaw, high = clamp(Math.asin(arm.y / r) + this.lift_, 0.02, 1.5); camera.position.set(Math.sin(flat) * Math.cos(high) * r, Math.sin(high) * r, Math.cos(flat) * Math.cos(high) * r).add(this.to); camera.lookAt(this.to);
    const wide = clamp(1.25 / (rect.width / rect.height), 1, 2.1); camera.fov = 2 * Math.atan(Math.tan((this.fov * Math.PI) / 360) * wide * (stage.h / rect.height)) * 180 / Math.PI; camera.aspect = stage.w / stage.h; camera.setViewOffset(stage.w, stage.h, stage.w / 2 - (rect.left + rect.width / 2), stage.h / 2 - (rect.top + rect.height / 2), stage.w, stage.h); camera.updateProjectionMatrix();
    world.flat.material.uniforms.strength.value = this.show['Real road'] && !(stage.playhead && !this.mine.drive) && !world.drive.guessed ? this.growth : 0; world.ink.opacity = 0.8 * this.growth; world.me.visible = this.view !== 'driver' && this.phase >= 4;
    const pop = (v) => 1 + 2.7 * (v - 1) ** 3 + 1.7 * (v - 1) ** 2, list = world.show(stage.frame, dt, { growth: this.growth ? pop(this.growth) : 0, trails: this.show.Paths });
    // draw only inside the window for the road, and leave the rest of the page plain
    const { renderer } = stage; renderer.setClearColor(world.paper.ground); renderer.clear(); renderer.setScissorTest(true); renderer.setScissor(rect.left, stage.h - rect.bottom, rect.width, rect.height); renderer.render(world.scene, camera); renderer.setScissorTest(false);
    this.drawFilm(list); this.drawCard(list); this.drawBars(); $('needle').style.left = `${(stage.frame / Math.max(1, (this.total || world.drive.frames) - 1)) * 100}%`; this.lanes.setAttribute('aria-valuenow', Math.round(stage.frame)); $('play').classList.toggle('paused', stage.video.paused); $('play').setAttribute('aria-label', stage.video.paused ? 'Play' : 'Pause');
    if (this.phase >= 5) { this.tell(list, rect); this.thread(list, rect); }
    this.clip.draw();
  }

  tell(list, rect) {
    const { stage } = this, g = stage.marks, size = stage.small ? 14 : 17, used = [$('views'), this.card, this.floor.querySelector('.tag'), $('calls'), $('own')].map((el) => el.getBoundingClientRect()).filter((r) => r.width).map((r) => [r.left, r.top, r.right, r.bottom]), spot = (x, y, z) => { this.v.set(x, y, z).project(this.camera); return [(this.v.x + 1) / 2 * stage.w, (1 - this.v.y) / 2 * stage.h, this.v.z < 1]; }; g.save(); g.beginPath(); g.rect(rect.left - 6, rect.top, rect.width + 12, rect.height); g.clip(); g.globalAlpha = this.growth;
    if (this.show.Metres) { g.fillStyle = '#1c1a15'; g.font = `600 ${size}px "Anek Latin", sans-serif`; g.textAlign = 'right'; for (const far of [10, 20, 30]) { const [x, y, ok] = spot(-far * 0.665, 0, -far * 0.75); if (ok && x - size * 3 > rect.left) g.fillText(`${far} m`, x - 8, y + 5); } g.textAlign = 'left'; }
    for (const h of [...list].sort((a, b) => (b.id === this.pick) - (a.id === this.pick) || a.far - b.far)) { if (!h.one.copy.visible || h.far > 46 || h.grow < 0.6) continue; const p = h.one.copy.position, [x, y, ok] = spot(p.x, SIZE[h.name][1] + 0.35 + p.y, p.z); if (!ok) continue; const words = `${h.name} ${h.id}${this.show.Metres ? ', ' + (h.far > 30 || !h.sureMetres ? 'far' : Math.round(h.far) + ' m') : ''}`; g.font = `600 ${size}px "Anek Latin", sans-serif`; const w = g.measureText(words).width + size * 0.7, room = [x - w / 2 - 2, y - size * 1.4, x + w / 2 + 2, y]; if (used.some((o) => room[0] < o[2] && room[2] > o[0] && room[1] < o[3] && room[3] > o[1])) continue; used.push(room); const on = h.id === this.pick || h.id === this.hover; stage.label(words, x - w / 2, y, on ? COLOURS[h.name] : '#1c1a15', on ? '#1c1a15' : '#fffdf6', size); }
    g.restore(); g.globalAlpha = 1;
    // an auto only a human can see: with the normal AI, we say what is missing
    const alarm = stage.world.drive.warnings.find((w) => stage.frame >= w.from && stage.frame <= w.to); if (alarm) { const t = stage.world.drive.things[alarm.thing - 1]; stage.label(`${t.name[0].toUpperCase() + t.name.slice(1)} cutting in from the ${alarm.side}, ${alarm.seconds} s`, rect.left + 16, rect.top + 96, '#dc2418', '#fff', 30); }
  }
}
