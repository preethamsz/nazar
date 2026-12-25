/* How much did the camera turn from one picture to the next?
   Houses and trees far away only move in the picture when the camera itself turns. So we pick clear corners in the far background,
   find the same corners in the next picture, and see how far they moved. The method is from Lucas and Kanade, 1981. */

const HALF = 9, SIDE = 2 * HALF + 1, SPOT = SIDE * SIDE;        // a small square of 19 x 19 pixels around every corner

/* the same picture in four sizes. On the small ones we find big moves, on the large ones we make them exact */
function sizes(grey, w, h) {
  const list = [{ grey: Float32Array.from(grey), w, h }];
  while (list.length < 4) {
    const { grey: from, w: W, h: H } = list.at(-1), nw = W >> 1, nh = H >> 1, half = new Float32Array(nw * H), to = new Float32Array(nw * nh), cut = (v, top) => (v < 0 ? 0 : v > top ? top : v);
    for (let y = 0; y < H; y++) for (let x = 0; x < nw; x++) { const c = 2 * x, r = y * W; half[y * nw + x] = (from[r + cut(c - 2, W - 1)] + from[r + cut(c + 2, W - 1)] + 4 * (from[r + cut(c - 1, W - 1)] + from[r + cut(c + 1, W - 1)]) + 6 * from[r + c]) / 16; }
    for (let y = 0; y < nh; y++) { const c = 2 * y, a = cut(c - 2, H - 1) * nw, b = cut(c - 1, H - 1) * nw, m = c * nw, d = cut(c + 1, H - 1) * nw, e = cut(c + 2, H - 1) * nw; for (let x = 0; x < nw; x++) to[y * nw + x] = (half[a + x] + half[e + x] + 4 * (half[b + x] + half[d + x]) + 6 * half[m + x]) / 16; }
    list.push({ grey: to, w: nw, h: nh });
  }
  return list;
}

/* clear corners in the far background: places where the picture changes in both directions */
function corners(grey, w, h, most) {
  const top = Math.trunc(h * 0.18), end = Math.trunc(h * 0.5), xx = new Float32Array(w * h), yy = new Float32Array(w * h), xy = new Float32Array(w * h), good = new Float32Array(w * h);
  for (let y = top - 1; y <= end; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x, a = grey[i - w - 1], b = grey[i - w], c = grey[i - w + 1], d = grey[i - 1], e = grey[i + 1], f = grey[i + w - 1], g = grey[i + w], k = grey[i + w + 1], gx = c + 2 * e + k - a - 2 * d - f, gy = f + 2 * g + k - a - 2 * b - c;
    xx[i] = gx * gx; yy[i] = gy * gy; xy[i] = gx * gy;
  }
  const around = (v, i) => v[i - w - 1] + v[i - w] + v[i - w + 1] + v[i - 1] + v[i] + v[i + 1] + v[i + w - 1] + v[i + w] + v[i + w + 1]; let best = 0;
  for (let y = top; y < end; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x; if (grey[i] < 45) continue; const a = around(xx, i), c = around(yy, i), b = around(xy, i); good[i] = (a + c) / 2 - Math.sqrt(((a - c) / 2) ** 2 + b * b); if (good[i] > best) best = good[i]; }      // dark parts belong to the inside of our car
  const list = []; for (let y = top; y < end; y++) for (let x = 2; x < w - 2; x++) { const i = y * w + x, v = good[i]; if (v > best * 0.01 && v >= good[i - 1] && v >= good[i + 1] && v >= good[i - w] && v >= good[i + w] && v >= good[i - w - 1] && v >= good[i - w + 1] && v >= good[i + w - 1] && v >= good[i + w + 1]) list.push([v, x, y]); }
  list.sort((a, b) => b[0] - a[0]);
  const kept = []; for (const [, x, y] of list) { if (kept.length >= most) break; if (kept.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= 49)) kept.push([x, y]); }
  return kept;
}

const old = new Float32Array(SPOT), dx = new Float32Array(SPOT), dy = new Float32Array(SPOT);

/* where is this corner in the next picture? Gives how far it moved, or null if we can't tell */
function search(before, after, x, y) {
  let mx = 0, my = 0;
  for (let size = before.length - 1; size >= 0; size--) {
    const { grey: A, w, h } = before[size], B = after[size].grey, px = x / 2 ** size, py = y / 2 ** size; mx *= 2; my *= 2;
    if (px < HALF + 2 || py < HALF + 2 || px >= w - HALF - 3 || py >= h - HALF - 3) { if (size) continue; return null; }
    const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy, p = (1 - fx) * (1 - fy), q = fx * (1 - fy), r = (1 - fx) * fy, s = fx * fy; let xx = 0, yy = 0, xy = 0, n = 0;
    for (let v = -HALF; v <= HALF; v++) for (let u = -HALF, i = (iy + v) * w + ix - HALF; u <= HALF; u++, i++, n++) {
      old[n] = p * A[i] + q * A[i + 1] + r * A[i + w] + s * A[i + w + 1];
      const gx = (p * (A[i + 1] - A[i - 1]) + q * (A[i + 2] - A[i]) + r * (A[i + w + 1] - A[i + w - 1]) + s * (A[i + w + 2] - A[i + w])) / 2, gy = (p * (A[i + w] - A[i - w]) + q * (A[i + w + 1] - A[i - w + 1]) + r * (A[i + 2 * w] - A[i]) + s * (A[i + 2 * w + 1] - A[i + 1])) / 2;
      dx[n] = gx; dy[n] = gy; xx += gx * gx; yy += gy * gy; xy += gx * gy;
    }
    const det = xx * yy - xy * xy; if (((xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy)) / SPOT < 0.12) { if (size) continue; return null; }
    for (let turn = 0; turn < 12; turn++) {
      const tx = px + mx, ty = py + my, jx = Math.floor(tx), jy = Math.floor(ty); if (jx < HALF || jy < HALF || jx >= w - HALF - 1 || jy >= h - HALF - 1) return null;
      const gx = tx - jx, gy = ty - jy, a = (1 - gx) * (1 - gy), b = gx * (1 - gy), c = (1 - gx) * gy, d = gx * gy; let bx = 0, by = 0, m = 0;
      for (let v = -HALF; v <= HALF; v++) for (let u = -HALF, i = (jy + v) * w + jx - HALF; u <= HALF; u++, i++, m++) { const off = old[m] - (a * B[i] + b * B[i + 1] + c * B[i + w] + d * B[i + w + 1]); bx += off * dx[m]; by += off * dy[m]; }
      const sx = (yy * bx - xy * by) / det, sy = (xx * by - xy * bx) / det; mx += sx; my += sy; if (sx * sx + sy * sy < 0.0004) break;
    }
  }
  return [mx, my];
}

export class Shake {
  constructor() { this.before = null; }

  /* give it one picture after the other, as grey values. It answers how many pixels the far background has moved */
  next(grey, w, h, seconds = 1 / 24) {
    const now = sizes(grey, w, h), before = this.before; this.before = now; if (!before) return [0, 0];
    const steps = corners(before[0].grey, w, h, 130).map(([x, y]) => search(before, now, x, y)).filter(Boolean); if (steps.length < 8) return [0, 0];
    const near = 0.6 * Math.max(1, seconds * 24) ** 0.6; let best = [];                        // the biggest group that moves together
    for (const [x, y] of steps) { const group = steps.filter(([a, b]) => Math.abs(a - x) < near && Math.abs(b - y) < near); if (group.length > best.length) best = group; }
    return [0, 1].map((k) => best.reduce((all, step) => all + step[k], 0) / best.length);
  }
}
