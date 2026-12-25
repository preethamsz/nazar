/* Use your own video. The visitor chooses a clip, the AI looks at it right here in the browser, and the cockpit plays the result.
   The clip never leaves this computer: we only read it from the disk, picture by picture. */
import * as THREE from './lib/three.js';
import { makeDrive, stretch } from './drive.js';
import { COLOURS } from './kit.js';
import { clamp } from './world.js';

const $ = (id) => document.getElementById(id), LONGEST = 20, RATE = 24;         // we take 20 seconds of a video, and the page plays 24 pictures a second
export const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/* move a video to one moment, and wait until the picture is really there */
const jump = (film, time) => new Promise((done, fail) => {
  if (Math.abs(film.currentTime - time) < 1e-4 && film.readyState > 1) return done();
  const late = setTimeout(done, 4000); film.onseeked = () => { clearTimeout(late); done(); }; film.onerror = () => { clearTimeout(late); fail(new Error('The video stopped working')); }; film.currentTime = time;
});

export class Own {
  constructor(stage, cockpit) {
    this.stage = stage; this.cockpit = cockpit; this.box = $('own'); this.step = 'ask'; this.asked = new Map(); this.from = 0; this.shown = null;
    this.camera = { height: 1.3, view: 62, straight: 0, lift: 0 };
    this.film = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto', loop: false }); this.film.setAttribute('aria-hidden', 'true'); this.film.className = 'hiddenfilm'; document.body.append(this.film);
    this.picture = new THREE.VideoTexture(this.film); this.picture.colorSpace = THREE.SRGBColorSpace; this.picture.generateMipmaps = false; this.picture.minFilter = THREE.LinearFilter;
    $('file').onchange = (e) => { this.take(e.target.files[0]); e.target.value = ''; };
    this.box.onclick = (e) => { const what = e.target.closest('[data-do]')?.dataset.do; if (what === 'choose') $('file').click(); if (what === 'start') this.start(); if (what === 'stop') this.halt = true; };
    $('part').oninput = () => { this.from = +$('part').value; this.tellPart(); jump(this.film, this.from).catch(() => {}); };
    for (const id of ['high', 'lens', 'straight', 'lift']) $(id).oninput = () => this.tune();
    // drop a video anywhere on the page
    addEventListener('dragover', (e) => { if ([...e.dataTransfer.items].some((i) => i.kind === 'file')) { e.preventDefault(); document.body.classList.add('dropping'); } });
    addEventListener('dragleave', (e) => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
    addEventListener('drop', (e) => { document.body.classList.remove('dropping'); const file = e.dataTransfer.files[0]; if (!file) return; e.preventDefault(); this.cockpit.choose('own'); $('cockpit').scrollIntoView(); this.take(file); });
  }

  go(step) { this.step = step; this.box.dataset.step = step; this.box.hidden = step === 'done'; this.cockpit.desk.dataset.own = step; this.cockpit.resize(); }
  oops(words) { $('oops').textContent = words; this.go('oops'); }

  /* ---------- the AI in its own thread ---------- */
  ask(job, more = {}, give = []) { return new Promise((done, fail) => { const id = Math.random(); this.asked.set(id, [done, fail]); this.brain.postMessage({ id, job, ...more }, give); }); }

  /* start loading the AI as soon as somebody is interested, so it's ready when they need it */
  wake() {
    if (this.waking) return this.waking; const ai = this.stage.facts.brains?.at(-1); if (!ai) return this.waking = Promise.reject(new Error('There is no AI for the browser yet'));
    this.brain = new Worker('brain.js', { type: 'module' });
    this.brain.onmessage = ({ data }) => { if (data.part !== undefined) { this.loaded = data; this.tellWork(); return; } const [done, fail] = this.asked.get(data.id); this.asked.delete(data.id); data.error ? fail(Object.assign(new Error(data.error), { chip: true })) : done(data.answer); };
    this.brain.onerror = (e) => { for (const [, fail] of this.asked.values()) fail(Object.assign(new Error(e.message || 'The AI stopped'), { chip: true })); this.asked.clear(); };
    const here = ai.here && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);         // are the AI's files in the folder? They are too big for GitHub, so online they come from their home
    this.waking = this.ask('wake', { folder: ai.home && !here ? ai.home : `ai/${ai.name}`, about: ai, safe: this.safe }).then((how) => { this.how = how; this.tellWork(); return how; });
    this.waking.catch(() => { this.waking = null; this.brain?.terminate(); }); return this.waking;
  }

  /* ---------- a video was chosen ---------- */
  async take(file) {
    if (!file) return; this.halt = true; await this.busy; this.wake().catch(() => {}); if (this.address) URL.revokeObjectURL(this.address);
    const film = this.film; this.drive = null; this.name = file.name; this.address = URL.createObjectURL(file); film.src = this.address;
    const opened = await new Promise((done) => { film.onloadeddata = () => done(true); film.onerror = () => done(false); setTimeout(() => done(film.readyState > 1), 15000); });
    if (!opened || !film.videoWidth) return this.oops('Your browser can’t open this video. Videos saved as MP4 (H.264) work best. On an iPhone, choose “Most compatible” in the camera settings.');
    if (!Number.isFinite(film.duration)) await jump(film, 1e7).catch(() => {});                          // some recordings don't know how long they are until somebody looks
    if (film.duration < 1.5) return this.oops('This video is too short. Two seconds is the least.');
    // a video that was filmed upright shows much sky and road. We take the part in the middle
    const w = film.videoWidth, h = film.videoHeight, tall = w / h < 1.2 ? w * 0.75 : h; this.cut = [0, Math.round((h - tall) * 0.5), w, Math.round(tall)];
    this.wide = Math.min(1280, Math.round(720 * w / tall / 2) * 2); this.tall = Math.round(this.wide * tall / w / 2) * 2; this.camera.view = tall < h ? 40 : 62; this.camera.straight = this.camera.lift = 0; $('lens').value = this.camera.view; $('straight').value = $('lift').value = 0; this.tuneWords();
    this.from = 0; this.long = Math.min(LONGEST, film.duration - 0.05); this.sheets = Array.from({ length: 4 }, () => Object.assign(document.createElement('canvas'), { width: this.wide, height: this.tall })); this.seen = null;
    if (film.duration > LONGEST + 1) { $('part').max = Math.max(0, film.duration - LONGEST).toFixed(1); $('part').value = 0; this.tellPart(); await jump(film, 0.01); this.go('part'); } else this.start();
  }
  tellPart() { $('partwords').textContent = `${clock(this.from)} to ${clock(this.from + this.long)}`; $('part').setAttribute('aria-valuetext', $('partwords').textContent); }

  /* ---------- look at every picture ---------- */
  start() { this.halt = false; this.busy = this.work().catch((error) => this.again(error)).catch((error) => { console.error(error); this.oops(`That didn’t work. ${error.message}.`); }).finally(() => { this.busy = null; }); return this.busy; }

  /* the graphics chip stopped in the middle of the work: start again on the processor. It's slower, but it always works */
  again(error) {
    if (!error.chip || this.how?.how !== 'graphics') throw error; console.warn('Nazar: the graphics chip stopped, so the processor takes over.', error.message);
    this.brain.terminate(); this.asked.clear(); this.brain = this.waking = this.how = this.loaded = null; this.safe = true; return this.halt ? this.back() : this.work();
  }
  back() { this.go(this.film.duration > LONGEST + 1 ? 'part' : 'ask'); }

  async work() {
    this.found = []; this.shake = []; this.seen = null; this.count = this.total = this.done = this.began = 0; this.drive = null; this.go('work'); this.tellWork(); this.cockpit.fresh(); const { ms } = await this.wake(); await this.ask('fresh');
    const every = this.every = ms < 90 ? 2 : ms < 260 ? 3 : 4, rate = RATE / every; this.count = Math.floor(this.long * rate) + 1; this.total = (this.count - 1) * every + 1; this.began = performance.now(); let turned = [0, 0], fresh = 0;
    const waiting = []; const read = async (n) => { const { things, moved } = await waiting.shift(); turned = [turned[0] + moved[0], turned[1] + moved[1]]; this.found[n] = things; this.shake[n] = turned; this.done = n + 1; this.seen = { sheet: this.sheets[n % 4], things }; this.tellWork(); if (performance.now() - fresh > 900 && n > rate) { fresh = performance.now(); this.build(); } };
    let next = 0;
    for (let n = 0; n < this.count && !this.halt; n++) {
      await jump(this.film, this.from + n / rate + 0.004);
      const sheet = this.sheets[n % 4], g = sheet.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(this.film, ...this.cut, 0, 0, this.wide, this.tall);
      const picture = await createImageBitmap(sheet); const answer = this.ask('look', { picture, seconds: 1 / rate }, [picture]); answer.catch(() => {}); waiting.push(answer);
      if (waiting.length > 2) await read(next++);                                                        // the next picture is read from the disk while the AI looks at this one
    }
    while (waiting.length) await read(next++);
    if (this.found.length < rate) { if (this.halt) return this.back(); throw new Error('The video has too few pictures'); }
    this.long = (this.found.length - 1) / rate; this.build(); this.seen = null; await jump(this.film, this.from); this.stage.stopped = false; this.go('done'); this.cockpit.own();
  }

  share() { if (!this.cut) return [0, 0, 1, 1]; const [x, y, w, h] = this.cut, W = this.film.videoWidth || 1, H = this.film.videoHeight || 1; return [x / W, y / H, w / W, h / H]; }      // the part of the film that we use, from 0 to 1
  settings() { const { height, view, straight, lift } = this.camera; return { height, view, lift: -this.tall * lift / 100, ahead: { 0: this.wide * (0.5 + straight / 100) } }; }
  empty() { return { frames: 1, rate: RATE, width: this.wide, height: this.tall, view: this.camera.view, up: this.camera.height, horizon: [this.tall * 0.45], ahead: [this.wide / 2], driver: [null], things: [], warnings: [] }; }

  /* boxes -> a drive for the cockpit. This is quick, so we can do it again and again while the AI is still looking */
  build() {
    this.drive = stretch(makeDrive(this.found, this.shake, this.wide, this.tall, RATE / this.every, this.settings()), this.every);
    this.cockpit.fresh();
  }
  tune() {
    this.camera = { height: +$('high').value, view: +$('lens').value, straight: +$('straight').value, lift: +$('lift').value }; this.tuneWords();
    clearTimeout(this.later); this.later = setTimeout(() => { if (this.found?.length && this.step === 'done') this.build(); }, 60);
  }
  tuneWords() {
    const { lift } = this.camera; $('liftwords').textContent = lift ? `${Math.abs(lift)}% ${lift > 0 ? 'up' : 'down'}` : 'measured'; $('highwords').textContent = `${this.camera.height.toFixed(1)} m`; $('lenswords').textContent = `${this.camera.view}°`; $('straightwords').textContent = this.camera.straight ? `${Math.abs(this.camera.straight)}% ${this.camera.straight < 0 ? 'left' : 'right'}` : 'middle';
  }

  /* ---------- tell people what is going on ---------- */
  tellWork() {
    if (this.step !== 'work') return; const { how, loaded, done, count } = this, part = how ? done / Math.max(1, count) : 0; this.box.style.setProperty('--part', how ? part : (loaded?.part || 0));
    $('workhead').textContent = how ? 'Nazar is looking' : 'Waking up the AI';
    const left = done > 5 ? (performance.now() - this.began) / done * (count - done) / 1000 : 0, time = !left ? '' : left > 55 ? `, about ${Math.ceil(left / 60)} minute${left > 60 ? 's' : ''} left` : `, about ${Math.max(5, Math.ceil(left / 5) * 5)} seconds left`;
    $('workwords').textContent = !how ? (loaded?.part < 1 ? `${Math.round(loaded.part * loaded.size / 1e6)} of ${Math.round(loaded.size / 1e6)} MB. You only wait for this once.` : 'This takes about ten seconds.') : count ? `Picture ${done} of ${count}${time}` : 'One moment.';
    $('worktip').textContent = !how ? '' : how.how === 'graphics' ? 'It runs on your own graphics chip. Your video stays here.' : 'It runs on your own processor, so it takes a little longer. Your video stays here.';
  }

  /* while the AI is looking: show the picture it has just seen, with its boxes */
  draw(g, k, ox, oy, sharp) {
    const { seen, film } = this; if (this.step === 'ask' || this.step === 'oops') return;
    if (!seen) { if (film.readyState > 1) g.drawImage(film, ...this.cut, ox, oy, this.wide * k, this.tall * k); return; }
    g.drawImage(seen.sheet, ox, oy, this.wide * k, this.tall * k);
    for (const { name, sure, box } of seen.things) { if (sure < 0.4) continue; const [l, t, r, b] = box; g.globalAlpha = clamp((sure - 0.25) * 2.4, 0.3, 1); g.strokeStyle = COLOURS[name]; g.lineWidth = (r - l < 60 ? 2 : 3) * sharp; g.strokeRect(l * k + ox, t * k + oy, (r - l) * k, (b - t) * k); } g.globalAlpha = 1;
  }
}
