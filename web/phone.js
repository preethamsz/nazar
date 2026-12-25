/* 6. Phone. One ordinary phone turns around: the camera on its back, and what Nazar sees on its front. */
import * as THREE from './lib/three.js';
import { eye, lettered, paint, COLOURS } from './kit.js';
import { clamp, ease } from './world.js';

const W = 4.1, H = 1.92, D = 0.17;
function card(w, h, r) { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0); s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2); s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI); s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5); return s; }
function face(w, h, r) { const g = new THREE.ShapeGeometry(card(w, h, r), 14), at = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i) / w + 0.5, at.getY(i) / h + 0.5); return g; }

export class Phone {
  constructor(stage) {
    this.stage = stage; const scene = this.scene = new THREE.Scene(); scene.environment = stage.light; scene.environmentIntensity = 0.7; scene.background = new THREE.Color(0xffc21a);
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.2); sun.position.set(-4, 6, 7); scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xd9a21a, 1));
    const phone = this.phone = new THREE.Group(); scene.add(phone);
    const body = new THREE.Mesh(new THREE.ExtrudeGeometry(card(W, H, 0.26), { depth: D, bevelEnabled: true, bevelThickness: 0.035, bevelSize: 0.035, bevelSegments: 5, curveSegments: 14 }), new THREE.MeshStandardMaterial({ color: 0x1c1a15, roughness: 0.32, metalness: 0.65 })); body.position.z = -D / 2; phone.add(body);
    // the front: what Nazar sees
    this.sheet = document.createElement('canvas'); this.sheet.width = 1280; this.sheet.height = 600; this.view = new THREE.CanvasTexture(this.sheet); this.view.colorSpace = THREE.SRGBColorSpace; this.view.anisotropy = 4;
    const front = new THREE.Mesh(face(W - 0.1, H - 0.1, 0.22), new THREE.MeshBasicMaterial({ map: this.view, toneMapped: false })); front.position.z = D / 2 + 0.041; phone.add(front);
    // the back: painted like a truck, with the camera
    const c = document.createElement('canvas'); c.width = 1400; c.height = 656; const picture = new THREE.CanvasTexture(c); picture.colorSpace = THREE.SRGBColorSpace; picture.anisotropy = 8;
    const draw = () => { const g = c.getContext('2d'), w = c.width, h = c.height; g.fillStyle = '#c3281b'; g.fillRect(0, 0, w, h); const colours = ['#0f7f86', '#fff', '#ffd23f', '#1c1a15'], n = 28, s = w / n; for (let i = 0; i < n; i++) for (const [y, k] of [[0, 1], [h, -1]]) { g.fillStyle = colours[i % 4]; g.beginPath(); g.moveTo(i * s, y); g.lineTo((i + 1) * s, y); g.lineTo((i + 0.5) * s, y + k * 66); g.fill(); }
      g.textAlign = 'center'; g.lineJoin = 'round'; const put = (t, x, y, z, k) => { g.font = `${z}px Shrikhand, serif`; g.lineWidth = z * 0.16; g.strokeStyle = '#1c1a15'; g.strokeText(t, x + 6, y + 6); g.fillStyle = k; g.fillText(t, x, y); }; put('Horn OK Please', w * 0.36, 230, 104, '#ffd23f'); eye(g, w * 0.22, 385, 104, 0.6); eye(g, w * 0.5, 385, 104, -0.6); put('Nazar', w * 0.36, 560, 78, '#fff'); picture.needsUpdate = true; }; draw(); lettered.push(draw);
    const back = new THREE.Mesh(face(W - 0.06, H - 0.06, 0.24), new THREE.MeshStandardMaterial({ map: picture, roughness: 0.35 })); back.rotation.y = Math.PI; back.position.z = -D / 2 - 0.037; phone.add(back);
    const bump = new THREE.Mesh(new THREE.ExtrudeGeometry(card(0.92, 1.3, 0.24), { depth: 0.07, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 3 }), paint(0x24211a, { rough: 0.3, metal: 0.6 })); bump.position.set(-1.42, 0.06, -D / 2 - 0.12); phone.add(bump);
    for (const [x, y, r] of [[-1.42, 0.4, 0.23], [-1.42, -0.24, 0.23]]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 0.1, 40), paint(0xb9b6ac, { rough: 0.2, metal: 0.9 })), glass = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.82, r * 0.82, 0.105, 40), paint(0x0b0d10, { rough: 0.05, metal: 0.4 })), heart = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.4, 0.11, 30), paint(0x0a5f8a, { rough: 0.05, metal: 0.7 })); for (const m of [ring, glass, heart]) { m.rotation.x = Math.PI / 2; m.position.set(x, y, -D / 2 - 0.17); phone.add(m); } }
    this.camera = new THREE.PerspectiveCamera(30, 1.6, 0.05, 60); this.wy = 0; this.extra = 0;
  }

  screen() {
    const { stage } = this, g = this.sheet.getContext('2d'), w = 1280, h = 600, top = 60; if (stage.video.readyState > 1) g.drawImage(stage.video, 0, top, 1280, h, 0, 0, w, h); g.textBaseline = 'alphabetic';
    for (const one of stage.world.at(stage.frame).reverse()) { const [l, t, r, b] = one.box; if (b - t < 26 || !one.seen) continue; const c = COLOURS[one.name]; g.globalAlpha = one.grow; g.strokeStyle = c; g.lineWidth = 5; g.strokeRect(l, t - top, r - l, b - t); if (r - l > 44) stage.label(`${one.name} ${one.far > 30 || !one.sureMetres ? 'far' : Math.round(one.far) + ' m'}`, l - 2, t - top, c, '#1c1a15', 25, g); } g.globalAlpha = 1; this.view.needsUpdate = true;
  }

  press(x, y) { if (this.stage.ray(x, y, this.camera).intersectObject(this.phone, true).length) this.wy = (x > this.stage.w * 0.66 ? 1 : -1) * 15; }
  draw(p, dt, now) {
    const { stage, camera, phone } = this, slim = stage.w / stage.h < 1, come = ease(clamp((p - 0.01) / 0.13)), flip = ease(clamp((p - 0.34) / 0.22)), zoom = clamp((p - 0.8) / 0.19), z = zoom * zoom * zoom;
    this.wy *= Math.exp(-dt * 1.3); this.extra += this.wy * dt; if (Math.abs(this.wy) < 0.7) this.extra += (Math.round(this.extra / 6.28318) * 6.28318 - this.extra) * Math.min(1, dt * 3);
    const mx = stage.calm ? 0 : (stage.pointer.x / stage.w - 0.5), my = stage.calm ? 0 : (stage.pointer.y / stage.h - 0.5), still = 1 - ease(zoom), side = slim ? 0 : 1.2 * still;
    phone.rotation.set((0.1 + my * 0.3) * still + (1 - come) * 0.9, (Math.PI + 0.42) * (1 - flip) + (-0.34 * flip + mx * 0.5) * still + this.extra * still, (slim ? 0 : -0.05) * still); phone.position.set(side, (slim ? 0.75 : 0) * still - (1 - come) * 4 + Math.sin(now * 0.9) * 0.05 * still, 0);
    if (flip > 0.05) this.screen();
    camera.fov = 30; camera.aspect = stage.w / stage.h; const far = slim ? 16.6 : 8.3, close = Math.min((H / 2) / Math.tan(Math.PI / 12), (W / 2) / Math.tan(Math.PI / 12) / camera.aspect) * 0.8 + D; camera.position.set(0, 0, far + (close - far) * z); camera.lookAt(0, 0, 0); camera.updateProjectionMatrix();
    stage.renderer.render(this.scene, camera); const end = clamp((zoom - 0.86) / 0.14); stage.flood(end > 0 ? '#e9e2d2' : null, end);
  }
}
