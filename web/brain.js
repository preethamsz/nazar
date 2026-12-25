/* The AI at work. It runs in its own thread, so the page never stops while it is thinking.
   On a computer with a good graphics chip it uses that one. On all others it uses the processor.
   The pictures stay on this computer: this file only fetches the AI itself. */
import { NOTICE, oneBoxEach, overlap, median } from './drive.js';
import { Shake } from './shake.js';

const ENGINE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';       // ONNX Runtime from Microsoft runs an AI inside a browser
const SEE = 384, MEAN = [0.485, 0.456, 0.406], SPREAD = [0.229, 0.224, 0.225];     // the AI always looks at 384 x 384 dots
let ort, session, names, shake = new Shake(), sheet, input = new Float32Array(3 * SEE * SEE);

/* get the file of the AI, tell the page how far we are, and keep it for the next visit */
async function fetchAI(address, tell) {
  const box = await caches.open('nazar').catch(() => null), kept = await box?.match(address); if (kept) return kept.arrayBuffer();
  const answer = await fetch(address); if (!answer.ok) throw new Error(`The AI file could not be loaded (${answer.status})`);
  const size = +answer.headers.get('Content-Length') || 5e7, parts = [], reader = answer.body.getReader(); let have = 0;
  for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); have += value.length; tell(Math.min(1, have / size), size); }
  const file = new Blob(parts); await box?.keys().then((old) => Promise.all(old.map((one) => box.delete(one)))).then(() => box.put(address, new Response(file))).catch(() => {});
  return file.arrayBuffer();
}

/* a chip that is stuck never says so. This is how long we wait for it, in seconds */
const soon = (work, seconds) => { let late; return Promise.race([work, new Promise((_, fail) => { late = setTimeout(() => fail(new Error(`No answer in ${seconds} seconds`)), seconds * 1000); })]).finally(() => clearTimeout(late)); };

async function wake({ folder, about, safe }) {
  if (session?.how) return { how: session.how, ms: session.ms };
  names = about.names; const chip = safe ? null : await self.navigator.gpu?.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null), tell = (part, size) => postMessage({ part, size });
  for (const how of chip?.features.has('shader-f16') ? ['graphics', 'processor'] : ['processor']) {
    try {
      const kind = how === 'graphics' ? 'webgpu' : 'wasm'; ort = await import(`${ENGINE}ort.${kind}.min.mjs`);
      ort.env.wasm.wasmPaths = ENGINE; ort.env.logLevel = 'error'; ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.max(1, Math.min(6, Math.ceil(navigator.hardwareConcurrency / 2))) : 1;
      session = await ort.InferenceSession.create(await fetchAI(`${folder}/${how}.onnx?${about.made}`, tell), { executionProviders: [kind] });
      // Some chips calculate wrong. So we first look at a picture for which we know the answers. The first look is always slow, the others tell us the speed.
      const { picture, answers } = about.test, test = await (await fetch(picture)).blob(), times = []; let said;
      for (let i = 0; i < 4; i++) { const start = performance.now(); said = (await soon(look({ picture: await createImageBitmap(test), seconds: 1 }), 60)).things; times.push(performance.now() - start); }
      const right = answers.filter(([name, box]) => said.some((t) => t.name === name && overlap(t.box, box) > 0.6)).length; if (right < 0.8 * answers.length) throw new Error(`Only ${right} of ${answers.length} answers were right`);
      Object.assign(session, { how, ms: median(times.slice(1)) }); return { how, ms: session.ms };
    } catch (error) { session = null; console.warn(`Nazar: the ${how} way did not work.`, error?.message || error); if (how === 'processor') throw error; }
  }
}

/* make the picture small in exactly the same way as in training, or the AI becomes less sure */
function shrink(px, w, h) {
  for (let j = 0; j < SEE; j++) {
    const sy = Math.max(0, (j + 0.5) * h / SEE - 0.5), y0 = Math.min(h - 1, Math.floor(sy)), y1 = Math.min(h - 1, y0 + 1), dy = sy - y0;
    for (let i = 0; i < SEE; i++) {
      const sx = Math.max(0, (i + 0.5) * w / SEE - 0.5), x0 = Math.min(w - 1, Math.floor(sx)), x1 = Math.min(w - 1, x0 + 1), dx = sx - x0, a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, d = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) input[(k * SEE + j) * SEE + i] = (((1 - dy) * ((1 - dx) * px[a + k] + dx * px[b + k]) + dy * ((1 - dx) * px[c + k] + dx * px[d + k])) / 255 - MEAN[k]) / SPREAD[k];
    }
  }
}

/* a grey picture of half the size, to see how the camera moves */
function greyOf(px, w, h) {
  const W = w >> 1, H = h >> 1, grey = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let v = 0; for (const i of [(2 * y * w + 2 * x) * 4, (2 * y * w + 2 * x + 1) * 4, ((2 * y + 1) * w + 2 * x) * 4, ((2 * y + 1) * w + 2 * x + 1) * 4]) v += 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]; grey[y * W + x] = v / 4; }
  return [grey, W, H];
}

/* where to look for the colour, as parts of the box: left, top, right, bottom. For a bike we take the rider's shirt */
const PAINT = { car: [0.2, 0.5, 0.8, 0.72], bus: [0.1, 0.47, 0.9, 0.63], truck: [0.2, 0.35, 0.8, 0.65], auto: [0.2, 0.5, 0.8, 0.75], bike: [0.32, 0.22, 0.68, 0.42], cycle: [0.32, 0.22, 0.68, 0.42], person: [0.3, 0.25, 0.7, 0.5] };
function paintOf(px, w, h, name, [left, top, right, bottom]) {
  const [a, b, c, d] = PAINT[name] || [0.25, 0.3, 0.75, 0.7], x0 = Math.max(0, Math.trunc(left + a * (right - left))), x1 = Math.min(w, Math.trunc(left + c * (right - left))), y0 = Math.max(0, Math.trunc(top + b * (bottom - top))), y1 = Math.min(h, Math.trunc(top + d * (bottom - top)));
  const step = Math.max(1, Math.round(Math.sqrt(Math.max(0, (x1 - x0) * (y1 - y0)) / 300))), dots = [];
  for (let y = y0; y < y1; y += step) for (let x = x0; x < x1; x += step) {
    const i = (y * w + x) * 4, [r, g, u] = [px[i], px[i + 1], px[i + 2]], high = Math.max(r, g, u), wide = high - Math.min(r, g, u), hue = !wide ? 0 : high === r ? ((g - u) / wide + 6) % 6 : high === g ? (u - r) / wide + 2 : (r - g) / wide + 4;
    dots.push([hue * 30, high ? 255 * wide / high : 0, high]);
  }
  if (!dots.length) return null; const clear = dots.filter((p) => p[1] > 75 && p[2] > 60), use = clear.length > 0.3 * dots.length ? clear : dots;        // if a good part is really coloured, that is the paint
  return [0, 1, 2].map((k) => median(use.map((p) => p[k])));
}

/* look at one picture. Gives everything the AI sees, and how far the camera has turned since the last one */
async function look({ picture, seconds }) {
  const { width: w, height: h } = picture; if (sheet?.canvas.width !== w || sheet.canvas.height !== h) sheet = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true });
  sheet.drawImage(picture, 0, 0); picture.close(); const px = sheet.getImageData(0, 0, w, h).data; shrink(px, w, h);
  const thinking = session.run({ input: new ort.Tensor('float32', input, [1, 3, SEE, SEE]) }), moved = shake.next(...greyOf(px, w, h), seconds), answer = await thinking;      // while the chip is thinking, the processor looks at the shaking
  const places = answer.dets.data, sure = answer.labels.data, kinds = sure.length / 300, things = [];
  for (let q = 0; q < 300; q++) for (let k = 0; k < names.length; k++) {
    const p = 1 / (1 + Math.exp(-sure[q * kinds + k])); if (p < NOTICE) continue;
    const [x, y, wide, tall] = places.subarray(q * 4, q * 4 + 4); things.push({ name: names[k], sure: p, box: [(x - wide / 2) * w, (y - tall / 2) * h, (x + wide / 2) * w, (y + tall / 2) * h] });
  }
  for (const thing of oneBoxEach(things)) thing.paint = paintOf(px, w, h, thing.name, thing.box);
  return { things: oneBoxEach(things), moved: moved.map((v) => v * 2) };
}

const jobs = { wake, look, fresh: () => { shake = new Shake(); return {}; } };
/* One job after the other. The page sends the next pictures early, but a graphics chip gets stuck for ever when it has to start on a picture before the last one is finished */
let line = Promise.resolve();
const work = async ({ id, job, ...more }) => { try { const answer = jobs[job](more); postMessage({ id, answer: await (job === 'look' && session?.how === 'graphics' ? soon(answer, 20) : answer) }); } catch (error) { postMessage({ id, error: error?.message || String(error) }); } };
onmessage = ({ data }) => { line = line.then(() => work(data)); };
