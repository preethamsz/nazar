/* The stage: one 3D canvas behind the page. Scrolling moves the story forward, and every part draws itself. */
import * as THREE from './lib/three.js';
import { studio, drawLetters } from './kit.js';
import { World, clamp } from './world.js';
import { Hero } from './hero.js';
import { Dust } from './dust.js';
import { Street } from './street.js';
import { Genie } from './genie.js';
import { Ring } from './ring.js';
import { Phone } from './phone.js';
import { Cockpit } from './cockpit.js';

const $ = (id) => document.getElementById(id), test = new URLSearchParams(location.search).has('test');
const video = $('video'), marks = $('marks').getContext('2d'), flood = $('flood');

const renderer = new THREE.WebGLRenderer({ canvas: $('stage'), antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: test });
renderer.shadowMap.enabled = true; renderer.toneMapping = THREE.NeutralToneMapping; renderer.setClearColor(0xffc21a);
const picture = new THREE.VideoTexture(video); picture.colorSpace = THREE.SRGBColorSpace; picture.generateMipmaps = false; picture.minFilter = THREE.LinearFilter;

const caster = new THREE.Raycaster(), spot = new THREE.Vector2();
export const stage = {
  renderer, marks, video, picture, from: 0, until: Infinity, playhead: null, light: studio(renderer), acts: {}, w: innerWidth, h: innerHeight, ratio: 1, frame: 0, facts: null, drives: {},
  /* play another video: ours, or the one of the visitor. cut is the part of the picture that we use, from 0 to 1 */
  use({ video: next, picture: skin, drive, from = 0, until = Infinity, cut = [0, 0, 1, 1] }) {
    if (next !== this.video) this.video.pause(); Object.assign(this, { video: next, from, until }); this.lay(skin, cut); this.world.load(drive); if (!this.stopped) next.play().catch(() => {});
  },
  lay(skin, cut) { const u = this.world.flat.material.uniforms; u.video.value = skin; u.cut.value.set(...cut); },
  small: Math.min(screen.width, screen.height) < 700 || matchMedia('(pointer: coarse)').matches && innerWidth < 900,
  calm: matchMedia('(prefers-reduced-motion: reduce)').matches, pointer: { x: innerWidth * 0.4, y: innerHeight * 0.5, used: false, when: -99 },
  ray(x, y, camera) { caster.setFromCamera(spot.set((x / this.w) * 2 - 1, 1 - (y / this.h) * 2), camera); return caster; },
  flood(colour, amount) { flood.style.opacity = amount || 0; if (colour) flood.style.background = colour; },
  label(words, x, y, back, front, size = 20, g = marks) { g.font = `600 ${size}px "Anek Latin", sans-serif`; const w = g.measureText(words).width + size * 0.7, h = size * 1.32; g.fillStyle = back; g.fillRect(x, y - h, w, h); g.fillStyle = front; g.textBaseline = 'alphabetic'; g.fillText(words, x + size * 0.35, y - h * 0.27); return w; }
};

/* ---------- the parts of the page ---------- */
const ACTS = [['look', Hero], ['dust', Dust], ['road', Street], ['map', Genie], ['ring', Ring], ['phone', Phone], ['cockpit', Cockpit]];
const parts = ACTS.map(([id, Act]) => ({ id, Act, el: $(id), says: [...$(id).querySelectorAll('.say')].map((el) => ({ el, from: +el.dataset.at.split(' ')[0], to: +el.dataset.at.split(' ')[1] })), top: 0, tall: 1 }));
const build = (part) => { if (!stage.acts[part.id]) { stage.acts[part.id] = new part.Act(stage); stage.acts[part.id].resize?.(); } return stage.acts[part.id]; };

function measure() {
  stage.w = document.documentElement.clientWidth; stage.h = innerHeight;
  const dots = devicePixelRatio || 1; stage.ratio = Math.max(Math.min(dots, 0.8), Math.min(dots, stage.small ? 1.5 : 1.6) * stage.quality);
  renderer.setPixelRatio(stage.ratio); renderer.setSize(stage.w, stage.h, false);
  const sharp = Math.min(devicePixelRatio || 1, 2); $('marks').width = stage.w * sharp; $('marks').height = stage.h * sharp; marks.setTransform(sharp, 0, 0, sharp, 0, 0); marks.lineJoin = 'round';
  for (const part of parts) { const r = part.el.getBoundingClientRect(); part.top = r.top + scrollY; part.tall = r.height; }
  for (const act of Object.values(stage.acts)) act.resize?.();
}
stage.quality = 1;
if (matchMedia('(pointer: coarse)').matches) { $('hint').textContent = 'Nazar means sight in Hindi. Touch the road, and you see what the AI sees.'; $('spin').textContent = 'Swipe to turn. Tap one to give it a push.'; }

/* ---------- the small road on the right ---------- */
const way = $('way'), stops = parts.map((part, i) => { const a = document.createElement('a'); a.href = `#${part.id}`; a.style.top = `${4 + (i / (parts.length - 1)) * 92}%`; a.innerHTML = `<span>${part.el.dataset.title}</span>`; a.setAttribute('aria-label', part.el.dataset.title); way.append(a); return a; });
way.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 26 34" aria-hidden="true"><rect x="2" y="21" width="5" height="9" rx="2" fill="#000"/><rect x="19" y="21" width="5" height="9" rx="2" fill="#000"/><path d="M4 12Q4 1 13 1T22 12V29Q22 32 19 32H7Q4 32 4 29Z" fill="#ffc21a" stroke="#1c1a15" stroke-width="1.6"/><path d="M5.5 13H20.5V27H5.5Z" fill="#1c1a15"/><path d="M7 7.5Q13 3.5 19 7.5V10H7Z" fill="#fff"/></svg>');
const rider = way.querySelector('svg');

/* ---------- time ---------- */
let turns = 0, y = scrollY, last = 0, now = 0, slow = 0, awake = false, current = null;
function frame(ms) {
  requestAnimationFrame(frame); if (stage.playhead && turns++ % 3) return;          // while the AI is looking, it needs the computer more than the 3D road does
  const dt = Math.min(0.05, (ms - last) / 1000 || 0.016); last = ms; now += dt; step(dt);
  // if the computer is too slow for this, draw fewer dots. While the AI is looking we are slow on purpose, so that doesn't count
  if (stage.playhead) slow = 0.018; else if (awake && now > 4 && !test) { slow = slow * 0.96 + dt * 0.04; if (slow > 0.03 && stage.quality > 0.55) { stage.quality *= 0.85; slow = 0.018; measure(); } }
}
function step(dt) {
  y += (scrollY - y) * (stage.calm || test ? 1 : 1 - Math.exp(-dt * 10));
  if (stage.video.currentTime >= stage.until || stage.video.ended) { stage.video.currentTime = stage.from; if (!stage.stopped) stage.video.play().catch(() => {}); }
  stage.frame = stage.playhead ? stage.playhead() : clamp((stage.video.currentTime - stage.from) * (stage.world?.drive?.rate ?? 24), 0, (stage.world?.drive?.frames ?? 1) - 1);
  const middle = y + stage.h * 0.5, i = Math.max(0, parts.findLastIndex((part) => part.top <= middle)), part = parts[i], p = clamp((middle - part.top) / part.tall);
  marks.clearRect(0, 0, stage.w, stage.h); flood.style.opacity = 0;
  const act = build(part);
  if (current !== act) { current?.leave?.(); current = act; act.enter?.(); }
  if (y < parts.at(-1).top + parts.at(-1).tall) act.draw(p, dt, now, y);
  for (const other of parts) for (const say of other.says) say.el.classList.toggle('on', other === part && p >= say.from && p < say.to);
  const total = i + (i === parts.length - 1 ? 0 : p); rider.style.top = `${4 + clamp(total / (parts.length - 1)) * 92}%`;
}

/* ---------- mouse and finger ---------- */
const point = (e) => { Object.assign(stage.pointer, { x: e.clientX, y: e.clientY, used: true, when: now }); };
addEventListener('pointermove', (e) => { point(e); current?.move?.(e.clientX, e.clientY, e); });
addEventListener('pointerdown', (e) => { if (e.target.closest('a, button, input, #time, footer')) return; point(e); current?.press?.(e.clientX, e.clientY, e); });
addEventListener('pointerup', (e) => current?.lift?.(e.clientX, e.clientY, e)); addEventListener('pointercancel', (e) => current?.lift?.(e.clientX, e.clientY, e));
addEventListener('resize', measure);
for (const link of document.querySelectorAll('a[href^="#"]')) link.addEventListener('click', (e) => { const part = parts.find((q) => `#${q.id}` === link.getAttribute('href')); if (!part) return; e.preventDefault(); measure(); if (link.id === 'try') build(part).choose('own'); const far = part.id === 'cockpit' || part.id === 'look' ? part.top : part.top + part.tall * 0.12; scrollTo({ top: far, behavior: Math.abs(far - scrollY) > stage.h * 9 || stage.calm ? 'auto' : 'smooth' }); });

/* ---------- facts: only numbers we have measured ---------- */
function tellFacts({ road }) {
  const box = $('score'); box.parentElement.hidden = !road; if (!road) return;
  const n = (many) => many.toLocaleString('en'), say = (name, words) => document.querySelectorAll(`[data-fact="${name}"]`).forEach((el) => { el.textContent = words; });
  const { there, right, close } = road, taught = Object.keys(right).filter((ai) => ai !== 'normal'), best = taught.at(-1), kinds = Object.keys(there).filter((kind) => there[kind]), sum = (o) => kinds.reduce((all, kind) => all + o[kind], 0);
  say('photos', n(road.photos)); say('before', `${n(right.normal.auto)} of ${n(there.auto)}`); say('after', `${n(right[best].auto)} of ${n(there.auto)}`); say('after-close', `${n(close.right[best].auto)} of the ${n(close.there.auto)}`); say('first', n(right[taught[0]].auto));
  const rows = [...kinds.map((kind) => [kind, there[kind], right.normal[kind], right[best][kind]]), ['all', sum(there), sum(right.normal), sum(right[best])], ['all close ones', sum(close.there), sum(close.right.normal), sum(close.right[best])], ['close autos', close.there.auto, close.right.normal.auto, close.right[best].auto]];
  box.tHead.innerHTML = '<tr><th>Kind</th><th>There</th><th>Normal AI</th><th>Nazar</th></tr>';
  box.tBodies[0].innerHTML = rows.map((row) => `<tr>${row.map((cell) => `<td>${typeof cell === 'number' ? n(cell) : cell}</td>`).join('')}</tr>`).join('');
}

/* ---------- start ---------- */
const get = (path) => fetch(path).then((r) => r.json());
const fonts = Promise.all(['40px Shrikhand', '40px "Yatra One"', '600 20px "Anek Latin"'].map((f) => document.fonts.load(f))).then(drawLetters).catch(() => {});
video.play().catch(() => {}); addEventListener('pointerdown', () => { if (stage.video.paused && !stage.stopped) stage.video.play().catch(() => {}); }, { once: true });
stage.facts = await get('facts.json'); tellFacts(stage.facts);
stage.drives.normal = await get('drives/india/normal.json');
stage.world = new World(stage.light); stage.world.lay(picture); stage.world.load(stage.drives.normal); $('try').hidden = !stage.facts.brains?.length;
await Promise.race([fonts, new Promise((done) => setTimeout(done, 1500))]);
build(parts[0]); build(parts[1]); measure(); requestAnimationFrame(frame);
setTimeout(() => { document.body.classList.add('awake'); document.body.classList.remove('asleep'); awake = true; }, test ? 0 : 350);
const later = parts.slice(2); const next = () => { const part = later.shift(); if (!part) return measure(); build(part); setTimeout(next, 60); }; setTimeout(next, test ? 0 : 1900);
document.fonts.ready.then(drawLetters);

/* for tests: jump to one place of the story and draw it once */
window.nazar = { stage, parts, async at(id, p, f, pushes = 40) { parts.forEach(build); measure(); const part = parts.find((q) => q.id === id); scrollTo(0, part.top + part.tall * p - stage.h * 0.5); y = scrollY; if (f !== undefined) { stage.video.pause(); stage.stopped = true; await new Promise((done) => { stage.video.onseeked = done; stage.video.currentTime = stage.from + (f + 0.4) / stage.world.drive.rate; }); await new Promise((done) => setTimeout(done, 120)); } for (let i = 0; i < pushes; i++) { now += 0.03; step(0.03); } return [renderer.info.render.calls, renderer.info.render.triangles]; } };
