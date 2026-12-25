/* Follow, measure, warn: the same program as src/drive.py, but for the browser.
   With this, a visitor can use an own video, and the video never leaves the computer.
   tests/test_browser.py checks that both programs give the same answers. */

export const NOTICE = 0.25;      // a weaker guess than this is ignored
const START = 0.5;               // to start following something, the AI has to be this sure at least once
const LOST_AFTER = 1.2;          // seconds without seeing it, before we stop following
const SHORTEST = 0.4;            // seconds: anything shorter is a flicker and not a vehicle
const BELIEVE = 0.25;            // how sure the AI must be on average, over the whole time
const BIG = 0.6;                 // taller than this part of the picture: then it must be right in front of us ...
const BELIEVE_BIG = 0.5;         // ... and the AI has to be really sure. Our own seats and arms sometimes look like a big dark car
const TOO_FAR = 24;              // pixels: smaller things are too far away to follow

/* typical sizes in metres: how wide, how tall, how long. A bike is measured together with its rider */
export const SIZES = { auto: [1.3, 1.75, 2.7], bike: [0.75, 1.65, 2.0], car: [1.7, 1.5, 3.9], bus: [2.4, 3.0, 9.0], truck: [2.4, 2.9, 7.0], cycle: [0.6, 1.65, 1.8], person: [0.5, 1.62, 0.4], animal: [0.7, 1.4, 2.0] };

/* ---------- small helpers ---------- */
const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), sum = (list) => list.reduce((a, b) => a + b, 0);
const widthOf = (box) => box[2] - box[0], heightOf = (box) => box[3] - box[1], area = (box) => widthOf(box) * heightOf(box);
const shared = (a, b) => Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
export const overlap = (a, b) => { const both = shared(a, b); return both ? both / (area(a) + area(b) - both) : 0; };
const row = (count, make) => Array.from({ length: count }, (_, i) => make(i));
export const median = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* the value of a row of points at any place between them */
function between(places, xs, ys) {
  let k = 0;
  return places.map((x) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[xs.length - 1]) return ys[ys.length - 1];
    while (xs[k + 1] < x) k++;
    while (xs[k] > x) k--;
    return ys[k] + (ys[k + 1] - ys[k]) * (x - xs[k]) / (xs[k + 1] - xs[k]);
  });
}

/* take the shaking out of a row of numbers: every number becomes the average of its neighbours */
export function smooth(values, width) {
  const reach = Math.max(1, Math.trunc(width * 3)), weights = row(2 * reach + 1, (i) => Math.exp(-0.5 * ((i - reach) / width) ** 2)), all = sum(weights), last = values.length - 1;
  return values.map((_, i) => { let v = 0; for (let k = -reach; k <= reach; k++) v += values[clamp(i + k, 0, last)] * weights[k + reach]; return v / all; });
}

/* replace every number by the middle one of its neighbours. One wild number then does no harm */
const middle = (values, count) => { const half = count >> 1, last = values.length - 1; return values.map((_, i) => median(row(count, (k) => values[clamp(i + k - half, 0, last)]))); };

/* how fast does it change at every place? */
const change = (v) => v.map((_, i) => (i === 0 ? v[1] - v[0] : i === v.length - 1 ? v[i] - v[i - 1] : (v[i + 1] - v[i - 1]) / 2));

/* ---------- follow ---------- */
/* sometimes the AI puts two names on the same spot. Keep the one it is more sure about */
export function oneBoxEach(things) {
  const single = [];
  for (const thing of [...things].sort((a, b) => b.sure - a.sure)) if (single.every((other) => overlap(thing.box, other.box) < 0.7)) single.push(thing);
  return single;
}

/* sometimes the AI draws a small box inside a big one, with the same name. Keep the surer one */
function oneForEach(things) {
  const kept = [];
  for (const thing of [...things].sort((a, b) => b.sure - a.sure)) if (!kept.some((o) => o.name === thing.name && shared(thing.box, o.box) > 0.7 * Math.min(area(thing.box), area(o.box)))) kept.push(thing);
  return kept;
}

/* connect the boxes of all pictures. The same vehicle keeps one number, even if the AI misses it for a moment.
   pace is 1 for 24 pictures a second. With fewer pictures, everything moves further from one to the next. */
function follow(found, rate, pace, height) {
  let alive = []; const finished = [], keep = 0.8 ** (1 / pace), ahead = Math.max(1, 4 * pace);
  found.forEach((things, now) => {
    for (const one of alive) { const gap = Math.min(ahead, now - one.last); one.guess = one.box.map((side, i) => side + one.speed[i % 2] * gap); }      // where should it be now?
    const clear = things.filter((t) => t.sure >= START), weak = things.filter((t) => t.sure < START); let waiting = [...alive], fresh = [];
    for (const [group, enough] of [[clear, 0.25], [weak, 0.3]]) {            // clear boxes choose first, weak ones only help to keep a number
      const pairs = []; waiting.forEach((one, i) => group.forEach((thing, j) => pairs.push([overlap(one.guess, thing.box), i, j])));
      pairs.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
      const usedOne = new Set(), usedThing = new Set();
      for (const [agreement, i, j] of pairs) {
        if (agreement < enough || usedOne.has(i) || usedThing.has(j)) continue;
        usedOne.add(i); usedThing.add(j);
        const one = waiting[i], thing = group[j], gap = now - one.last;
        one.speed = [0, 1].map((k) => keep * one.speed[k] + (1 - keep) * ((thing.box[k] + thing.box[k + 2] - one.box[k] - one.box[k + 2]) / 2 / gap));      // how its middle moved
        one.box = thing.box; one.last = now; one.seen.set(now, thing);
      }
      waiting = waiting.filter((_, i) => !usedOne.has(i));
      if (group === clear) fresh = clear.filter((_, j) => !usedThing.has(j));
    }
    for (const thing of fresh) if (alive.every((one) => one.last !== now || overlap(thing.box, one.box) < 0.5)) alive.push({ box: thing.box, speed: [0, 0], last: now, seen: new Map([[now, thing]]) });
    finished.push(...alive.filter((one) => now - one.last > LOST_AFTER * rate)); alive = alive.filter((one) => now - one.last <= LOST_AFTER * rate);
  });
  return [...finished, ...alive].map((one) => one.seen).filter((seen) => seen.size >= SHORTEST * rate && believe(seen, height));
}

/* a white wall looks like a truck now and then, but never for long. A real truck is there in almost every picture */
const trust = (seen) => { const at = [...seen.keys()]; return sum([...seen.values()].map((t) => t.sure)) / (Math.max(...at) - Math.min(...at) + 1); };

/* is it really there? Something big has to be clearer than something small */
const believe = (seen, height) => { const big = new Map([...seen].filter(([, thing]) => heightOf(thing.box) > BIG * height)); return trust(seen) >= BELIEVE && (!big.size || trust(big) >= BELIEVE_BIG); };

/* ---------- measure ---------- */
/* In which row of the picture is the horizon? Cars are all about 1.7 m wide. How wide a car looks, and where its wheels are, gives the horizon.
   The far background tells us the same in a second way, so together they are steady.
   If we hardly see a car from behind, we take all vehicles and how tall they look. That is less exact, so we smooth it more. */
function findHorizon(found, shake, up, pace) {
  const byWidth = ({ name, sure, box }) => { const wide = widthOf(box), look = wide / heightOf(box); return name === 'car' && sure >= 0.6 && wide > 90 && look > 0.95 && look < 1.4 && [box[3] - up / SIZES.car[0] * wide, wide]; };
  const byHeight = ({ name, sure, box }) => { const tall = heightOf(box); return ['auto', 'bike', 'car', 'bus', 'truck'].includes(name) && sure >= 0.5 && tall > 40 && [box[3] - up / SIZES[name][1] * tall, tall]; };
  for (const [way, steady] of [[byWidth, 24], [byHeight, 72]]) {
    const known = [], level = [];
    found.forEach((things, i) => {
      const rows = things.map(way).filter(Boolean).sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (!rows.length) return;
      const half = sum(rows.map((r) => r[1])) / 2; let weight = 0;
      known.push(i); level.push(rows.find((r) => (weight += r[1]) >= half)[0] - shake[i][1]);          // bigger ones count more
    });
    if (known.length >= Math.max(1, found.length / 10)) return smooth(between(row(found.length, (i) => i), known, level), steady * pace).map((v, i) => v + shake[i][1]);
  }
  return null;
}

/* give one followed vehicle its name and its place on the road in every picture */
function measure(seen, everyone, horizon, ahead, lens, up, width, rate, pace) {
  const votes = {}; for (const t of seen.values()) votes[t.name] = (votes[t.name] || 0) + t.sure;
  const name = Object.keys(votes).reduce((a, b) => (votes[b] > votes[a] ? b : a)), [wide, tall, long] = SIZES[name], known = [...seen.keys()].sort((a, b) => a - b);
  const first = known[0], frames = row(known[known.length - 1] - first + 1, (i) => first + i), odd = (count) => Math.max(1, Math.round((count * pace - 1) / 2) * 2 + 1);
  const sides = [0, 1, 2, 3].map((side) => smooth(between(frames, known, known.map((k) => seen.get(k).box[side])), 1.6 * pace)), boxes = frames.map((_, i) => sides.map((s) => s[i]));
  const agree = [], free = [], logs = boxes.map((box, i) => {
    const bySize = lens * tall / Math.max(4, heightOf(box)), drop = box[3] - horizon[frames[i]], byWheels = drop > 5 ? lens * up / drop : 200;
    // if someone stands in front of its wheels, or the picture cuts it off, only one of the two ways works
    const covered = everyone.some((other) => { const o = other !== seen && other.get(frames[i])?.box; return o && o[3] > box[3] + 4 && Math.min(box[2], o[2]) - Math.max(box[0], o[0]) > 0.3 * widthOf(box) && o[1] < box[3]; }), cut = box[0] < 6 || box[2] > width - 6;
    const distance = covered ? (bySize < byWheels ? bySize : Math.sqrt(bySize * byWheels)) : cut ? byWheels : byWheels ** 0.7 * bySize ** 0.3;
    agree.push(Math.abs(Math.log(bySize / byWheels)) < 0.4); free.push(!covered && !cut);
    return Math.log(Math.min(distance, 150));
  });
  const far = smooth(middle(logs, odd(7)), rate * 0.22).map(Math.exp), side = smooth(boxes.map((box, i) => ((box[0] + box[2]) / 2 - ahead[frames[i]]) * far[i] / lens), rate * 0.18);
  // a car from behind is narrow, from the side it is long. That tells us how much it is turned
  const turned = boxes.map((box) => (name === 'car' || name === 'auto' ? Math.asin(clamp((widthOf(box) / Math.max(1, heightOf(box)) * tall - wide * 1.12) / Math.hypot(wide, long), 0, 1)) * 180 / Math.PI : 0));
  return { name, first, boxes, far, side, turn: smooth(middle(turned, odd(9)), rate * 0.3), sure: between(frames, known, known.map((k) => seen.get(k).sure)), agree, free, seen: frames.map((f) => seen.has(f)), raw: seen };
}

/* ---------- warn ---------- */
/* a vehicle comes from the side into our way, and in less than 3 seconds we would touch it */
function warningsFor(things, rate) {
  const result = [];
  things.forEach((thing, number) => {
    const { far, side } = thing; if (far.length < rate) return;
    const closer = change(far).map((v) => -v * rate), inwards = change(side.map(Math.abs)).map((v) => -v * rate); let run = 0;      // metres a second
    for (let i = 0; i < far.length; i++) {
      const left = closer[i] > 0.4 ? (far[i] - 1.5) / closer[i] : 99, off = Math.abs(side[i]);
      run = thing.seen[i] && thing.agree[i] && thing.free[i] && off < 1.7 && off > 0.3 && inwards[i] > 0.35 && left < 3 && far[i] < 20 ? run + 1 : 0;      // never warn about something we only half see
      if (run === Math.max(1, Math.trunc(rate * 0.3))) {
        const begin = i - run + 1;
        result.push({ thing: number + 1, from: thing.first + begin, to: thing.first + Math.min(far.length - 1, begin + Math.trunc(2 * rate)), side: side[begin] < 0 ? 'left' : 'right', seconds: Math.round(left * 10) / 10 });
        break;
      }
    }
  });
  return result.sort((a, b) => a.from - b.from);
}

/* the moments worth looking at: first everyone who cuts in, then whoever came closest */
export function closeCalls(drive, most = 3) {
  const list = drive.warnings.map((w) => { const t = drive.things[w.thing - 1]; return { frame: w.from, id: t.id, name: t.name, metres: t.far[w.from - t.first], side: w.side, cut: true }; }), taken = new Set(list.map((c) => c.id)), near = [], reach = Math.round(drive.rate * 0.6);
  for (const t of drive.things) {
    if (taken.has(t.id)) continue; let best = null;
    for (let i = reach; i < t.far.length - reach; i++) if (t.seen[i] === '1' && t.far[i] >= 1.5 && t.far[i] < 15 && Math.abs(t.side[i]) < 5 && (!best || t.far[i] < t.far[best]) && [...t.agree.slice(i - reach, i + reach + 1)].filter((v) => v === '1').length > reach) best = i;
    if (best !== null) near.push({ frame: t.first + best, id: t.id, name: t.name, metres: t.far[best], side: t.side[best] < 0 ? 'left' : 'right', cut: false });
  }
  return [...list, ...near.sort((a, b) => a.metres - b.metres).slice(0, Math.max(0, most - list.length))];
}

/* ---------- everything together ---------- */
/* a big person at the bottom of the picture sits in our own car */
const isOurDriver = ({ name, box }, height) => name === 'person' && box[3] > height * 0.97 && heightOf(box) > height * 0.3;

/* turn the AI's boxes into a drive: who is there, where, and when it gets dangerous.
   found: for every picture a list of { name, sure, box }. shake: how far the camera has turned, in pixels. */
export function makeDrive(found, shake, width, height, rate, settings) {
  const pace = rate > 20 ? 1 : rate / 24, up = settings.height, lens = width / 2 / Math.tan(settings.view * Math.PI / 360), all = row(found.length, (i) => i);
  const average = sum(shake.map((s) => s[1])) / shake.length, measured = findHorizon(found, shake, up, pace), horizon = (measured || shake.map((s) => s[1] - average + height * 0.45)).map((v) => v + (settings.lift || 0));
  const points = settings.ahead || { 0: width / 2 }, ahead = smooth(between(all, Object.keys(points).map(Number), Object.values(points)), 8 * pace);
  const onTheRoad = found.map((things, i) => oneForEach(things).filter((t) => t.box[3] > horizon[i] + 8 && heightOf(t.box) >= TOO_FAR * 0.6 && !isOurDriver(t, height) && area(t.box) < width * height * 0.4));
  const everyone = follow(onTheRoad, rate, pace, height), things = everyone.map((seen) => measure(seen, everyone, horizon, ahead, lens, up, width, rate, pace)).sort((a, b) => a.first - b.first || a.far[0] - b.far[0]);
  const whole = (v) => Math.round(v), flags = (list) => list.map((v) => (v ? '1' : '0')).join('');
  return {
    frames: found.length, rate, width, height, view: settings.view, up, guessed: !measured && !settings.lift, horizon: horizon.map(whole), ahead: ahead.map(whole),
    driver: found.map((list) => { const t = list.find((one) => isOurDriver(one, height)); return t ? t.box.map(whole) : null; }),
    things: things.map((t, i) => ({ id: i + 1, name: t.name, first: t.first, boxes: t.boxes.map((b) => b.map(whole)), sure: t.sure.map((v) => whole(100 * v)), far: t.far.map((v) => whole(v * 10) / 10), side: t.side.map((v) => whole(v * 100) / 100), turn: t.turn.map(whole), seen: flags(t.seen), agree: flags(t.agree), paint: colourOf(t.raw) })),
    warnings: warningsFor(things, rate)
  };
}

/* ---------- colours ---------- */
/* the paint of a vehicle: the middle colour of the moments when it was biggest. Colours come as hue 0-180, strength 0-255, light 0-255 */
function colourOf(seen) {
  const best = [...seen.values()].filter((t) => t.paint).sort((a, b) => area(b.box) - area(a.box)).slice(0, 9).map((t) => t.paint); if (!best.length) return '#cccccc';
  const clear = best.filter((p) => p[1] > 75), use = clear.length > 0.4 * best.length ? clear : best; let [hue, strong, light] = [0, 1, 2].map((k) => median(use.map((p) => p[k])));      // a colour is a better hint than the grey of a window
  strong = strong > 45 ? Math.min(255, strong * 1.3) : strong * 0.4;         // clear colours get clearer, grey stays grey
  light = Math.min(245, 30 + light * 1.2);                                   // the picture is darker than the paint really is
  const part = (n) => { const k = (n + hue / 30) % 6; return Math.round(light - light * (strong / 255) * Math.max(0, Math.min(k, 4 - k, 1))).toString(16).padStart(2, '0'); };
  return `#${part(5)}${part(3)}${part(1)}`;
}

/* ---------- fill the gaps ---------- */
/* The AI looks at some pictures only, for example 8 a second. The page wants 24 a second, so we draw a soft curve between them. */
export function stretch(drive, times) {
  if (times === 1) return drive;
  const curve = (v, digits = 0) => { const n = v.length, scale = 10 ** digits; return row((n - 1) * times + 1, (i) => {
    const k = Math.min(n - 2, Math.floor(i / times)), t = i / times - k; if (n === 1) return v[0];
    const a = v[Math.max(0, k - 1)], b = v[k], c = v[k + 1], d = v[Math.min(n - 1, k + 2)];
    return Math.round((b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))) * scale) / scale; }); };
  const near = (v) => row((v.length - 1) * times + 1, (i) => v[Math.round(i / times)]);
  return { ...drive, frames: (drive.frames - 1) * times + 1, rate: drive.rate * times, horizon: curve(drive.horizon), ahead: curve(drive.ahead), driver: near(drive.driver),
    things: drive.things.map((t) => { const sides = [0, 1, 2, 3].map((s) => curve(t.boxes.map((b) => b[s]))); return { ...t, first: t.first * times, boxes: sides[0].map((_, i) => sides.map((s) => s[i])), sure: curve(t.sure).map((v) => clamp(v, 0, 100)), far: curve(t.far, 1).map((v) => Math.max(0.5, v)), side: curve(t.side, 2), turn: curve(t.turn).map((v) => Math.max(0, v)), seen: near([...t.seen]).join(''), agree: near([...t.agree]).join('') }; }),
    warnings: drive.warnings.map((w) => ({ ...w, from: w.from * times, to: w.to * times })) };
}
