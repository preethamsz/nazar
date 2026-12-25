/* 3. Drive. Scrolling drives you down an Indian street. The road signs tell what Nazar does next, and the traffic shows it. */
import * as THREE from './lib/three.js';
import { make, pack, paint, eye, shadowUnder, lettered, SIZE, COLOURS } from './kit.js';
import { clamp, ease } from './world.js';

const SIGNS = [[95, 'Follow', ['Every vehicle gets a number and keeps it,', 'even when a bus hides it for a second.']], [205, 'Measure', ['One camera is enough to work out', 'how far away everything is, in metres.']], [315, 'Warn', ['A bike cuts in, less than 3 seconds left:', 'then Nazar speaks up.']]];
const LONG = 440, HAZE = 0xf3dfb6;
const drawn = (w, h, draw, repeat) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping; const again = () => { draw(c.getContext('2d'), w, h); t.needsUpdate = true; }; again(); lettered.push(again); return t; };
const random = (seed) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

export class Street {
  constructor(stage) {
    this.stage = stage; const scene = this.scene = new THREE.Scene(); scene.environment = stage.light; scene.environmentIntensity = 0.42;
    scene.background = drawn(4, 512, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, '#6fb0cc'); a.addColorStop(0.36, '#b9d6cf'); a.addColorStop(0.52, '#f6e3ba'); a.addColorStop(1, '#f3dfb6'); g.fillStyle = a; g.fillRect(0, 0, w, h); });
    scene.fog = new THREE.Fog(HAZE, 46, 170); this.camera = new THREE.PerspectiveCamera(50, 1.6, 0.1, 260);
    const sun = this.sun = new THREE.DirectionalLight(0xffdca0, 2.7); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.normalBias = 0.04; sun.shadow.bias = -0.0004; Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 34, bottom: -22, near: 1, far: 110 });
    scene.add(sun, sun.target, new THREE.HemisphereLight(0xe8f3ff, 0xb59a6a, 1.05));
    this.ground(); this.houses(); this.gantries(); this.traffic(); this.v = new THREE.Vector3();
  }

  flat(w, l, colour, x, y, z, map) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), new THREE.MeshStandardMaterial({ color: colour, roughness: 0.96, map: map || null })); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.receiveShadow = true; this.scene.add(m); return m; }
  many(shape, material, places) { const m = new THREE.InstancedMesh(shape, material, places.length), o = new THREE.Object3D(); places.forEach(([x, y, z, sx = 1, sy = 1, sz = 1, r = 0], i) => { o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.y = r; o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.frustumCulled = false; this.scene.add(m); return m; }

  ground() {
    const r = random(7), tar = drawn(256, 256, (g, w, h) => { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); const q = random(5); for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${q() < 0.5 ? '0,0,0' : '255,255,255'},${q() * 0.09})`; g.fillRect(q() * w, q() * h, 1 + q() * 2, 1 + q() * 2); } }, true); tar.repeat.set(4, LONG / 6);
    this.flat(160, LONG + 160, 0xc7ab7d, 0, -0.04, -LONG / 2); this.flat(10.8, LONG + 60, 0x5d5a55, 0.2, 0, -LONG / 2 + 20, tar); this.flat(10.8, LONG + 60, 0x625f59, 12.7, 0, -LONG / 2 + 20, tar);
    this.flat(4.2, LONG + 60, 0xb5a78c, -7.4, 0.06, -LONG / 2 + 20); this.flat(1.9, LONG + 60, 0x8f8b62, 6.45, 0.13, -LONG / 2 + 20); this.flat(4.2, LONG + 60, 0xb5a78c, 20.3, 0.06, -LONG / 2 + 20);
    const box = new THREE.BoxGeometry(1, 1, 1), dash = [], black = [], yellow = [];
    for (let z = 10; z > -LONG; z -= 6) for (const x of [-1.75, 1.75, 11, 14.4]) dash.push([x, 0.005, z, 0.14, 0.02, 2.6]);
    for (let z = 10, i = 0; z > -LONG; z -= 1.6, i++) for (const x of [-5.2, 5.5, 7.4]) (i % 2 ? black : yellow).push([x, 0.1, z, 0.24, 0.26, 1.6]);
    this.many(box, new THREE.MeshStandardMaterial({ color: 0xf6f1e4, roughness: 0.8 }), dash).castShadow = false; this.many(box, paint(0x24221e, { rough: 0.8 }), black); this.many(box, paint(0xf0b514, { rough: 0.7 }), yellow);
    // metro pillars with their long shadow
    const pillars = [], heads = []; for (let z = -14; z > -LONG; z -= 27) { pillars.push([6.45, 5.4, z, 0.85, 10.8, 0.85]); heads.push([6.45, 11.1, z, 5.4, 1.2, 1.7]); }
    const stone = new THREE.MeshStandardMaterial({ color: 0xcfc8b8, roughness: 0.9 }); this.many(new THREE.CylinderGeometry(1, 1.06, 1, 20), stone, pillars); this.many(box, stone, heads); this.many(box, stone, [[6.45, 12.5, -LONG / 2, 7.6, 1.6, LONG + 60]]);
    // trees
    const trunks = [], leaves = [[], [], []]; for (let i = 0; i < 32; i++) { const x = i % 2 ? -8.9 : 21.4, z = -6 - i * 13.6 - r() * 5, s = 0.85 + r() * 0.6; trunks.push([x, 1.5 * s, z, 0.17, 3 * s, 0.17]); for (let k = 0; k < 6; k++) leaves[k % 3].push([x + (r() - 0.5) * 2.4, 3.1 * s + r() * 1.7, z + (r() - 0.5) * 2.4, 0.95 + r() * 0.7, 0.8 + r() * 0.5, 0.95 + r() * 0.7, r() * 3]); }
    this.many(new THREE.CylinderGeometry(0.8, 1.2, 1, 9), paint(0x7a5c3d, { rough: 0.9 }), trunks); [0x5b8a3c, 0x47752f, 0x739c45].forEach((c, i) => this.many(new THREE.IcosahedronGeometry(1, 2), paint(c, { rough: 0.95 }), leaves[i]));
    // power poles and wires, which no Indian street can do without
    const poles = []; for (let z = -2; z > -LONG; z -= 24) poles.push([-6.1, 3.6, z, 0.07, 7.2, 0.07], [-6.1, 6.9, z, 1.2, 0.06, 0.06]); this.many(new THREE.CylinderGeometry(1, 1, 1, 8), paint(0x6f6a5f, { rough: 0.8 }), poles.filter((_, i) => i % 2 === 0)); this.many(box, paint(0x6f6a5f, { rough: 0.8 }), poles.filter((_, i) => i % 2));
    const wire = []; for (let z = -2; z > -LONG + 24; z -= 24) for (const x of [-6.6, -6.1, -5.6]) for (let k = 0; k < 8; k++) { const f = (t) => [x, 6.9 - Math.sin(t * Math.PI) * 0.75, z - t * 24]; wire.push(...f(k / 8), ...f((k + 1) / 8)); }
    this.scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(wire, 3)), new THREE.LineBasicMaterial({ color: 0x2b2822 })));
  }

  houses() {
    const shops = [['Irani Chai', '#0f7f86'], ['Biryani House', '#c3281b'], ['Sai Medicals', '#2f7d4f'], ['Mobile Repair', '#3d6b9e'], ['Kirana Store', '#e07a12'], ['Tiffin Centre', '#8c3a7a'], ['Book Depot', '#a8553a'], ['Gold Loans', '#b8860b']], walls = ['#f0d6ae', '#e4ad8b', '#bcd3c0', '#ece4d0', '#dfb7c6', '#a9c8d6', '#f0cb74', '#d8cfbd'], r = random(3);
    const fronts = shops.map(([name, colour], n) => new THREE.MeshStandardMaterial({ roughness: 0.92, map: drawn(512, 512, (g, w, h) => {
      const q = random(n * 31 + 5); g.fillStyle = walls[n]; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(90,60,30,${q() * 0.05})`; g.fillRect(q() * w, q() * h, 40, q() * 120); }
      for (let row = 0; row < 3; row++) { g.fillStyle = 'rgba(0,0,0,.13)'; g.fillRect(0, 98 + row * 102, w, 9); g.fillStyle = 'rgba(255,255,255,.35)'; g.fillRect(0, 90 + row * 102, w, 8); for (let k = 0; k < 4; k++) { const x = 26 + k * 122, y = 20 + row * 102; g.fillStyle = q() < 0.3 ? '#f4d58a' : '#3b4a50'; g.fillRect(x, y, 74, 58); g.strokeStyle = 'rgba(255,255,255,.75)'; g.lineWidth = 5; g.strokeRect(x, y, 74, 58); g.beginPath(); g.moveTo(x + 37, y); g.lineTo(x + 37, y + 58); g.stroke(); if (q() < 0.35) { g.fillStyle = '#d9d6cc'; g.fillRect(x + 82, y + 34, 32, 24); } if (q() < 0.4) { const wash = ['#c3281b', '#f7f3e6', '#2f6fb0', '#ffc81f']; for (let i = 0; i < 4; i++) { g.fillStyle = wash[Math.floor(q() * 4)]; g.fillRect(x + i * 19, y + 62, 14, 20); } } } }
      g.fillStyle = colour; g.fillRect(0, 326, w, 74); g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 4; g.strokeRect(8, 334, w - 16, 58); g.fillStyle = '#fff'; g.font = '54px "Yatra One", serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(name, w / 2, 365, w - 40);
      g.fillStyle = '#4a4238'; g.fillRect(14, 406, w - 28, 106); for (let i = 0; i < 22; i++) { g.fillStyle = ['#c98d3a', '#8f3b2a', '#e2cf9a', '#3f6e58', '#d9d2bd'][Math.floor(q() * 5)]; g.fillRect(24 + i * 21, 440 + q() * 26, 16, 60); } }) }));
    const plain = walls.map((c) => paint(new THREE.Color(c).getHex(), { rough: 0.95 })), box = new THREE.BoxGeometry(1, 1, 1), blocks = shops.map(() => []), cloths = shops.map(() => []), tanks = [];
    box.clearGroups(); box.addGroup(0, 12, 0); box.addGroup(12, 24, 1);              // two painted sides, four plain ones
    for (const s of [-1, 1]) for (let z = 4, i = 0; z > -LONG + 10; i++) {
      const wide = 7 + r() * 3.5, tall = 7.5 + Math.floor(r() * 4) * 3, deep = 9, n = (i * 3 + (s > 0 ? 5 : 0)) % 8, x = s < 0 ? -9.8 - deep / 2 : 22.6 + deep / 2;
      blocks[n].push([x, tall / 2, z - wide / 2, deep, tall, wide - 0.25]); cloths[n].push([s < 0 ? -9.1 : 21.9, tall * 0.205, z - wide / 2, 1.4, 0.09, wide - 0.8]);
      if (r() < 0.6) tanks.push([x + s, tall + 0.65, z - wide * 0.4, 0.75, 1.3, 0.75]);
      z -= wide;
    }
    blocks.forEach((places, n) => { if (places.length) this.many(box, [fronts[n], plain[n]], places); });
    const cloth = new THREE.BoxGeometry(1, 1, 1); cloths.forEach((places, n) => { if (places.length) this.many(cloth, paint(new THREE.Color(shops[n][1]).getHex(), { rough: 0.9 }), places); });
    this.many(new THREE.CylinderGeometry(1, 1, 1, 16), paint(0x1f1d19, { rough: 0.6 }), tanks);
  }

  gantries() {
    this.boards = SIGNS.map(([far, title, lines]) => {
      const g = new THREE.Group(), steel = paint(0x8c8a83, { rough: 0.4, metal: 0.6 }), box = new THREE.BoxGeometry(1, 1, 1);
      for (const x of [-6.3, 6.45]) { const post = new THREE.Mesh(box, steel); post.scale.set(0.34, 10.2, 0.34); post.position.set(x, 5.1, 0); post.castShadow = true; g.add(post); }
      for (const y of [8.6, 9.9]) { const beam = new THREE.Mesh(box, steel); beam.scale.set(13, 0.2, 0.2); beam.position.set(0.1, y, 0); beam.castShadow = true; g.add(beam); }
      const picture = drawn(1536, 640, (c, w, h) => {
        c.fillStyle = '#f7f4ea'; c.beginPath(); c.roundRect(0, 0, w, h, 54); c.fill(); c.fillStyle = '#006a41'; c.beginPath(); c.roundRect(14, 14, w - 28, h - 28, 42); c.fill();
        c.fillStyle = '#fff'; c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.font = '250px "Yatra One", serif'; c.fillText(title, 84, 276); c.font = '600 77px "Anek Latin", sans-serif'; lines.forEach((l, i) => c.fillText(l, 88, 420 + i * 100, w - 170)); eye(c, w - 214, 176, 122, title === 'Warn' ? -0.5 : 0.4);
      });
      const board = new THREE.Mesh(new THREE.BoxGeometry(11.6, 4.83, 0.16), [steel, steel, steel, steel, new THREE.MeshStandardMaterial({ map: picture, roughness: 0.5, transparent: true, emissive: 0xffffff, emissiveMap: picture, emissiveIntensity: 0.28 }), steel]); board.position.set(0.1, 7.1, 0.2); board.castShadow = true; g.add(board); g.position.z = -far; this.scene.add(g); return board;
    });
  }

  traffic() {
    const put = (kind, x, far, more = {}) => { const m = pack(make(kind, more.colour, more.look)); m.add(shadowUnder(SIZE[kind][0], SIZE[kind][2], 0.35)); if (more.turn) m.rotation.y = more.turn; this.scene.add(m); return { kind, x, far, m, ...more, hop: 0, vy: 0, spin: 0, wy: 0 }; };
    // these drive with you
    this.near = [put('truck', 0.05, 21, { wave: 0.6 }), put('auto', 3.45, 15, { wave: 1.7 }), put('auto', -3.5, 27, { wave: 2.9 }), put('bike', 1.95, 25, { wave: 0.3, colour: 0x24221e, look: { shirt: 0xb03a5b, friend: 0xe58a17 } }), put('bus', -3.6, 48, { wave: 4 }), put('car', 3.5, 34, { wave: 5, colour: 0xb5342b }), put('cycle', -4.6, 14, { wave: 3.3 })];
    this.hero = put('bike', -3.4, 9, { look: { shirt: 0x2f6fb0 } });
    // these come towards you
    this.coming = [['auto', 9.6, 40], ['car', 12.8, 95, 0x3d6b9e], ['bus', 13, 170], ['bike', 9.2, 130, 0x3d8b6d], ['auto', 12.9, 230], ['truck', 9.9, 285], ['car', 13, 340, 0xe9e9e4], ['auto', 9.5, 390]].map(([k, x, f, c]) => put(k, x, f, { colour: c, turn: Math.PI }));
    // and these stand or walk at the side
    for (const [k, x, f, t, c] of [['auto', -6.2, 34, 0.1], ['animal', -6.3, 62, 1.1], ['person', -7.8, 20, 0.2, 0xb03a5b], ['person', -7.2, 48, 3.3, 0xe07a12], ['auto', -6.3, 118, 0.05], ['person', -7.6, 135, 0.1, 0x3d8b6d], ['animal', -6.1, 168, -0.7], ['auto', -6.2, 226, 0.08], ['person', -7.9, 240, 3.2, 0x3d6b9e], ['person', -7.1, 262, 0.2, 0xd8a13a], ['animal', 6.45, 150, 0.4], ['auto', -6.3, 292, 0.06], ['person', -7.7, 306, 0.2, 0xb03a5b]]) put(k, x, f, { colour: c, turn: t }).m.position.set(x, x === 6.45 ? 0.13 : 0.06, -f);
    this.trail = drawn(8, 128, (g, w, h) => { const a = g.createLinearGradient(0, 0, 0, h); a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.clearRect(0, 0, w, h); g.fillStyle = a; g.fillRect(0, 0, w, h); });
    for (const v of [...this.near, this.hero]) { v.tail = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 8.5), new THREE.MeshBasicMaterial({ map: this.trail, color: COLOURS[v.kind], transparent: true, depthWrite: false, opacity: 0, fog: false })); v.tail.rotation.x = -Math.PI / 2; v.tail.position.y = 0.03; this.scene.add(v.tail); }
  }

  press(x, y) { const ray = this.stage.ray(x, y, this.camera); let best = null; for (const v of [...this.near, this.hero]) { const hit = ray.intersectObject(v.m, true)[0]; if (hit && (!best || hit.distance < best[0])) best = [hit.distance, v]; } if (best) { best[1].vy = 5; best[1].wy = (Math.random() < 0.5 ? -1 : 1) * 12; } }

  bounds(v) { const [w, h, l] = SIZE[v.kind]; let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (let i = 0; i < 8; i++) { this.v.set((i & 1 ? 1 : -1) * w / 2, i & 2 ? h : 0, (i & 4 ? 1 : -1) * l / 2).add(v.m.position).project(this.camera); if (this.v.z > 1) return null; const x = (this.v.x + 1) / 2 * this.stage.w, y = (1 - this.v.y) / 2 * this.stage.h; a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [a, b, c, d]; }

  draw(p, dt, now) {
    const { stage, camera, sun } = this, slim = stage.w / stage.h < 1;
    // where are we? fast between the signs, slow in front of them
    const stops = [[0, 0], [0.05, 6], [0.19, 78], [0.3, 83], [0.43, 188], [0.55, 193], [0.68, 297.5], [0.82, 303], [1, 392]]; let i = 0; while (i < stops.length - 2 && p > stops[i + 1][0]) i++;
    const [p0, s0] = stops[i], [p1, s1] = stops[i + 1], slow = s1 - s0 < 8, t = clamp((p - p0) / (p1 - p0)), at = s0 + (s1 - s0) * (slow || i === 0 ? t : ease(t));
    const up = [0.19, 0.43, 0.68].map((a) => Math.min(ease(clamp((p - a + 0.05) / 0.05)), 1 - ease(clamp((p - a - 0.12) / 0.05)))), lift = Math.max(...up), which = up.indexOf(lift);
    const sway = stage.calm ? 0 : Math.sin(now * 1.3) * 0.02, mouse = stage.calm || !stage.pointer.used ? 0 : (stage.pointer.x / stage.w - 0.5) * 0.7;
    camera.fov = slim ? 74 : 50; camera.aspect = stage.w / stage.h; camera.position.set(mouse, 1.62 + sway, -at); camera.lookAt(mouse * 0.4 + lift * 0.1, 1.45 + lift * (slim ? 1.2 : 2.7), -at - 12); camera.updateProjectionMatrix();
    sun.position.set(-26, 30, -at + 22); sun.target.position.set(0, 0, -at - 12);
    for (const v of this.near) { v.m.position.set(v.x + Math.sin(now * 0.4 + v.wave) * 0.12, 0, -at - v.far - Math.sin(now * 0.5 + v.wave) * 1.5 - (v.kind === 'truck' && which === 0 ? 3 * lift : 0)); }
    for (const v of this.coming) { const z = ((v.far - at * 0.9 - now * 5) % LONG + LONG) % LONG - 20; v.m.position.set(v.x, 0, -at - z); v.m.visible = z < 170; }
    // the bike that cuts in, right under the last sign
    const c = clamp((p - 0.66) / 0.17), path = [[0, -3.5, 7.5], [0.28, -3.3, 9.5], [0.5, -1.2, 8.2], [0.66, -0.35, 6.6], [0.82, -0.5, 9], [1, -1.7, 19]]; let k = 0; while (k < path.length - 2 && c > path[k + 1][0]) k++;
    const u = ease(clamp((c - path[k][0]) / (path[k + 1][0] - path[k][0]))), hx = path[k][1] + (path[k + 1][1] - path[k][1]) * u, hz = path[k][2] + (path[k + 1][2] - path[k][2]) * u; this.hero.m.position.set(hx, 0, -at - hz); this.hero.m.rotation.y = 0;
    const danger = clamp((c - 0.38) / 0.06) * (1 - clamp((c - 0.76) / 0.06));
    for (const v of [...this.near, this.hero]) {
      v.vy -= 15 * dt; v.hop = Math.max(0, v.hop + v.vy * dt); if (!v.hop) v.vy = v.vy < -1.4 ? -v.vy * 0.4 : 0; v.wy *= Math.exp(-dt * 1.5); v.spin += v.wy * dt; if (Math.abs(v.wy) < 0.7) v.spin += (Math.round(v.spin / 6.28318) * 6.28318 - v.spin) * Math.min(1, dt * 4);
      v.m.position.y = v.hop; v.m.rotation.y = v.spin; v.tail.position.set(v.m.position.x, 0.03, v.m.position.z + SIZE[v.kind][2] / 2 + 4.2); v.tail.material.opacity = 0.85 * Math.max(up[0], v === this.hero ? danger : 0); v.tail.material.color.set(v === this.hero && danger ? '#dc2418' : COLOURS[v.kind]); v.tail.visible = v.tail.material.opacity > 0.01;
    }
    stage.renderer.render(this.scene, camera); this.tell(up, danger, now, c);
    const end = clamp((p - 0.955) / 0.045), start = 1 - clamp(p / 0.04); stage.flood(end > 0 ? '#e9e2d2' : start > 0 ? '#fff6d8' : null, Math.max(end, start));
  }

  tell(up, danger, now, c) {
    const { marks: g, small } = this.stage, strong = Math.max(...up); if (strong < 0.02 && !danger) return;
    const all = [...this.near, this.hero].map((v, i) => ({ v, i, box: this.bounds(v), far: this.camera.position.z - v.m.position.z - SIZE[v.kind][2] / 2 })).filter((q) => q.box && q.far > 2).sort((a, b) => a.far - b.far), size = small ? 17 : 23, used = [], front = [];
    const covers = (box) => { const [l, t, r, b] = box, whole = (r - l) * (b - t); return front.some((o) => Math.max(0, Math.min(r, o[2]) - Math.max(l, o[0])) * Math.max(0, Math.min(b, o[3]) - Math.max(t, o[1])) > whole * 0.55); };
    for (const q of all) {
      if (covers(q.box)) continue; front.push(q.box);
      const hot = q.v === this.hero && danger > 0, [l, t, r, b] = q.box; g.globalAlpha = Math.max(strong, hot ? danger : 0) * clamp((58 - q.far) / 12); g.strokeStyle = hot ? '#dc2418' : COLOURS[q.v.kind]; g.lineWidth = hot ? 6 : r - l < 60 ? 2.5 : 4; g.strokeRect(l, t, r - l, b - t);
      const words = hot ? '' : up[0] > 0.02 ? `${q.v.kind} ${q.i + 1}` : `${q.v.kind} ${q.far > 30 ? 'far' : Math.round(q.far) + ' m'}`, room = [l - 4, t - size * 1.5, l + (hot ? 300 : words.length * size * 0.56 + 14), t + 4];
      if (r - l < 26 || used.some((o) => room[0] < o[2] && room[2] > o[0] && room[1] < o[3] && room[3] > o[1])) continue; used.push(room);
      if (words) this.stage.label(words, l - g.lineWidth / 2, t, COLOURS[q.v.kind], '#1c1a15', size);
    }
    if (up[1] > 0.02) { const near = all.filter((q) => q.far < 26); g.lineWidth = 3; g.setLineDash([10, 8]); g.strokeStyle = '#fff'; for (const q of near) { this.v.set(q.v.m.position.x, 0.03, q.v.m.position.z + SIZE[q.v.kind][2] / 2).project(this.camera); const x = (this.v.x + 1) / 2 * this.stage.w, y = (1 - this.v.y) / 2 * this.stage.h; g.globalAlpha = up[1]; g.beginPath(); g.moveTo(this.stage.w / 2 + (x - this.stage.w / 2) * 0.16, this.stage.h * 1.02); g.lineTo(x, y); g.stroke(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 5, 0, 7); g.fill(); } g.setLineDash([]); }
    if (danger) { const q = all.find((o) => o.v === this.hero); g.globalAlpha = danger; if (q) this.stage.label('Bike cutting in', q.box[0] - 3, q.box[1], '#dc2418', '#fff', small ? 24 : 38); g.strokeStyle = '#dc2418'; g.lineWidth = 14 + Math.sin(now * 9) * 4; g.strokeRect(0, 0, this.stage.w, this.stage.h); }
    g.globalAlpha = 1;
  }
}
