/* Every vehicle on an Indian road, built from code. Metres everywhere, and every vehicle looks towards -z. */
import * as THREE from './lib/three.js';

export const COLOURS = { auto: '#ffc81f', bike: '#ff62c0', car: '#4db8ff', bus: '#ff4d3d', truck: '#e08a3c', cycle: '#6fdc5a', person: '#ffffff', animal: '#b08bff' };
export const YELLOW = 0xffbe0b, INK = 0x1c1a15;

/* ---------- materials: one of each colour, shared by all vehicles ---------- */
const made = new Map();
export function paint(colour, { rough = 0.42, metal = 0, glow = 0 } = {}) {
  const key = `${colour}|${rough}|${metal}|${glow}`;
  if (!made.has(key)) made.set(key, new THREE.MeshStandardMaterial({ color: colour, roughness: rough, metalness: metal, emissive: glow ? colour : 0, emissiveIntensity: glow }));
  return made.get(key);
}
const black = () => paint(0x17150f, { rough: 0.72 }), tyre = () => paint(0x121110, { rough: 0.92 }), chrome = () => paint(0xd8d6cf, { rough: 0.22, metal: 0.9 });
const glass = () => paint(0x1d2a30, { rough: 0.08, metal: 0.55 }), stop = () => paint(0xe0281b, { rough: 0.3, glow: 0.55 }), lamp = () => paint(0xfff3cf, { rough: 0.2, glow: 0.5 });
const skin = () => paint(0x8a5a3c, { rough: 0.7 });

/* ---------- shapes ---------- */
/* A body made of slices, from front to back. One slice: [z, bottom, top, half width below, half width above, roundness 0..1] */
export function slices(list, around = 28) {
  const at = [], index = [], n = list.length;
  for (const [z, low, high, below, above = below, round = 0.3] of list)
    for (let i = 0; i < around; i++) {
      const a = (i / around) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const x = Math.sign(c) * Math.abs(c) ** round, t = (Math.sign(s) * Math.abs(s) ** round + 1) / 2;
      at.push(x * (below + (above - below) * t), low + (high - low) * t, z);
    }
  for (let k = 0; k < n - 1; k++) for (let i = 0; i < around; i++) {
    const a = k * around + i, b = k * around + ((i + 1) % around);
    index.push(a, b, a + around, b, b + around, a + around);
  }
  for (const [k, turn] of [[0, 0], [n - 1, 1]]) {
    const middle = at.length / 3, [z, low, high] = list[k];
    at.push(0, (low + high) / 2, z);
    for (let i = 0; i < around; i++) {
      const a = k * around + i, b = k * around + ((i + 1) % around);
      turn ? index.push(middle, a, b) : index.push(middle, b, a);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  shape.setIndex(index);
  const creased = THREE.toCreasedNormals(shape, 0.62);
  shape.dispose();
  return creased;
}

export class Build extends THREE.Group {
  add_(shape, material, x = 0, y = 0, z = 0, turn) {
    const part = new THREE.Mesh(shape, material);
    part.position.set(x, y, z);
    if (turn) part.rotation.set(...turn);
    part.castShadow = part.receiveShadow = true;
    this.add(part);
    return part;
  }
  body(list, material, around) { return this.add_(slices(list, around), material); }
  box(w, h, l, material, x, y, z, turn, round = 0.03) {
    const r = Math.min(round, w / 2.2, h / 2.2, l / 2.2);
    return this.add_(slices([[-l / 2, -h / 2 + r, h / 2 - r, w / 2 - r, w / 2 - r, 0.18], [-l / 2 + r, -h / 2, h / 2, w / 2, w / 2, 0.18], [l / 2 - r, -h / 2, h / 2, w / 2, w / 2, 0.18], [l / 2, -h / 2 + r, h / 2 - r, w / 2 - r, w / 2 - r, 0.18]], 16), material, x, y, z, turn);
  }
  rod(from, to, r, material, r2 = r) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), way = b.clone().sub(a);
    const part = this.add_(new THREE.CylinderGeometry(r2, r, way.length(), 10), material, ...a.clone().add(b).multiplyScalar(0.5).toArray());
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    return part;
  }
  limb(from, to, r, material) {
    const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), way = b.clone().sub(a);
    const part = this.add_(new THREE.CapsuleGeometry(r, way.length(), 4, 10), material, ...a.clone().add(b).multiplyScalar(0.5).toArray());
    part.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize());
    return part;
  }
  ball(r, material, x, y, z, stretch) {
    const part = this.add_(new THREE.SphereGeometry(r, 20, 14), material, x, y, z);
    if (stretch) part.scale.set(...stretch);
    return part;
  }
  wheel(r, w, x, y, z, hub = 0xb9b6ac) {
    const roll = new THREE.Group();
    roll.position.set(x, y, z);
    const outside = new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 26), tyre()), inside = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w * 1.06, 18), paint(hub, { rough: 0.35, metal: 0.6 }));
    const middle = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, w * 1.14, 10), paint(0x55524a, { rough: 0.5, metal: 0.5 }));
    for (const part of [outside, inside, middle]) { part.rotation.z = Math.PI / 2; part.castShadow = true; roll.add(part); }
    (this.wheels ||= []).push(roll);
    this.add(roll);
    return roll;
  }
  sign(w, h, draw, x, y, z, turn = [0, 0, 0], sharp = 256) {
    const canvas = document.createElement('canvas');
    canvas.width = sharp; canvas.height = Math.round((sharp * h) / w);
    const picture = new THREE.CanvasTexture(canvas);
    picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 4;
    const again = () => { const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); draw(g, canvas.width, canvas.height); picture.needsUpdate = true; };
    again();
    lettered.push(again);
    const part = this.add_(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: picture, roughness: 0.5, transparent: true }), x, y, z, turn);
    part.castShadow = false;
    return part;
  }
}
/* signs are drawn again when the fonts have loaded */
export const lettered = [];
export const drawLetters = () => lettered.forEach((again) => again());

export function eye(g, x, y, w, looking = 0, white = '#fff') {
  g.save(); g.translate(x, y);
  g.beginPath(); g.moveTo(-w, 0); g.quadraticCurveTo(0, -w * 1.05, w, 0); g.quadraticCurveTo(0, w * 1.05, -w, 0); g.closePath();
  g.fillStyle = white; g.fill(); g.lineWidth = w * 0.13; g.strokeStyle = '#1c1a15'; g.lineJoin = 'round'; g.stroke(); g.clip();
  g.fillStyle = '#0a7f8a'; g.beginPath(); g.arc(looking * w * 0.3, 0, w * 0.47, 0, 7); g.fill();
  g.fillStyle = '#1c1a15'; g.beginPath(); g.arc(looking * w * 0.3, 0, w * 0.25, 0, 7); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(looking * w * 0.3 + w * 0.12, -w * 0.13, w * 0.09, 0, 7); g.fill();
  g.restore();
}
const plate = (text, back = '#f7f7f2') => (g, w, h) => {
  g.fillStyle = back; g.fillRect(0, 0, w, h); g.strokeStyle = '#1c1a15'; g.lineWidth = h * 0.06; g.strokeRect(2, 2, w - 4, h - 4);
  g.fillStyle = '#1c1a15'; g.font = `700 ${h * 0.6}px "Anek Latin", sans-serif`; g.textAlign = 'center'; g.fillText(text, w / 2, h * 0.71);
};

/* ---------- people ---------- */
function sitting(b, { shirt = 0x2f6fb0, trousers = 0x2c3442, y = 0.78, z = 0, helmet = 0xf2f2ee, hands = [0.27, 1.03, -0.56], feet = [0.17, 0.32, -0.12], lean = 0.12 }) {
  const cloth = paint(shirt, { rough: 0.85 }), legs = paint(trousers, { rough: 0.85 }), sy = y + 0.5, sz = z - lean;
  b.limb([0, y + 0.1, z], [0, sy - 0.03, sz], 0.175, cloth);
  for (const s of [-1, 1]) {
    b.limb([s * 0.2, sy, sz], [s * 0.3, sy - 0.27, sz - 0.14], 0.062, cloth);
    b.limb([s * 0.3, sy - 0.27, sz - 0.14], [s * hands[0], hands[1], hands[2]], 0.05, skin());
    b.limb([s * 0.11, y, z], [s * 0.21, y - 0.04, z - 0.42], 0.085, legs);
    b.limb([s * 0.21, y - 0.04, z - 0.42], [s * feet[0], feet[1] + 0.05, feet[2]], 0.065, legs);
    b.box(0.09, 0.07, 0.24, black(), s * feet[0], feet[1], feet[2] - 0.05);
  }
  b.limb([0, sy + 0.08, sz], [0, sy + 0.17, sz], 0.06, skin());
  if (helmet === null) { b.ball(0.115, skin(), 0, sy + 0.29, sz - 0.02, [0.92, 1.1, 1]); b.ball(0.122, paint(0x17120e, { rough: 0.9 }), 0, sy + 0.32, sz + 0.015, [0.95, 1, 1]); }
  else { b.ball(0.155, paint(helmet, { rough: 0.25 }), 0, sy + 0.3, sz, [0.92, 1, 1.05]); b.ball(0.142, glass(), 0, sy + 0.29, sz - 0.035, [0.9, 0.62, 1.02]); }
}

/* ---------- the vehicles ---------- */
const MAKE = {
  auto(b, colour = YELLOW) {
    const body = paint(colour, { rough: 0.3 }), hood = paint(0x1b1915, { rough: 0.62 }), seat = paint(0x7a2420, { rough: 0.7 });
    // nose, floor and tub
    b.body([[-1.32, 0.52, 0.74, 0.13, 0.11, 0.7], [-1.27, 0.45, 0.87, 0.29, 0.25, 0.6], [-1.14, 0.4, 0.98, 0.46, 0.41, 0.5], [-0.95, 0.37, 1.04, 0.575, 0.53, 0.42], [-0.76, 0.35, 1.06, 0.625, 0.6, 0.34], [-0.62, 0.35, 1.06, 0.63, 0.61, 0.3]], body);
    b.box(1.22, 0.09, 1.05, black(), 0, 0.375, -0.16);
    b.box(1.27, 0.12, 1.0, body, 0, 0.33, -0.16);
    b.body([[0.24, 0.3, 0.86, 0.645, 0.645, 0.16], [0.36, 0.28, 0.93, 0.65, 0.645, 0.16], [1.02, 0.28, 0.95, 0.65, 0.64, 0.18], [1.24, 0.33, 0.93, 0.63, 0.61, 0.26], [1.34, 0.43, 0.84, 0.56, 0.53, 0.4]], body);
    b.box(1.312, 0.045, 0.98, black(), 0, 0.655, 0.72);
    for (const s of [-1, 1]) { const arch = b.add_(new THREE.CylinderGeometry(0.29, 0.29, 0.02, 26, 1, false), black(), s * 0.644, 0.3, 0.82, [0, 0, Math.PI / 2]); arch.scale.set(1, 1, 1.04); }
    // canopy: roof, back wall and corners
    b.body([[-0.98, 1.6, 1.66, 0.5, 0.42, 0.5], [-0.93, 1.57, 1.72, 0.61, 0.5, 0.45], [-0.6, 1.57, 1.775, 0.645, 0.52, 0.42], [0.5, 1.57, 1.795, 0.655, 0.53, 0.42], [1.0, 1.55, 1.77, 0.65, 0.52, 0.42], [1.2, 1.5, 1.69, 0.61, 0.5, 0.5], [1.26, 1.5, 1.6, 0.53, 0.45, 0.6]], hood);
    b.body([[0.92, 0.9, 1.6, 0.652, 0.645, 0.12], [1.12, 0.9, 1.6, 0.645, 0.63, 0.16], [1.25, 0.92, 1.56, 0.6, 0.58, 0.3], [1.29, 0.98, 1.48, 0.5, 0.48, 0.4]], hood);
    b.box(0.62, 0.24, 0.02, paint(0x8fa6ad, { rough: 0.15, metal: 0.3 }), 0, 1.31, 1.292, [-0.04, 0, 0]);
    b.box(1.02, 0.16, 0.05, body, 0, 1.6, -0.965, [0.15, 0, 0], 0.02);
    b.sign(0.98, 0.15, (g, w, h) => { g.fillStyle = '#ffbe0b'; g.fillRect(0, 0, w, h); eye(g, w * 0.13, h / 2, h * 0.52, 1); eye(g, w * 0.87, h / 2, h * 0.52, -1); g.fillStyle = '#c3281b'; g.font = `${h * 0.78}px Shrikhand, serif`; g.textAlign = 'center'; g.fillText('Nazar', w / 2, h * 0.78); }, 0, 1.605, -0.999, [0.15, Math.PI, 0], 640);
    // windscreen and posts
    for (const s of [-1, 1]) {
      b.rod([s * 0.59, 1.02, -0.86], [s * 0.6, 1.58, -0.8], 0.026, hood);
      b.rod([s * 0.63, 0.9, 0.27], [s * 0.635, 1.6, 0.24], 0.024, hood);
      b.rod([s * 0.6, 1.2, -0.84], [s * 0.78, 1.3, -0.92], 0.009, chrome());
      b.box(0.1, 0.14, 0.03, hood, s * 0.81, 1.33, -0.92, [0, s * 0.25, 0]);
      b.ball(0.035, paint(0xff8a1c, { glow: 0.5 }), s * 0.44, 0.88, -1.14, [1.2, 0.8, 0.6]);
      b.box(0.1, 0.17, 0.05, stop(), s * 0.5, 0.74, 1.325, [0, -s * 0.25, 0]);
    }
    const pane = b.add_(new THREE.PlaneGeometry(1.16, 0.56, 8, 1), new THREE.MeshStandardMaterial({ color: 0xbfe0e6, roughness: 0.04, metalness: 0.2, transparent: true, opacity: 0.26, side: THREE.DoubleSide }), 0, 1.31, -0.855, [0.1, Math.PI, 0]);
    pane.castShadow = false;
    b.rod([-0.59, 1.045, -0.88], [0.59, 1.045, -0.88], 0.022, hood);
    b.rod([0.05, 1.06, -0.905], [0.3, 1.4, -0.87], 0.008, black());
    // inside: seats, handlebar, the fare meter
    b.box(0.56, 0.12, 0.4, hood, 0, 0.72, -0.12); b.box(0.5, 0.3, 0.34, black(), 0, 0.52, -0.12);
    b.box(1.1, 0.15, 0.46, seat, 0, 0.8, 0.66); b.box(1.1, 0.46, 0.13, seat, 0, 1.08, 0.88, [0.12, 0, 0]);
    b.rod([-0.36, 1.12, -0.6], [0.36, 1.12, -0.6], 0.018, chrome()); b.rod([0, 0.6, -0.72], [0, 1.12, -0.6], 0.03, black());
    b.box(0.17, 0.13, 0.08, paint(0xf2efe4), -0.5, 1.2, -0.72);
    // lamp, plates, bumpers
    b.add_(new THREE.CylinderGeometry(0.115, 0.1, 0.09, 56), chrome(), 0, 0.79, -1.315, [Math.PI / 2, 0, 0]); b.add_(new THREE.CylinderGeometry(0.09, 0.09, 0.02, 56), lamp(), 0, 0.79, -1.365, [Math.PI / 2, 0, 0]);
    b.sign(0.36, 0.1, plate('TS 09 NZ 2412', '#ffd23f'), 0, 0.575, -1.337, [-0.1, Math.PI, 0]); b.sign(0.42, 0.12, plate('TS 09 NZ 2412', '#ffd23f'), 0, 0.6, 1.36);
    b.rod([-0.6, 0.36, 1.4], [0.6, 0.36, 1.4], 0.026, chrome()); for (const s of [-1, 1]) b.rod([s * 0.45, 0.36, 1.4], [s * 0.45, 0.4, 1.25], 0.02, chrome());
    b.sign(0.9, 0.12, (g, w, h) => { g.fillStyle = '#1c1a15'; g.font = `${h * 0.86}px "Yatra One", serif`; g.textAlign = 'center'; g.fillText('Horn OK Please', w / 2, h * 0.8); }, 0, 0.84, 1.345, [-0.24, 0, 0], 512);
    // wheels: one in front, two behind
    b.wheel(0.215, 0.11, 0, 0.215, -1.06); b.wheel(0.235, 0.13, -0.6, 0.235, 0.82); b.wheel(0.235, 0.13, 0.6, 0.235, 0.82);
    b.add_(new THREE.CylinderGeometry(0.262, 0.262, 0.17, 20, 1, true, 1.15, 2.0), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.3, side: THREE.DoubleSide }), 0, 0.225, -1.06, [0, 0, Math.PI / 2]);
    // lemon and chillies against the evil eye
    b.rod([0.24, 0.42, -1.27], [0.24, 0.31, -1.27], 0.004, black()); b.ball(0.03, paint(0xf4dc3a), 0.24, 0.29, -1.27);
    for (let i = 0; i < 4; i++) b.limb([0.24, 0.255 - i * 0.012, -1.27], [0.24 + (i % 2 ? 0.04 : -0.04), 0.225 - i * 0.012, -1.27], 0.006, paint(0x2f8f2f));
  },

  bike(b, colour = 0xc3281b, look = {}) {
    const tank = paint(colour, { rough: 0.25 });
    for (const [z, r] of [[-0.68, 0.3], [0.64, 0.3]]) {
      b.wheel(r, 0.095, 0, r, z, 0x8f8c84);
      b.add_(new THREE.CylinderGeometry(r + 0.045, r + 0.045, 0.12, 18, 1, true, z < 0 ? 1.0 : 0.15, 1.85), new THREE.MeshStandardMaterial({ color: z < 0 ? colour : 0x17150f, roughness: 0.4, side: THREE.DoubleSide }), 0, r, z, [0, 0, Math.PI / 2]);
    }
    b.body([[-0.42, 0.7, 0.86, 0.09, 0.07, 0.6], [-0.3, 0.66, 0.95, 0.15, 0.12, 0.55], [-0.06, 0.68, 0.94, 0.14, 0.12, 0.55], [0.08, 0.7, 0.84, 0.1, 0.09, 0.6]], tank);
    b.body([[0.02, 0.72, 0.82, 0.12, 0.11, 0.5], [0.3, 0.72, 0.84, 0.15, 0.13, 0.5], [0.72, 0.76, 0.88, 0.12, 0.1, 0.5], [0.84, 0.8, 0.88, 0.08, 0.06, 0.6]], black());
    b.body([[0.28, 0.6, 0.74, 0.12, 0.11, 0.5], [0.8, 0.68, 0.78, 0.08, 0.07, 0.6]], tank);
    b.box(0.26, 0.3, 0.36, paint(0x6c6a63, { rough: 0.4, metal: 0.7 }), 0, 0.46, -0.08); b.box(0.1, 0.08, 0.9, black(), 0, 0.36, 0.1);
    b.rod([0.15, 0.3, 0.0], [0.18, 0.36, 0.72], 0.045, chrome()); b.rod([0.02, 0.62, 0.12], [0.02, 0.3, 0.62], 0.025, black());
    for (const s of [-1, 1]) { b.rod([s * 0.075, 0.3, -0.68], [s * 0.085, 0.94, -0.46], 0.022, chrome()); b.rod([s * 0.1, 1.0, -0.45], [s * 0.34, 1.03, -0.4], 0.016, black()); b.rod([s * 0.2, 1.02, -0.43], [s * 0.3, 1.2, -0.46], 0.006, black()); b.ball(0.05, black(), s * 0.31, 1.23, -0.46, [1, 0.8, 0.35]); }
    b.add_(new THREE.CylinderGeometry(0.095, 0.075, 0.12, 18), black(), 0, 0.9, -0.55, [Math.PI / 2, 0, 0]); b.add_(new THREE.CylinderGeometry(0.08, 0.08, 0.02, 18), lamp(), 0, 0.9, -0.615, [Math.PI / 2, 0, 0]);
    b.box(0.15, 0.06, 0.05, stop(), 0, 0.77, 0.87); b.sign(0.2, 0.13, plate('NZ 05'), 0, 0.62, 0.9, [0.1, 0, 0], 128);
    sitting(b, { shirt: look.shirt ?? 0x2f6fb0, helmet: look.helmet ?? 0xf2f2ee, y: 0.88, z: 0.22, hands: [0.32, 1.04, -0.38], feet: [0.16, 0.34, 0.02] });
    if (look.friend) sitting(b, { shirt: look.friend, trousers: 0x4a3558, helmet: null, y: 0.92, z: 0.6, hands: [0.17, 1.2, 0.16], feet: [0.2, 0.42, 0.42], lean: 0.05 });
  },

  car(b, colour = 0xe9e9e4) {
    const body = paint(colour, { rough: 0.28 });
    b.body([[-1.93, 0.36, 0.58, 0.6, 0.56, 0.5], [-1.85, 0.27, 0.71, 0.77, 0.71, 0.4], [-1.55, 0.22, 0.83, 0.85, 0.77, 0.33], [-1.0, 0.2, 0.93, 0.865, 0.79, 0.3], [0, 0.2, 0.97, 0.87, 0.81, 0.28], [1.1, 0.2, 1.0, 0.87, 0.8, 0.28], [1.62, 0.23, 1.0, 0.85, 0.77, 0.32], [1.86, 0.3, 0.93, 0.78, 0.7, 0.42], [1.93, 0.4, 0.8, 0.68, 0.62, 0.5]], body, 32);
    b.body([[-1.06, 0.9, 0.94, 0.68, 0.66, 0.3], [-0.42, 0.9, 1.4, 0.77, 0.6, 0.26], [0.15, 0.9, 1.475, 0.785, 0.62, 0.24], [0.95, 0.9, 1.46, 0.78, 0.61, 0.24], [1.5, 0.9, 1.28, 0.755, 0.6, 0.28], [1.78, 0.9, 0.98, 0.7, 0.62, 0.34]], glass(), 32);
    b.body([[-0.44, 1.37, 1.405, 0.59, 0.55, 0.4], [-0.2, 1.4, 1.48, 0.635, 0.57, 0.4], [0.4, 1.42, 1.51, 0.645, 0.58, 0.4], [1.0, 1.41, 1.49, 0.635, 0.57, 0.4], [1.3, 1.36, 1.41, 0.6, 0.55, 0.4]], body);
    for (const s of [-1, 1]) {
      b.rod([s * 0.7, 0.95, -1.0], [s * 0.6, 1.42, -0.36], 0.03, body); b.rod([s * 0.79, 0.97, 0.28], [s * 0.635, 1.46, 0.24], 0.035, black()); b.rod([s * 0.755, 0.98, 1.55], [s * 0.6, 1.42, 1.12], 0.05, body);
      b.ball(0.075, body, s * 0.93, 1.02, -0.72, [1, 0.75, 0.55]);
      b.box(0.2, 0.2, 0.12, stop(), s * 0.71, 0.83, 1.84, [0, -s * 0.35, 0], 0.05); b.box(0.32, 0.13, 0.1, lamp(), s * 0.58, 0.67, -1.83, [0, -s * 0.3, 0], 0.05);
      for (const z of [-1.2, 1.2]) { const arch = b.add_(new THREE.CylinderGeometry(0.36, 0.36, 0.02, 26), black(), s * 0.865, 0.33, z, [0, 0, Math.PI / 2]); arch.castShadow = false; b.wheel(0.3, 0.19, s * 0.79, 0.3, z); }
    }
    b.box(1.3, 0.12, 0.08, black(), 0, 0.33, 1.9); b.box(1.1, 0.13, 0.08, black(), 0, 0.42, -1.9); b.sign(0.5, 0.12, plate('TS 07 NZ 1950'), 0, 0.62, 1.945); b.sign(0.5, 0.12, plate('TS 07 NZ 1950'), 0, 0.42, -1.95, [0, Math.PI, 0]);
  },

  bus(b, colour = 0xc7352a) {
    const body = paint(colour, { rough: 0.4 }), cream = paint(0xf3ead2, { rough: 0.45 });
    b.body([[-4.55, 0.55, 2.85, 1.05, 1.0, 0.3], [-4.45, 0.42, 2.96, 1.2, 1.14, 0.2], [-4.2, 0.4, 3.0, 1.24, 1.17, 0.16], [4.2, 0.4, 3.0, 1.24, 1.17, 0.16], [4.45, 0.44, 2.95, 1.2, 1.13, 0.2], [4.52, 0.6, 2.8, 1.1, 1.05, 0.3]], body);
    b.box(2.5, 0.2, 8.6, cream, 0, 1.18, 0); b.box(2.44, 0.26, 8.7, cream, 0, 2.62, 0);
    b.box(2.46, 0.82, 8.0, glass(), 0, 1.98, 0.1); for (let i = 0; i < 8; i++) b.box(2.48, 0.84, 0.09, body, 0, 1.98, -3.4 + i * 1.05);
    b.box(2.02, 1.12, 0.06, glass(), 0, 1.86, -4.55, [0, 0, 0], 0.03); b.box(0.05, 1.12, 0.07, black(), 0, 1.86, -4.56); b.box(1.8, 0.7, 0.06, glass(), 0, 2.05, 4.52);
    b.sign(1.7, 0.32, (g, w, h) => { g.fillStyle = '#17150f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc81f'; g.font = `600 ${h * 0.62}px "Anek Latin", sans-serif`; g.textAlign = 'center'; g.fillText('216  Charminar', w / 2, h * 0.7); }, 0, 2.62, -4.6, [0, Math.PI, 0], 512);
    b.sign(1.5, 0.28, (g, w, h) => { g.fillStyle = '#17150f'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffc81f'; g.font = `600 ${h * 0.62}px "Anek Latin", sans-serif`; g.textAlign = 'center'; g.fillText('Charminar', w / 2, h * 0.7); }, 0, 2.66, 4.56, [0, 0, 0], 512);
    for (const s of [-1, 1]) {
      b.box(0.3, 0.17, 0.06, lamp(), s * 0.85, 0.86, -4.56); b.box(0.2, 0.34, 0.06, stop(), s * 0.98, 1.0, 4.51); b.box(0.12, 0.34, 0.06, black(), s * 1.42, 2.1, -4.5); b.rod([s * 1.15, 2.4, -4.4], [s * 1.42, 2.25, -4.5], 0.02, black());
      for (const z of [-2.75, 2.35]) { const arch = b.add_(new THREE.CylinderGeometry(0.58, 0.58, 0.02, 28), black(), s * 1.236, 0.5, z, [0, 0, Math.PI / 2]); arch.castShadow = false; b.wheel(0.48, 0.3, s * 1.1, 0.48, z); }
    }
    b.box(2.3, 0.22, 0.12, black(), 0, 0.5, -4.6); b.box(2.3, 0.22, 0.12, black(), 0, 0.5, 4.5); b.sign(0.6, 0.15, plate('AP 11 NZ 0216', '#ffd23f'), 0, 0.78, 4.56);
  },

  truck(b, colour = 0xe0701a) {
    const body = paint(colour, { rough: 0.45 }), wood = paint(0x9c3f1c, { rough: 0.7 }), blue = paint(0x0f6f86, { rough: 0.45 });
    b.box(1.7, 0.24, 6.7, paint(0x24221e, { rough: 0.7 }), 0, 0.78, 0);
    // cab with the high painted crown
    b.body([[-3.6, 0.6, 2.25, 0.98, 0.94, 0.24], [-3.5, 0.52, 2.5, 1.12, 1.06, 0.18], [-2.0, 0.52, 2.55, 1.14, 1.08, 0.16], [-1.95, 0.6, 2.5, 1.1, 1.05, 0.18]], body);
    b.box(1.86, 0.72, 0.05, glass(), 0, 1.92, -3.56); for (const s of [-1, 1]) b.box(0.05, 0.6, 0.8, glass(), s * 1.11, 1.9, -2.85);
    b.body([[-3.72, 2.42, 2.6, 0.9, 0.8, 0.3], [-3.55, 2.4, 2.98, 1.16, 1.0, 0.24], [-2.7, 2.4, 3.04, 1.18, 1.04, 0.24], [-2.55, 2.4, 2.95, 1.12, 1.0, 0.24]], blue);
    b.sign(1.9, 0.42, (g, w, h) => { g.fillStyle = '#c3281b'; g.fillRect(0, 0, w, h); fringe(g, w, h, 18); g.fillStyle = '#ffd23f'; g.font = `${h * 0.54}px Shrikhand, serif`; g.textAlign = 'center'; g.fillText('Good Luck', w / 2, h * 0.68); }, 0, 2.7, -3.67, [-0.12, Math.PI, 0], 640);
    b.box(1.5, 0.62, 0.08, chrome(), 0, 1.1, -3.6); for (let i = 0; i < 5; i++) b.box(1.36, 0.05, 0.1, black(), 0, 0.9 + i * 0.1, -3.62);
    // load bed
    for (const s of [-1, 1]) { b.box(0.08, 1.75, 5.0, wood, s * 1.17, 1.82, 0.9); for (let i = 0; i < 6; i++) b.box(0.13, 1.8, 0.1, i % 2 ? blue : body, s * 1.19, 1.82, -1.45 + i * 0.94); }
    b.box(2.4, 0.12, 5.05, wood, 0, 0.98, 0.9); b.box(2.42, 1.75, 0.09, wood, 0, 1.82, -1.6); b.box(2.42, 1.8, 0.09, wood, 0, 1.82, 3.4);
    for (let i = 0; i < 9; i++) b.body([[-0.38, 0, 0.36, 0.33, 0.28, 0.6], [0, -0.03, 0.44, 0.38, 0.32, 0.5], [0.38, 0, 0.36, 0.33, 0.28, 0.6]], paint([0xd8c39a, 0xcdb587, 0xe2d2b0][i % 3], { rough: 0.95 })).position.set((i % 3 - 1) * 0.72, 2.34 + (i % 2) * 0.12, -0.7 + Math.floor(i / 3) * 1.45);
    b.sign(2.36, 1.72, tailgate, 0, 1.82, 3.455, [0, 0, 0], 1024);
    for (const s of [-1, 1]) {
      b.box(0.34, 0.2, 0.08, lamp(), s * 0.84, 0.78, -3.62); b.box(0.24, 0.16, 0.06, stop(), s * 0.92, 0.78, 3.45); b.box(0.36, 0.42, 0.03, black(), s * 0.9, 0.42, 3.36);
      for (const [z, x] of [[-2.7, 1.0], [1.6, 1.02], [2.72, 1.02]]) b.wheel(0.5, z > 0 ? 0.42 : 0.28, s * x, 0.5, z);
    }
    b.box(2.2, 0.16, 0.1, black(), 0, 0.62, 3.42); b.box(2.24, 0.3, 0.16, body, 0, 0.62, -3.66);
  },

  cycle(b, colour = 0x2e7d4f, look = {}) {
    const frame = paint(colour, { rough: 0.35 });
    for (const z of [-0.54, 0.54]) { const rim = b.add_(new THREE.TorusGeometry(0.33, 0.022, 8, 36), tyre(), 0, 0.35, z, [0, Math.PI / 2, 0]); (b.wheels ||= []).push(rim); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI; b.rod([0, 0.35 + Math.sin(a) * 0.32, z + Math.cos(a) * 0.32], [0, 0.35 - Math.sin(a) * 0.32, z - Math.cos(a) * 0.32], 0.004, chrome()); } }
    b.rod([0, 0.35, 0.54], [0, 0.32, 0.02], 0.018, frame); b.rod([0, 0.32, 0.02], [0, 0.88, 0.2], 0.02, frame); b.rod([0, 0.35, 0.54], [0, 0.8, 0.18], 0.014, frame); b.rod([0, 0.82, 0.17], [0, 0.84, -0.38], 0.02, frame); b.rod([0, 0.32, 0.02], [0, 0.74, -0.4], 0.02, frame);
    b.rod([0, 0.35, -0.54], [0, 1.0, -0.36], 0.018, frame); b.rod([-0.27, 1.02, -0.32], [0.27, 1.02, -0.32], 0.014, chrome()); b.box(0.17, 0.06, 0.26, black(), 0, 0.91, 0.21); b.box(0.24, 0.02, 0.4, black(), 0, 0.74, 0.55);
    sitting(b, { shirt: look.shirt ?? 0xf0e6d0, trousers: 0x5b5144, helmet: null, y: 0.98, z: 0.18, hands: [0.25, 1.05, -0.3], feet: [0.12, 0.28, 0.0], lean: 0.14 });
  },

  person(b, colour = 0xb03a5b) {
    const cloth = paint(colour, { rough: 0.85 }), dupatta = paint(0xffbe0b, { rough: 0.85 });
    for (const s of [-1, 1]) { b.limb([s * 0.1, 0.8, 0], [s * 0.11, 0.42, s * 0.12], 0.078, cloth); b.limb([s * 0.11, 0.42, s * 0.12], [s * 0.11, 0.1, s * 0.2], 0.06, cloth); b.box(0.09, 0.06, 0.24, black(), s * 0.11, 0.035, s * 0.2 - 0.04); b.limb([s * 0.2, 1.33, 0], [s * 0.27, 1.05, -s * 0.12], 0.052, cloth); b.limb([s * 0.27, 1.05, -s * 0.12], [s * 0.25, 0.84, -s * 0.24], 0.04, skin()); }
    b.body([[-0.15, 0.62, 1.36, 0.2, 0.17, 0.7], [0, 0.55, 1.44, 0.27, 0.2, 0.6], [0.15, 0.62, 1.36, 0.2, 0.17, 0.7]], cloth);
    b.limb([0.16, 1.4, -0.12], [-0.17, 0.95, -0.18], 0.045, dupatta); b.limb([0, 1.4, 0], [0, 1.5, 0], 0.055, skin()); b.ball(0.115, skin(), 0, 1.6, -0.02, [0.92, 1.12, 1]); b.ball(0.125, paint(0x17120e, { rough: 0.9 }), 0, 1.635, 0.025, [0.95, 1, 1]); b.ball(0.06, paint(0x17120e, { rough: 0.9 }), 0, 1.6, 0.15);
  },

  animal(b, colour = 0xf0e8d8) {
    const hide = paint(colour, { rough: 0.8 }), dark = paint(0x5b5144, { rough: 0.8 }), horn = paint(0xff8a1c, { rough: 0.5 });
    b.body([[-0.78, 0.92, 1.22, 0.16, 0.14, 0.7], [-0.62, 0.78, 1.34, 0.27, 0.22, 0.65], [-0.2, 0.66, 1.33, 0.33, 0.25, 0.62], [0.3, 0.64, 1.3, 0.35, 0.26, 0.62], [0.68, 0.76, 1.32, 0.29, 0.21, 0.65], [0.84, 0.9, 1.2, 0.18, 0.13, 0.7]], hide);
    b.ball(0.2, hide, 0, 1.36, -0.44, [0.8, 0.95, 1.1]);
    b.body([[-1.12, 1.24, 1.46, 0.11, 0.1, 0.7], [-0.86, 1.06, 1.44, 0.15, 0.12, 0.7], [-0.6, 0.86, 1.34, 0.18, 0.14, 0.7]], hide);
    b.body([[-1.52, 1.08, 1.26, 0.09, 0.08, 0.7], [-1.4, 1.08, 1.34, 0.1, 0.09, 0.7], [-1.16, 1.2, 1.5, 0.13, 0.12, 0.7], [-1.04, 1.28, 1.48, 0.1, 0.09, 0.7]], hide); b.ball(0.085, paint(0x8d7760, { rough: 0.7 }), 0, 1.15, -1.5, [1, 0.8, 0.7]);
    for (const s of [-1, 1]) {
      b.limb([s * 0.08, 1.5, -1.1], [s * 0.15, 1.66, -1.12], 0.028, horn); b.limb([s * 0.15, 1.66, -1.12], [s * 0.11, 1.8, -1.18], 0.018, horn); b.ball(0.09, hide, s * 0.2, 1.4, -1.06, [1.1, 0.45, 0.6]); b.ball(0.02, black(), s * 0.112, 1.36, -1.26);
      for (const z of [-0.52, 0.6]) { b.limb([s * 0.19, 0.82, z], [s * 0.19, 0.42, z + 0.03], 0.085, hide); b.limb([s * 0.19, 0.42, z + 0.03], [s * 0.19, 0.12, z], 0.055, hide); b.box(0.12, 0.09, 0.15, dark, s * 0.19, 0.045, z - 0.01); }
    }
    b.limb([0, 1.2, 0.86], [0.03, 0.6, 0.95], 0.02, hide); b.ball(0.055, dark, 0.03, 0.54, 0.95, [0.8, 1.6, 0.8]); b.add_(new THREE.TorusGeometry(0.2, 0.018, 8, 24), paint(0xc3281b), 0, 1.2, -0.76, [0.5, 0, 0]); b.ball(0.05, paint(0xffc81f, { metal: 0.8, rough: 0.3 }), 0, 1.0, -0.86);
  }
};

function fringe(g, w, h, count) {
  const colours = ['#0f7f86', '#ffffff', '#ffd23f', '#1c1a15'], step = w / count, tall = h * 0.13;
  for (let i = 0; i < count; i++) for (const [y, s] of [[0, 1], [h, -1]]) { g.fillStyle = colours[i % 4]; g.beginPath(); g.moveTo(i * step, y); g.lineTo((i + 1) * step, y); g.lineTo((i + 0.5) * step, y + s * tall); g.fill(); }
}
function tailgate(g, w, h) {
  g.fillStyle = '#e0701a'; g.fillRect(0, 0, w, h); fringe(g, w, h, 22); g.textAlign = 'center'; g.lineJoin = 'round';
  const put = (words, y, size, colour) => { g.font = `${size}px Shrikhand, serif`; g.lineWidth = size * 0.17; g.strokeStyle = '#1c1a15'; g.strokeText(words, w / 2 + 5, y + 5); g.fillStyle = colour; g.fillText(words, w / 2, y); };
  put('Horn OK Please', h * 0.29, h * 0.145, '#ffd23f'); eye(g, w * 0.3, h * 0.52, h * 0.15, 0.6); eye(g, w * 0.7, h * 0.52, h * 0.15, -0.6); put('Buri nazar wale tera muh kala', h * 0.83, h * 0.082, '#ffffff');
}

/* real sizes, for labels and shadows: width, height, length */
export const SIZE = { auto: [1.3, 1.8, 2.75], bike: [0.7, 1.7, 1.9], car: [1.74, 1.51, 3.88], bus: [2.5, 3.0, 9.1], truck: [2.4, 3.0, 7.1], cycle: [0.55, 1.75, 1.75], person: [0.5, 1.75, 0.5], animal: [0.7, 1.75, 2.5] };

export function make(kind, colour, look) {
  const b = new Build();
  MAKE[kind](b, colour, look);
  b.userData.kind = kind;
  return b;
}

/* The same vehicle as a few big meshes, one per material. This is much faster to draw when there are many of them. */
export function pack(group) {
  group.updateMatrixWorld(true);
  const back = group.matrixWorld.clone().invert(), piles = new Map(), result = new THREE.Group();
  group.traverse((part) => {
    if (!part.isMesh) return;
    let shape = part.geometry.index ? part.geometry.toNonIndexed() : part.geometry.clone();
    for (const name of Object.keys(shape.attributes)) if (!['position', 'normal', 'uv'].includes(name)) shape.deleteAttribute(name);
    if (part.material.map) { if (!shape.attributes.uv) return; } else shape.deleteAttribute('uv');
    shape.applyMatrix4(back.clone().multiply(part.matrixWorld));
    if (!piles.has(part.material)) piles.set(part.material, []);
    piles.get(part.material).push(shape);
  });
  for (const [material, shapes] of piles) {
    const mesh = new THREE.Mesh(THREE.mergeGeometries(shapes), material);
    mesh.castShadow = !material.transparent; mesh.receiveShadow = true;
    result.add(mesh);
  }
  result.userData = { ...group.userData };
  return result;
}

/* soft light from a small studio, so the paint has something to mirror */
export function studio(renderer) {
  const maker = new THREE.PMREMGenerator(renderer), room = new THREE.RoomEnvironment(), light = maker.fromScene(room, 0.03).texture;
  maker.dispose();
  return light;
}

let round;
export function shadowUnder(width, length, dark = 0.5) {
  if (!round) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d'), fade = g.createRadialGradient(64, 64, 10, 64, 64, 64);
    fade.addColorStop(0, 'rgba(0,0,0,1)'); fade.addColorStop(0.55, 'rgba(0,0,0,.62)'); fade.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = fade; g.fillRect(0, 0, 128, 128); round = new THREE.CanvasTexture(c);
  }
  const part = new THREE.Mesh(new THREE.PlaneGeometry(width * 1.55, length * 1.3), new THREE.MeshBasicMaterial({ map: round, transparent: true, opacity: dark, depthWrite: false, color: 0 }));
  part.rotation.x = -Math.PI / 2; part.position.y = 0.012;
  return part;
}
