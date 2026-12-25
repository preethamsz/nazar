/* The road from above. Every vehicle stands where the AI measured it, and wears the paint of the real one.
   The ground is the real road too: the video, laid flat with the same geometry that measures the metres. */
import * as THREE from './lib/three.js';
import { make, pack, paint, shadowUnder, SIZE, COLOURS } from './kit.js';

const FAR = 30;
const protos = new Map();
const ghost = new THREE.MeshStandardMaterial({ color: 0x4d4638, transparent: true, opacity: 0.2, roughness: 0.8, depthWrite: false });

function model(kind, colour) {
  if (!protos.has(kind)) protos.set(kind, pack(make(kind, 0xff00fe, kind === 'bike' ? { shirt: 0xfe00ff } : {})));
  const copy = new THREE.Group(), parts = [];
  for (const part of protos.get(kind).children) {
    const hex = part.material.color?.getHex(), own = hex === 0xff00fe || hex === 0xfe00ff;
    const mesh = new THREE.Mesh(part.geometry, own ? paint(kind === 'bike' && hex === 0xff00fe ? 0xc3281b : colour, { rough: part.material.roughness }) : part.material);
    mesh.castShadow = part.castShadow;
    copy.add(mesh);
    parts.push([mesh, mesh.material]);
  }
  return { copy, parts };
}

const mix = (a, b, t) => a + (b - a) * t;
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const ease = (t) => t * t * (3 - 2 * t);

/* the video, laid flat on the road */
export function flatRoad(picture) {
  const boxes = Array.from({ length: 16 }, () => new THREE.Vector4());
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { video: { value: picture }, lens: { value: 1229 }, up: { value: 1.3 }, horizon: { value: 260 }, ahead: { value: 480 }, size: { value: new THREE.Vector2(1280, 720) }, cut: { value: new THREE.Vector4(0, 0, 1, 1) }, boxes: { value: boxes }, strength: { value: 1 }, dark: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, light: { value: new THREE.Color() } },
    vertexShader: 'varying vec3 at; void main(){ vec4 p = modelMatrix * vec4(position,1.); at = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
    fragmentShader: `
      uniform sampler2D video; uniform float lens, up, horizon, ahead, strength; uniform vec2 size; uniform vec4 cut, boxes[16]; uniform vec3 dark, mid, light; varying vec3 at;
      void main(){
        float far = -at.z, x = ahead + lens * at.x / far, y = horizon + lens * up / far;
        if (far < 4. || x < 0. || x > size.x || y > size.y) discard;
        float keep = smoothstep(6.2, 8., far) * (1. - smoothstep(24., 42., far)) * smoothstep(0., 90., x) * smoothstep(0., 90., size.x - x);
        for (int i = 0; i < 16; i++) { vec4 b = boxes[i]; if (b.z > 0.) { vec2 d = max(b.xy - vec2(x, y), vec2(x, y) - b.zw); keep *= smoothstep(-6., 26., max(d.x, d.y)); } }
        vec3 c = texture2D(video, vec2(cut.x + cut.z * x / size.x, 1. - cut.y - cut.w * y / size.y)).rgb;
        float l = dot(c, vec3(.3, .59, .11));
        vec3 ink = l < .5 ? mix(dark, mid, smoothstep(.1, .5, l)) : mix(mid, light, smoothstep(.5, .8, l));      // printed in two colours
        gl_FragColor = vec4(ink, keep * strength * smoothstep(.13, .3, l));
        #include <colorspace_fragment>
      }` });
}

/* The normal AI lives in a pale paper world. Nazar's world is yellow, like an auto. */
const THEMES = {
  normal: { ground: 0xe9e2d2, line: 0x1c1a15, dark: 0x8d8574, mid: 0xc9c1ae, light: 0xffffff },
  nazar: { ground: 0xffc21a, line: 0x1c1a15, dark: 0x9a6a00, mid: 0xefa900, light: 0xfff6d8 }
};

export class World {
  constructor(light) {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(); this.scene.fog = new THREE.Fog(0xffffff, 36, 78);
    this.scene.environment = light; this.scene.environmentIntensity = 0.45;
    const sun = this.sun = new THREE.DirectionalLight(0xfff1d6, 2.3);
    sun.position.set(-9, 16, 3); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.03; sun.target.position.set(0, 0, -14);
    Object.assign(sun.shadow.camera, { left: -18, right: 18, top: 24, bottom: -24, near: 1, far: 60 });
    this.scene.add(sun, sun.target, new THREE.HemisphereLight(0xffffff, 0xcbb98d, 1.1));
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.ground.rotation.x = -Math.PI / 2; this.scene.add(this.ground);
    const shade = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), new THREE.ShadowMaterial({ opacity: 0.32, color: 0x3a2a00 }));
    shade.rotation.x = -Math.PI / 2; shade.position.set(0, 0.015, -22); shade.receiveShadow = true; shade.renderOrder = 2; this.scene.add(shade);
    this.camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 160);
    this.ink = new THREE.MeshBasicMaterial({ color: 0x1c1a15, transparent: true, opacity: 0.8, toneMapped: false });
    this.rings();
    this.me = pack(make('car', 0x24211a)); this.me.position.set(0.35, 0, 0.6); this.me.add(shadowUnder(1.7, 3.9, 0.35)); this.scene.add(this.me);
    this.things = []; this.trails = new THREE.Group(); this.scene.add(this.trails);
    this.paper = { ground: new THREE.Color(), dark: new THREE.Color(), mid: new THREE.Color(), light: new THREE.Color() };
    this.theme('normal', 1);
  }

  theme(name, amount = 1) {
    this.themed = name;
    const next = THEMES[name] || THEMES.nazar, c = new THREE.Color();
    for (const key of ['ground', 'dark', 'mid', 'light']) this.paper[key].lerp(c.set(next[key]), amount);
    this.ground.material.color.copy(this.paper.ground); this.scene.background.copy(this.paper.ground); this.scene.fog.color.copy(this.paper.ground);
    if (this.flat) for (const key of ['dark', 'mid', 'light']) this.flat.material.uniforms[key].value.copy(this.paper[key]);
  }

  rings() {
    const group = this.lines = new THREE.Group();
    for (const far of [10, 20, 30]) {
      const line = new THREE.Mesh(new THREE.RingGeometry(far - 0.045, far + 0.045, 72, 1, Math.PI * 0.27, Math.PI * 0.46), this.ink);
      line.rotation.x = -Math.PI / 2; line.position.y = 0.02; line.renderOrder = 3; group.add(line);
    }
    this.scene.add(group);
  }

  lay(picture) {
    this.flat = new THREE.Mesh(new THREE.PlaneGeometry(46, 40), flatRoad(picture));
    this.flat.rotation.x = -Math.PI / 2; this.flat.position.set(0, 0.01, -22); this.flat.renderOrder = 1;
    this.scene.add(this.flat); this.theme(this.themed);
  }

  load(drive) {
    for (const one of this.things) { this.scene.remove(one.copy); this.trails.remove(one.line); one.line.geometry.dispose(); one.line.material.dispose(); }
    this.drive = drive;
    this.lens = drive.width / 2 / Math.tan((drive.view * Math.PI) / 360);
    if (this.flat) { const u = this.flat.material.uniforms; u.lens.value = this.lens; u.up.value = drive.up; u.size.value.set(drive.width, drive.height); }
    this.things = drive.things.map((data) => {
      const { copy, parts } = model(data.name, data.paint), [w, , l] = SIZE[data.name], last = data.far.length - 1;
      const blob = shadowUnder(w, l, 0.42); copy.add(blob); copy.visible = false; copy.userData.thing = data;
      this.scene.add(copy);
      const line = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ color: COLOURS[data.name], transparent: true, opacity: 0.5, depthWrite: false, side: THREE.DoubleSide, vertexColors: true }));
      line.geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(48 * 6), 3)); line.geometry.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(48 * 8), 4));
      const index = []; for (let i = 0; i < 47; i++) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      line.geometry.setIndex(index); line.frustumCulled = false; line.position.y = 0.03; line.visible = false; this.trails.add(line);
      // do the two ways to measure agree around this moment? if not, the vehicle is drawn like a ghost
      const trust = data.agree.split('').map((_, i, all) => { const near = all.slice(Math.max(0, i - 14), i + 15); return near.filter((v) => v === '1').length / near.length; });
      const comes = data.side.map((s, i) => { const a = Math.max(0, i - 24), b = Math.min(last, i + 24); return s > 1.9 && (data.far[a] - data.far[b]) / Math.max(1, b - a) > 0.05; });
      return { data, copy, parts, line, trust, comes: comes.filter(Boolean).length > comes.length * 0.45, hop: 0, spin: 0, up: 0, wy: 0, isGhost: false };
    });
  }

  /* where is everything at this moment? frame may lie between two frames */
  at(frame) {
    const list = [];
    for (const one of this.things) {
      const d = one.data, i = frame - d.first, last = d.far.length - 1;
      if (i < 0 || i > last) { one.here = null; continue; }
      const a = Math.floor(i), b = Math.min(last, a + 1), t = i - a, side = mix(d.side[a], d.side[b], t), far = mix(d.far[a], d.far[b], t);
      const box = d.boxes[a].map((v, k) => mix(v, d.boxes[b][k], t)), fromStart = d.first === 0, toEnd = d.first + last >= this.drive.frames - 2, grow = ease(clamp(Math.min(fromStart ? 1 : (i + 1) / 7, toEnd ? 1 : (last - i + 1) / 7)));      // whoever is there when the video starts or ends doesn't need to pop up
      const p = Math.max(0, a - 6), q = Math.min(last, a + 6), drift = (d.side[q] - d.side[p]) / Math.max(1, q - p);
      one.here = { id: d.id, name: d.name, side, far, box, sure: d.sure[a], seen: d.seen[a] === '1', sureMetres: one.trust[a] > 0.5, grow, turn: mix(d.turn[a], d.turn[b], t), drift, index: a, one };
      list.push(one.here);
    }
    return this.list = list.sort((a, b) => a.far - b.far);
  }

  show(frame, dt, { trails = true, reach = 62, growth = 1 } = {}) {
    const list = this.at(frame);
    if (this.flat) {
      const u = this.flat.material.uniforms, f = clamp(Math.round(frame), 0, this.drive.frames - 1);
      u.horizon.value = this.drive.horizon[f]; u.ahead.value = this.drive.ahead[f];
      const own = this.drive.driver?.[f];
      u.boxes.value.forEach((v, i) => { const b = i === 15 ? own && [own[0] - 30, own[1], own[2] + 40, own[3] + 40] : list[i]?.box; b ? v.set(...b) : v.set(0, 0, 0, 0); });
    }
    for (const one of this.things) {
      const h = one.here;
      one.copy.visible = !!h && h.far < reach && growth > 0; one.line.visible = false;
      if (!one.copy.visible) continue;
      const [, , long] = SIZE[h.name];
      // the measured point is the nearest side of the vehicle, so its middle is half a length further away
      const z = -(h.far + long * 0.5 * Math.cos((h.turn * Math.PI) / 180) * (h.far < 60 ? 1 : 0));
      one.spin += one.wy * dt; one.wy *= Math.exp(-dt * 1.6); one.up += -16 * dt; one.hop = Math.max(0, one.hop + one.up * dt); if (one.hop === 0) one.up = one.up < -1.5 ? -one.up * 0.42 : 0;
      if (Math.abs(one.wy) < 0.6) { const rest = Math.round(one.spin / (Math.PI * 2)) * Math.PI * 2; one.spin += (rest - one.spin) * Math.min(1, dt * 5); }
      one.copy.position.set(h.side, one.hop, z);
      one.copy.rotation.y = (one.comes ? Math.PI : 0) - Math.sign(h.drift || 1) * (h.turn > 16 ? h.turn : 0) * (Math.PI / 180) + one.spin;
      one.copy.scale.setScalar(Math.max(0.001, h.grow * growth));
      const pale = !h.sureMetres;
      if (pale !== one.isGhost) { one.isGhost = pale; for (const [mesh, own] of one.parts) mesh.material = pale ? ghost : own; }
      if (trails && !pale && h.far < FAR + 6) this.trail(one, h);
    }
    return list;
  }

  trail(one, h) {
    const d = one.data, place = one.line.geometry.attributes.position, colour = one.line.geometry.attributes.color, count = 48;
    for (let i = 0; i < count; i++) {
      const k = clamp(h.index - (count - 1 - i), 0, d.far.length - 1), n = Math.min(d.far.length - 1, k + 1), x = d.side[k], z = -d.far[k];
      let dx = d.side[n] - x, dz = -d.far[n] - z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l; const w = 0.09;
      place.setXYZ(i * 2, x - dz * w, 0, z + dx * w); place.setXYZ(i * 2 + 1, x + dz * w, 0, z - dx * w);
      const a = h.index - (count - 1 - i) < 0 ? 0 : i / count; colour.setXYZW(i * 2, 1, 1, 1, a); colour.setXYZW(i * 2 + 1, 1, 1, 1, a);
    }
    place.needsUpdate = colour.needsUpdate = true; one.line.visible = true;
  }

  push(one) { one.up = 5.2; one.hop = Math.max(one.hop, 0.01); one.wy += (Math.random() < 0.5 ? -1 : 1) * (9 + Math.random() * 6); }

  /* screen place of something on the road, in 0..1 */
  screen(side, up, far, out = new THREE.Vector3()) { out.set(side, up, -far).project(this.camera); return [(out.x + 1) / 2, (1 - out.y) / 2, out.z < 1]; }
}
