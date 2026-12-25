/* 1. Look. The road video fills the page. A drop of liquid follows the mouse, and inside it you see what the AI sees.
   When you scroll, the whole road closes like an eye. */
import * as THREE from './lib/three.js';
import { COLOURS } from './kit.js';
import { clamp, ease } from './world.js';

const DROPS = 24;

export class Hero {
  constructor(stage) {
    this.stage = stage;
    this.drops = Array.from({ length: DROPS }, (_, i) => ({ x: -999, y: -999, vx: 0, vy: 0, r: 0, life: i < 7 ? 1 : 0, kind: i < 7 ? 'body' : 'splash' }));
    this.sheet = document.createElement('canvas'); this.sheet.width = 1280; this.sheet.height = 720;
    this.sight = new THREE.CanvasTexture(this.sheet); this.sight.colorSpace = THREE.SRGBColorSpace; this.sight.generateMipmaps = false; this.sight.minFilter = THREE.LinearFilter;
    this.look = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { video: { value: stage.picture }, sight: { value: this.sight }, drops: { value: Array.from({ length: DROPS }, () => new THREE.Vector3()) }, res: { value: new THREE.Vector2(1, 1) }, cover: { value: new THREE.Vector2(1, 1) }, shift: { value: new THREE.Vector2(0, 0) }, time: { value: 0 }, lid: { value: new THREE.Vector4(1, 1, 0, 0) } },
      vertexShader: 'varying vec2 at; void main(){ at = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: `
        uniform sampler2D video, sight; uniform vec3 drops[${DROPS}]; uniform vec2 res, cover, shift; uniform float time; uniform vec4 lid; varying vec2 at;
        float field(vec2 p){ float s = 0.; for (int i = 0; i < ${DROPS}; i++) { vec3 d = drops[i]; vec2 v = p - d.xy; s += d.z * d.z / (dot(v, v) + 1.); } return s; }
        void main(){
          vec2 p = at * res;
          // the lid: two curves that meet, like a painted eye
          vec2 e = p - lid.zw; float curve = 1. - (e.x * e.x) / (lid.x * lid.x), open = lid.y * curve - abs(e.y);
          float rim = max(5., lid.y * .035);
          if (open < -rim || curve < -.02 && lid.y < res.y) discard;
          vec2 w = vec2(sin(p.y * .011 + time * 1.7) + sin(p.y * .027 - time * 1.1), cos(p.x * .012 - time * 1.4) + cos(p.x * .029 + time * .9)) * 5.;
          float f = field(p + w), inside = smoothstep(.97, 1.03, f);
          vec2 slope = vec2(field(p + w + vec2(3., 0.)) - f, field(p + w + vec2(0., 3.)) - f);
          float edge = exp(-abs(f - 1.) * 7.5);
          vec2 q = ((p + normalize(slope + 1e-6) * edge * 30. * inside) / res - .5) * cover + .5 + shift;
          vec3 raw = texture2D(video, q).rgb, c = pow(raw, vec3(2.2));             // three.js hands over video colours as they are
          float l = dot(raw, vec3(.3, .59, .11));
          vec3 ink = vec3(.011, .0095, .006), deep = vec3(.62, .3, .0), yellow = vec3(1., .54, .012), pale = vec3(1., .93, .68);
          vec3 seen = l < .3 ? mix(ink, deep, smoothstep(.06, .3, l)) : l < .56 ? mix(deep, yellow, smoothstep(.3, .56, l)) : mix(yellow, pale, smoothstep(.56, .92, l));
          vec4 marks = texture2D(sight, q); seen = mix(seen, marks.rgb, marks.a);
          vec3 result = mix(c, seen, inside);
          float shine = smoothstep(.35, 1., edge) * step(1., f);
          result = mix(result, vec3(1., .97, .85), shine * .55);
          result *= 1. - .35 * smoothstep(.25, 1., edge) * (1. - inside);                  // a soft shadow outside the drop
          result = mix(vec3(.011, .0095, .006), result, smoothstep(-1., 1., open - rim * .2));
          gl_FragColor = vec4(result, smoothstep(-rim, -rim + 2., open));
          #include <colorspace_fragment>
        }` });
    this.scene = new THREE.Scene(); this.scene.add(Object.assign(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.look), { frustumCulled: false }));
    this.camera = new THREE.Camera(); this.drawn = -1; this.gaze = { id: 0, until: 0, x: 0, y: 0 };
  }

  resize() {
    const { w, h } = this.stage, wide = w / h, film = 16 / 9, u = this.look.uniforms;
    u.res.value.set(w, h); wide > film ? u.cover.value.set(1, film / wide) : u.cover.value.set(wide / film, 1);
    this.pan = wide < 1.2 ? -0.1 : 0;
    u.shift.value.set(this.pan, wide > film ? (1 - film / wide) * 0.2 : 0);
  }

  /* from a place in the video (pixels) to a place on the screen (pixels, y up) */
  place(x, y) { const u = this.look.uniforms; return [((x / 1280 - 0.5 - u.shift.value.x) / u.cover.value.x + 0.5) * this.stage.w, ((1 - y / 720 - 0.5 - u.shift.value.y) / u.cover.value.y + 0.5) * this.stage.h]; }

  /* the boxes, drawn on their own sheet that lies over the video */
  drawSight() {
    const { stage } = this, f = Math.round(stage.frame); if (f === this.drawn || !stage.world) return; this.drawn = f;
    const g = this.sheet.getContext('2d'); g.clearRect(0, 0, 1280, 720); g.lineJoin = 'round'; g.textBaseline = 'middle';
    const list = stage.world.at(f).filter((h) => h.seen && h.box[3] - h.box[1] > 22).reverse();
    for (const h of list) {
      const [l, t, r, b] = h.box, c = COLOURS[h.name], big = Math.min(r - l, b - t) > 60; g.globalAlpha = h.grow;
      g.fillStyle = c; g.globalAlpha = 0.3 * h.grow; g.fillRect(l, t, r - l, b - t); g.globalAlpha = h.grow; g.strokeStyle = c; g.lineWidth = big ? 4 : 2.5; g.strokeRect(l, t, r - l, b - t);
    }
    for (const h of list) {
      const [l, t, r, b] = h.box; if (Math.min(r - l, b - t) < 34) continue;
      const words = `${h.name} ${h.far > 30 || !h.sureMetres ? '' : Math.round(h.far) + ' m'}`.trim(); g.globalAlpha = h.grow; g.font = '700 21px "Anek Latin", sans-serif';
      const w = g.measureText(words).width + 14; g.fillStyle = COLOURS[h.name]; g.fillRect(l - 2, t - 27, w, 28); g.fillStyle = '#1c1a15'; g.fillText(words, l + 5, t - 12);
    }
    g.globalAlpha = 1; this.sight.needsUpdate = true;
  }

  splash(x, y, count, force) {
    for (const d of this.drops) { if (count <= 0) break; if (d.kind !== 'splash' || d.life > 0) continue; const a = Math.random() * 7, v = force * (0.4 + Math.random()); Object.assign(d, { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, size: 16 + Math.random() * 34 }); count--; }
  }

  flow(dt, now) {
    const { stage } = this, p = stage.pointer, base = clamp(Math.min(stage.w, stage.h) * 0.2, 74, 190), body = this.drops;
    let x = p.x, y = stage.h - p.y;
    if (!p.used || now - p.when > 4 || p.y > stage.h) {                 // nobody moves the mouse: the eye looks at one vehicle after the other
      const list = stage.world ? stage.world.at(stage.frame).filter((h) => h.far < 34 && h.box[3] - h.box[1] > 40) : [];
      let one = list.find((h) => h.id === this.gaze.id);
      if (!one || now > this.gaze.until) { const other = list.filter((h) => h.id !== this.gaze.id); one = other[Math.floor(Math.random() * other.length)] || one; this.gaze.until = now + 2.6; if (one) this.gaze.id = one.id; }
      [x, y] = one ? this.place((one.box[0] + one.box[2]) / 2, (one.box[1] + one.box[3]) / 2) : [stage.w * 0.4, stage.h * 0.6];
    }
    const steps = Math.max(1, Math.ceil(dt / 0.012)), h = dt / steps;
    for (let s = 0; s < steps; s++) body.forEach((d, i) => {
      if (d.kind === 'body') {
        const goal = i ? body[i - 1] : { x, y }, stiff = i ? 95 - i * 7 : 70, soft = i ? 12 : 11;
        if (d.x < -900) { d.x = -80; d.y = stage.h * 0.6; }
        d.vx += ((goal.x - d.x) * stiff - d.vx * soft) * h; d.vy += ((goal.y - d.y) * stiff - d.vy * soft) * h; d.x += d.vx * h; d.y += d.vy * h;
        d.r = base * (i ? 0.66 * 0.8 ** (i - 1) : 0.92) * this.size;
      } else if (d.life > 0) {
        d.life -= h * 0.85; d.vx += (body[0].x - d.x) * 1.6 * h; d.vy += (body[0].y - d.y) * 1.6 * h; d.vx *= 1 - 1.5 * h; d.vy *= 1 - 1.5 * h; d.x += d.vx * h; d.y += d.vy * h; d.r = d.size * ease(clamp(d.life)) * this.size;
      } else d.r = 0;
    });
    const speed = Math.hypot(body[0].vx, body[0].vy); if (speed > 1500 && Math.random() < dt * 16) this.splash(body[1].x, body[1].y, 1, 260);
    this.look.uniforms.drops.value.forEach((v, i) => v.set(body[i].x, body[i].y, body[i].r));
  }

  draw(p, dt, now) {
    const { stage } = this, u = this.look.uniforms, shut = ease(clamp((p - 0.46) / 0.42));
    this.size = ease(clamp((now - (this.begin ??= now) - 1.1) / 0.9)) * (1 - clamp((p - 0.4) / 0.2));
    this.drawSight(); this.flow(dt, now); u.time.value = now;
    // wide open: the curves lie outside the screen. Then they come together, and the eye blinks shut.
    const w = stage.w, h = stage.h, wide = shut === 0 ? w * 40 : THREE.MathUtils.lerp(w * 1.1, Math.min(w, h * 1.7) * 0.36, shut), tall = shut === 0 ? h * 40 : THREE.MathUtils.lerp(h * 0.95, Math.min(w, h * 1.7) * 0.2, shut) * (1 - ease(clamp((p - 0.88) / 0.1)));
    u.lid.value.set(wide, tall, w * 0.5, h * 0.5);
    if (shut > 0) stage.acts.dust.draw(0, dt, now);
    stage.renderer.autoClear = shut === 0; if (tall > 1) stage.renderer.render(this.scene, this.camera); stage.renderer.autoClear = true;
  }

  press(x, y) { this.splash(this.drops[0].x, this.drops[0].y, 9, 620); }
}
