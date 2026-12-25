/* 5. Names. The eight kinds Nazar knows, on a turning ring. Drag it, or click a vehicle to give it a push. */
import * as THREE from './lib/three.js';
import { make, pack, shadowUnder, SIZE } from './kit.js';
import { LESSONS } from './dust.js';
import { clamp, ease } from './world.js';

const KINDS = ['auto', 'bike', 'car', 'bus', 'truck', 'cycle', 'person', 'animal'], ROOM = { auto: '#ffc21a', bike: '#ff8fcf', car: '#7cc8f7', bus: '#ff6a55', truck: '#f09a45', cycle: '#8be077', person: '#f4ead2', animal: '#c0a6ff' };
const FIT = { auto: 1.42, bike: 1.6, car: 1.06, bus: 0.5, truck: 0.55, cycle: 1.6, person: 1.62, animal: 1.5 }, STEP = (Math.PI * 2) / KINDS.length;

export class Ring {
  constructor(stage) {
    this.stage = stage; const scene = this.scene = new THREE.Scene(); scene.environment = stage.light; scene.environmentIntensity = 0.55; scene.background = new THREE.Color(ROOM.auto);
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.5); sun.position.set(-5, 9, 7); sun.castShadow = true; sun.shadow.mapSize.set(1536, 1536); sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -10, far: 34 }); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xcbb98d, 1));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.24 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
    this.camera = new THREE.PerspectiveCamera(30, 1.6, 0.1, 120); this.wheel = new THREE.Group(); this.wheel.position.z = -4.9; scene.add(this.wheel);
    this.items = KINDS.map((kind, i) => { const holder = new THREE.Group(), m = pack(make(kind, undefined, kind === 'bike' ? { friend: 0xe58a17 } : {})); m.scale.setScalar(FIT[kind]); m.add(shadowUnder(SIZE[kind][0], SIZE[kind][2], 0.3)); holder.add(m); holder.rotation.y = i * STEP; m.position.z = 4.9; this.wheel.add(holder); return { kind, m, spin: 0, wy: 0, hop: 0, vy: 0 }; });
    this.off = 0; this.speed = 0; this.grip = null; this.turn = 0; this.room = new THREE.Color(); this.title = document.querySelector('#kind h2'); this.words = document.querySelector('#kind p'); this.shown = null;
  }

  tell(kind) {
    if (kind === this.shown) return; this.shown = kind; const { road } = this.stage.facts, there = road?.there[kind];
    this.title.textContent = kind[0].toUpperCase() + kind.slice(1);
    const n = (many) => many.toLocaleString('en');
    this.words.textContent = `${n(LESSONS[kind])} of them in the training photos.${there ? ` In the exam, the normal AI found ${n(road.right.normal[kind])} of ${n(there)}. Nazar found ${n(Object.values(road.right).at(-1)[kind])}.` : ''}`;
  }

  press(x, y, e) { const ray = this.stage.ray(x, y, this.camera); let best = null; for (const one of this.items) { const hit = ray.intersectObject(one.m, true)[0]; if (hit && (!best || hit.distance < best[0])) best = [hit.distance, one]; } this.grip = { x, y, last: x, when: performance.now(), hit: best?.[1], moved: 0 }; }
  move(x, y, e) { const g = this.grip; if (!g) return; if (e.pointerType === 'touch' && Math.abs(y - g.y) > Math.abs(x - g.x) + 8) { this.grip = null; return; } const t = performance.now(), d = (x - g.last) / this.stage.w; this.off -= d * 3.1; this.speed = -d * 3.1 / Math.max(0.008, (t - g.when) / 1000); g.moved += Math.abs(x - g.last); g.last = x; g.when = t; }
  lift(x) { const g = this.grip; this.grip = null; if (!g) return; if (g.moved < 6 && g.hit) { g.hit.wy = (x > this.stage.w * 0.6 ? 1 : -1) * 14; g.hit.vy = 4.4; this.speed = 0; } else if (performance.now() - g.when > 90) this.speed = 0; }

  leave() { this.title.parentElement.style.opacity = 0; document.getElementById('spin').style.opacity = 0; }

  draw(p, dt, now) {
    const { stage, camera } = this, slim = stage.w / stage.h < 1, walk = clamp((p - 0.1) / 0.78) * (KINDS.length - 1), whole = Math.floor(walk), at = Math.min(KINDS.length - 1, whole + ease(clamp((walk - whole - 0.22) / 0.56)));
    if (!this.grip) { this.off += this.speed * dt; this.speed *= Math.exp(-dt * 2.6); if (Math.abs(this.speed) < 0.7) this.off += (Math.round(this.off) - this.off) * Math.min(1, dt * 6); }
    const goal = at + this.off; this.turn += (goal - this.turn) * (stage.calm ? 1 : Math.min(1, dt * 12)); const i = ((Math.round(this.turn) % 8) + 8) % 8, kind = KINDS[i];
    this.wheel.rotation.y = -this.turn * STEP; this.scene.background.lerp(this.room.set(ROOM[kind]), Math.min(1, dt * 6)); this.tell(kind);
    const come = ease(clamp(p / 0.08)), go = ease(clamp((p - 0.93) / 0.07));
    this.items.forEach((one, k) => {
      const near = Math.cos((k - this.turn) * STEP), d = ((((k - this.turn) % 8) + 12) % 8) - 4, room = slim ? 1 : clamp((d + 0.95) / 0.5) * clamp((3.8 - d) / 0.5); one.vy -= 14 * dt; one.hop = Math.max(0, one.hop + one.vy * dt); if (!one.hop) one.vy = one.vy < -1.2 ? -one.vy * 0.42 : 0; one.wy *= Math.exp(-dt * 1.25); one.spin += one.wy * dt; if (Math.abs(one.wy) < 0.6) one.spin += (Math.round(one.spin / 6.28318) * 6.28318 - one.spin) * Math.min(1, dt * 3);
      one.m.position.y = one.hop - go * 6; one.m.rotation.y = Math.PI + 0.62 + one.spin + (stage.calm ? 0 : Math.sin(now * 0.6 + k) * 0.05) + this.turn * 0.0; one.m.scale.setScalar(FIT[one.kind] * (0.62 + 0.38 * ease(clamp((near - 0.72) / 0.28))) * come * ease(room) + 0.0001); one.m.visible = room > 0;
    });
    camera.fov = slim ? 51 : 30; camera.aspect = stage.w / stage.h; camera.position.set(0, 2.5, 8.6); camera.lookAt(0, 0.86, -0.6); slim ? camera.setViewOffset(stage.w, stage.h, 0, -stage.h * 0.1, stage.w, stage.h) : camera.setViewOffset(stage.w, stage.h, -stage.w * 0.2, -stage.h * 0.05, stage.w, stage.h); camera.updateProjectionMatrix();
    stage.renderer.render(this.scene, camera); const kindBox = this.title.parentElement; kindBox.style.opacity = come * (1 - go); stage.flood(go > 0 ? '#ffc21a' : null, clamp((go - 0.5) * 2)); document.getElementById('spin').style.opacity = come * (1 - go);
  }
}
