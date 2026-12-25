/* 2. Missing. An auto stands on a yellow stage. The normal AI only guesses, so the auto falls apart into dust.
   Then we fly through its lessons, and at the end the dust becomes an auto again. */
import * as THREE from './lib/three.js';
import { make, pack, shadowUnder, COLOURS, YELLOW } from './kit.js';
import { clamp, ease } from './world.js';

/* the four best guesses of the normal AI when it looked at the autos in our clip (exam/results and drive) */
const GUESSES = [['car', 67], ['truck', 30], ['person', 29], ['parking meter', 25]];
/* how many of each kind are marked on the 39,680 photos that Nazar learned from (training/3_teach_from_a_car.ipynb) */
export const LESSONS = { auto: 29669, bike: 103410, car: 80357, bus: 16988, truck: 23842, cycle: 2904, person: 70846, animal: 5381 };
const LONG = 90;

const ORDER = `
  float dice1(vec3 p){ return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
  float order(vec3 p){ vec3 c = floor(p * 26.) / 26.; return clamp((c.z + 1.42) / 2.86, 0., 1.) * .62 + dice1(c) * .2; }`;

export class Dust {
  constructor(stage) {
    this.stage = stage;
    const scene = this.scene = new THREE.Scene(); scene.environment = stage.light; scene.environmentIntensity = 0.55; scene.background = new THREE.Color(0xe9e2d2);
    this.camera = new THREE.PerspectiveCamera(30, 1.6, 0.05, 260);
    const sun = new THREE.DirectionalLight(0xfff3dc, 2.5); sun.position.set(-4, 7, -5); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, far: 24 });
    scene.add(sun, new THREE.HemisphereLight(0xffffff, 0xd9a21a, 0.9)); this.sun = sun;
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.ShadowMaterial({ opacity: 0.3, color: 0x5a3a00 })); this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; scene.add(this.floor);

    this.set = { gone: { value: 0 }, back: { value: 0 }, forming: { value: 0 }, time: { value: 0 }, fly: { value: 0 }, grain: { value: 1 } };
    this.spin = new THREE.Group(); scene.add(this.spin);
    const auto = this.auto = pack(make('auto')); this.spin.add(auto); this.spin.add(this.blob = shadowUnder(1.35, 2.7, 0.4));
    for (const part of auto.children) part.material = this.crumble(part.material);
    this.spin.add(this.grains(auto, stage.small ? 15000 : 40000));
    this.tunnel(); this.wy = 0; this.vy = 0; this.hop = 0; this.extra = 0; this.travel = 0;
    this.dark = new THREE.Color(0x14120d); this.paper = new THREE.Color(0xe9e2d2); this.bright = new THREE.Color(0xffc21a); this.white = new THREE.Color(0xfff6d8);
  }

  /* the solid auto loses its small blocks in the same order as the dust appears */
  crumble(old) {
    const next = old.clone();
    next.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { gone: this.set.gone, back: this.set.back, forming: this.set.forming });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHere;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvHere = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHere; uniform float gone, back, forming; ${ORDER}`)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nfloat turnNow = order(vHere); if (forming < .5 ? turnNow < gone * 1.1 - .02 : turnNow > back * 1.3 - .3) discard;')
        .replace('#include <opaque_fragment>', '#include <opaque_fragment>\nfloat near = forming < .5 ? (turnNow - gone * 1.1 + .02) : (back * 1.3 - .3 - turnNow); if (gone > .001) gl_FragColor.rgb = mix(vec3(1., .93, .66) * 1.2, gl_FragColor.rgb, smoothstep(0., .045, near));');
    };
    next.customProgramCacheKey = () => 'crumble'; next.side = THREE.DoubleSide;
    return next;
  }

  grains(auto, count) {
    auto.updateMatrixWorld(true);
    const parts = auto.children.map((mesh) => { const s = new THREE.MeshSurfaceSampler(mesh).build(); return [s, s.distribution[s.distribution.length - 1], mesh.material.color.clone(), mesh.material.transparent]; }).filter((p) => !p[3]);
    const all = parts.reduce((sum, p) => sum + p[1], 0), at = new Float32Array(count * 3), out = new Float32Array(count * 3), paint = new Float32Array(count * 3), dice = new Float32Array(count * 4), p = new THREE.Vector3(), n = new THREE.Vector3();
    let i = 0;
    for (const [sampler, area, colour] of parts) for (let k = Math.round((area / all) * count); k > 0 && i < count; k--, i++) {
      sampler.sample(p, n); p.toArray(at, i * 3); n.toArray(out, i * 3);
      const light = 0.62 + 0.45 * Math.max(0, n.x * -0.42 + n.y * 0.75 + n.z * -0.5); paint.set([colour.r * light, colour.g * light, colour.b * light], i * 3); dice.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
    }
    const shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.BufferAttribute(at, 3)); shape.setAttribute('out1', new THREE.BufferAttribute(out, 3)); shape.setAttribute('paint', new THREE.BufferAttribute(paint, 3)); shape.setAttribute('dice', new THREE.BufferAttribute(dice, 4));
    const points = this.points = new THREE.Points(shape, new THREE.ShaderMaterial({
      uniforms: this.set, toneMapped: false,
      vertexShader: `
        uniform float gone, back, forming, time, fly, grain; attribute vec3 out1, paint; attribute vec4 dice; varying vec3 vPaint; varying float vGone; ${ORDER}
        vec3 swirl(vec3 p, float t){ return vec3(sin(p.y * 2.1 + t) + sin(p.z * 3.3 - t * .7), sin(p.z * 2.4 + t * 1.1) + sin(p.x * 3.1 + t * .6), sin(p.x * 2.2 - t * .9) + sin(p.y * 2.9 + t * .5)); }
        void main(){
          float when = order(position), a = forming < .5 ? clamp((gone * 1.1 - when) / .5, 0., 1.) : 1. - clamp((back * 1.3 - when) / .3, 0., 1.);
          float s = a * a * (3. - 2. * a); vec3 p = position + out1 * s * .3 + swirl(position * 1.3 + dice.yzw * .7, time * .55) * s * (.16 + .5 * s);
          p += forming < .5 ? vec3(1.1, .8, .5) * s * s * (.8 + dice.y * 3.4) : vec3((dice.x - .5) * 5., (dice.y - .4) * 4., (dice.z - .5) * 6.) * s;
          p = mix(p, p * 1.6 + vec3(0., 0., 8. + dice.w * 26.), fly * fly);
          vec4 e = modelViewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e;
          float seen = forming < .5 ? step(when, gone * 1.1) : step(back * 1.3 - .3, when) * smoothstep(0., .12, back);
          gl_PointSize = grain * (.7 + dice.x * .9) * seen * (1. - .55 * s) / max(.4, -e.z); vPaint = paint; vGone = s;
        }`,
      fragmentShader: 'varying vec3 vPaint; varying float vGone; void main(){ gl_FragColor = vec4(mix(vPaint, max(vPaint, vec3(1., .62, .05) * (.35 + dot(vPaint, vec3(.5)))), vGone * .75), 1.);\n#include <colorspace_fragment>\n}'.replace('dot(vPaint, vec3(.5))', '(vPaint.r + vPaint.g + vPaint.b) * .5') }));
    points.frustumCulled = false; return points;
  }

  /* one small sheet with pictures of every kind, for the photos in the tunnel */
  photos() {
    const { renderer, light } = this.stage, w = 256, h = 176, cols = 4, rows = 4, target = new THREE.WebGLRenderTarget(w * cols, h * rows, { colorSpace: THREE.SRGBColorSpace, samples: 4 });
    const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, w / h, 0.1, 80), kinds = ['auto', 'auto', 'auto', 'bike', 'bike', 'bike', 'bike', 'car', 'car', 'car', 'truck', 'truck', 'bus', 'cycle', 'person', 'animal'], skies = [0xb9c4c2, 0xc9bda4, 0x9fb0b4, 0xd3c7ab, 0x8f9a94];
    scene.environment = light; scene.environmentIntensity = 0.7; const sun = new THREE.DirectionalLight(0xfff0d8, 2); sun.position.set(-3, 6, -4); scene.add(sun);
    const road = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), new THREE.MeshStandardMaterial({ color: 0x5f5c55, roughness: 1 })); road.rotation.x = -Math.PI / 2; scene.add(road);
    const paints = [YELLOW, 0xb5342b, 0xe9e9e4, 0x3d6b9e, 0x3a3a3a], size = { auto: 5.6, bike: 4.6, car: 7.6, truck: 13.5, bus: 16, cycle: 4.4, person: 4.4, animal: 5 };
    const old = renderer.getRenderTarget(); target.scissorTest = true;
    kinds.forEach((kind, i) => {
      const one = pack(make(kind, kind === 'auto' ? undefined : kind === 'bike' ? 0x2b2b2b : paints[(i * 2) % 5], { shirt: [0xb03a5b, 0x2f6fb0, 0xe58a17, 0x3d8b6d][i % 4], friend: i % 3 === 0 ? 0xd8a13a : 0 })); one.rotation.y = 0.5 + i * 2.4; scene.add(one);
      scene.background = new THREE.Color(skies[i % 5]); cam.position.set(0, size[kind] * 0.52, -size[kind]); cam.lookAt(0, kind === 'bus' || kind === 'truck' ? 1.1 : 0.75, 0);
      target.viewport.set((i % cols) * w, Math.floor(i / cols) * h, w, h); target.scissor.set((i % cols) * w, Math.floor(i / cols) * h, w, h); renderer.setRenderTarget(target); renderer.render(scene, cam); scene.remove(one);
    });
    renderer.setRenderTarget(old); return [target.texture, kinds, cols, rows];
  }

  tunnel() {
    const group = this.tube = new THREE.Group(); this.scene.add(group); group.visible = false;
    const [sheet, cells, cols, rows] = this.photos(), many = this.stage.small ? 150 : 300, names = Object.keys(LESSONS), sum = Object.values(LESSONS).reduce((a, b) => a + b);
    const pick = () => { let r = Math.random() * sum; for (const n of names) { r -= LESSONS[n]; if (r <= 0) return n; } return 'bike'; };
    this.fly = { travel: { value: 0 }, speed: { value: 0 }, show: { value: 0 }, sheet: { value: sheet } };
    const card = new THREE.InstancedBufferGeometry(); card.index = new THREE.PlaneGeometry(1, 1).index; const flat = new THREE.PlaneGeometry(1, 1); card.setAttribute('position', flat.attributes.position); card.setAttribute('uv', flat.attributes.uv);
    const place = new Float32Array(many * 4), cell = new Float32Array(many * 2), tint = new Float32Array(many * 3), c = new THREE.Color(), hue = COLOURS;
    for (let i = 0; i < many; i++) { const kind = pick(), mine = cells.map((k, n) => [k, n]).filter((q) => q[0] === kind), n = mine[Math.floor(Math.random() * mine.length)][1]; place.set([i * 2.39996 + Math.random() * 0.3, 3.1 + Math.random() * 2.6, (i + Math.random()) / many, 0.85 + Math.random() * 0.55], i * 4); cell.set([n % cols, Math.floor(n / cols)], i * 2); c.set(hue[kind]).toArray(tint, i * 3); }
    card.setAttribute('place', new THREE.InstancedBufferAttribute(place, 4)); card.setAttribute('cell', new THREE.InstancedBufferAttribute(cell, 2)); card.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3)); card.instanceCount = many;
    const cards = new THREE.Mesh(card, new THREE.ShaderMaterial({
      uniforms: this.fly, side: THREE.DoubleSide, transparent: true, toneMapped: false,
      vertexShader: `uniform float travel, speed; attribute vec4 place; attribute vec2 cell; attribute vec3 tint; varying vec2 at; varying vec2 vCell; varying vec3 vTint; varying float far;
        void main(){ at = uv; vCell = cell; vTint = tint; float z = mod(place.z * ${LONG}. + travel, ${LONG}.) - ${LONG - 4}.; vec2 dir = vec2(cos(place.x), sin(place.x));
          vec3 right = normalize(vec3(-dir.y, dir.x, 0.)); if (right.x < 0.) right = -right; vec3 up = normalize(cross(vec3(-dir * .5, .86), right)); 
          vec3 p = vec3(dir * place.y, z) + right * position.x * 2.1 * place.w + up * position.y * 1.45 * place.w; p.z += position.y * speed * .5; far = -z; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform sampler2D sheet; uniform float show; varying vec2 at; varying vec2 vCell; varying vec3 vTint; varying float far;
        void main(){ vec2 e = min(at, 1. - at); vec3 c = texture2D(sheet, (vCell + mix(vec2(.02), vec2(.98), at)) / vec2(${cols}., ${rows}.)).rgb; vec2 b = min(at - vec2(.17, .14), vec2(.83, .84) - at) * vec2(1.45, 1.); float box = min(b.x, b.y);
          if (box > 0. && box < .035) c = vTint; if (e.x < .018 || e.y < .026) c = vec3(.94, .9, .8); gl_FragColor = vec4(c * .95, show * smoothstep(${LONG - 6}., ${LONG - 40}., far) * smoothstep(-3., 1., far));
          #include <colorspace_fragment>
        }` })); cards.frustumCulled = false; group.add(cards);
    const lines = this.stage.small ? 500 : 1100, at = new Float32Array(lines * 6), code = new Float32Array(lines * 8), shade = new Float32Array(lines * 6);
    for (let i = 0; i < lines; i++) { const a = Math.random() * 7, r = 2.2 + Math.random() ** 0.6 * 9, o = Math.random(); c.set(hue[pick()]); for (const k of [0, 1]) { code.set([a, r, o, k], (i * 2 + k) * 4); c.toArray(shade, (i * 2 + k) * 3); } }
    const lined = new THREE.BufferGeometry(); lined.setAttribute('position', new THREE.BufferAttribute(at, 3)); lined.setAttribute('code', new THREE.BufferAttribute(code, 4)); lined.setAttribute('shade', new THREE.BufferAttribute(shade, 3));
    const streaks = new THREE.LineSegments(lined, new THREE.ShaderMaterial({
      uniforms: this.fly, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: `uniform float travel, speed; attribute vec4 code; attribute vec3 shade; varying vec3 v; varying float a; void main(){ float z = mod(code.z * ${LONG}. + travel * 1.7, ${LONG}.) - ${LONG - 3}.; a = (1. - code.w) * smoothstep(${LONG}., 40., -z); z -= code.w * speed * 7.; v = shade; gl_Position = projectionMatrix * viewMatrix * vec4(cos(code.x) * code.y, sin(code.x) * code.y, z, 1.); }`,
      fragmentShader: 'uniform float show; varying vec3 v; varying float a; void main(){ gl_FragColor = vec4(v, a * show * .9);\n#include <colorspace_fragment>\n}' })); streaks.frustumCulled = false; group.add(streaks);
  }

  press(x, y) {
    const { stage } = this; if (!(this.p < 0.36 || this.p > 0.84)) return;
    const ray = stage.ray(x, y, this.camera), hit = ray.intersectObject(this.auto, true).length; if (!hit) return;
    this.wy += (x > stage.w * 0.62 ? 1 : -1) * 13; this.vy = 3.6;
  }

  draw(p, dt, now) {
    const { stage, set, camera } = this, tallScreen = stage.w / stage.h < 1; this.p = p;
    const gone = ease(clamp((p - 0.37) / 0.17)), fly = clamp((p - 0.5) / 0.07), leave = clamp((p - 0.79) / 0.045), back = clamp((p - 0.815) / 0.075), forming = p > 0.79 ? 1 : 0, dive = clamp((p - 0.945) / 0.055);
    set.gone.value = forming ? 1 : gone; set.back.value = ease(back); set.forming.value = forming; set.time.value = now; set.fly.value = forming ? 0 : fly; set.grain.value = stage.h * stage.ratio * 0.026;
    // paint of the room: pale paper, like everything in the normal AI's world. Then night, and yellow when Nazar has learned.
    this.scene.background.copy(forming ? this.bright : this.paper).lerp(this.dark, forming ? 1 - ease(clamp((p - 0.83) / 0.04)) : ease(clamp((p - 0.35) / 0.08)));
    if (dive > 0) this.scene.background.lerp(this.white, ease(dive));
    this.floor.material.opacity = 0.3 * (forming ? clamp((back - 0.7) / 0.3) : 1 - gone * 1.4 < 0 ? 0 : 1 - gone * 1.4); this.blob.material.opacity = this.floor.material.opacity * 1.2;
    // the auto turns, and jumps when somebody pushes it
    this.wy *= Math.exp(-dt * 1.35); this.extra += this.wy * dt; this.vy -= 13 * dt; this.hop = Math.max(0, this.hop + this.vy * dt); if (this.hop === 0) this.vy = this.vy < -1 ? -this.vy * 0.4 : 0;
    const rest = Math.round(this.extra / (Math.PI * 2)) * Math.PI * 2; if (Math.abs(this.wy) < 0.7) this.extra += (rest - this.extra) * Math.min(1, dt * 2.4);
    const lean = stage.calm ? 0 : (stage.pointer.x / stage.w - 0.5) * 0.35;
    this.spin.rotation.y = (forming ? THREE.MathUtils.lerp(0.75, 0, ease(dive)) : THREE.MathUtils.lerp(2.75, 0.62, ease(clamp(p / 0.24))) + (stage.calm ? 0 : Math.sin(now * 0.5) * 0.05)) + this.extra + lean; this.spin.position.y = this.hop;
    this.auto.visible = forming ? back > 0.2 : gone < 0.999; this.points.visible = gone > 0.001 && fly < 1 || forming === 1 && back < 1; this.spin.visible = this.auto.visible || this.points.visible;
    // the camera: the auto stands right of the words. At the end we dive into its lamp.
    const side = tallScreen ? 0 : 1.05, up = tallScreen ? -0.55 : 0.06, back_ = tallScreen ? 13.2 : 7.5;
    camera.position.set(0, 1.45, -back_); camera.up.set(0, 1, 0); const eye = new THREE.Vector3(side, 0.86 + up, 0);
    const inTube = !forming && fly > 0 || forming && leave < 1;
    camera.position.x += side; if (dive > 0) { const d = ease(dive); camera.position.lerp(new THREE.Vector3(0, 0.79, -1.45), d * d); eye.lerp(new THREE.Vector3(0, 0.79, 0), Math.min(1, d * 2)); }
    camera.lookAt(eye); camera.fov = 30;
    // lessons
    const show = Math.min(clamp((p - 0.51) / 0.05), 1 - leave), pace = Math.sin(clamp((p - 0.5) / 0.32) * Math.PI);
    this.travel += dt * (6 + 46 * pace) * (stage.calm ? 0.25 : 1); this.tube.visible = show > 0; this.fly.show.value = show; this.fly.speed.value = 0.25 + pace * 1.5; this.fly.travel.value = this.travel + p * 260;
    if (this.tube.visible) {
      const c2 = this.eye2 ||= new THREE.PerspectiveCamera(66, 1.6, 0.1, 260); c2.aspect = stage.w / stage.h; c2.fov = 62 + pace * 22; c2.position.set(tallScreen ? 0 : -1.5, tallScreen ? -0.9 : 0, 3); c2.rotation.set(0, tallScreen ? 0 : 0.0, Math.sin(now * 0.2) * 0.06); c2.updateProjectionMatrix();
      this.spin.visible = false; const f = this.floor.visible; this.floor.visible = false; stage.renderer.render(this.scene, c2); this.floor.visible = f; this.tube.visible = false;
      this.spin.visible = this.auto.visible || this.points.visible; if (this.spin.visible && (fly < 1 || forming)) { stage.renderer.autoClear = false; const b = this.scene.background; this.scene.background = null; camera.aspect = stage.w / stage.h; camera.updateProjectionMatrix(); stage.renderer.clearDepth(); stage.renderer.render(this.scene, camera); this.scene.background = b; stage.renderer.autoClear = true; }
    } else { camera.aspect = stage.w / stage.h; camera.updateProjectionMatrix(); stage.renderer.render(this.scene, camera); }
    stage.flood(dive > 0.86 ? '#fff6d8' : null, clamp((dive - 0.86) / 0.14));
    if (p > 0.2 && p < 0.385) this.guess(clamp((p - 0.2) / 0.02) * (1 - clamp((p - 0.36) / 0.02)), now);
    if (forming && p > 0.885 && p < 0.955) this.known(clamp((p - 0.885) / 0.02) * (1 - clamp((p - 0.94) / 0.015)));
  }

  frame() { const b = new THREE.Box3().setFromObject(this.auto), q = new THREE.Vector3(); let l = 1e9, t = 1e9, r = -1e9, d = -1e9; for (let i = 0; i < 8; i++) { q.set(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z).project(this.camera); const x = (q.x + 1) / 2 * this.stage.w, y = (1 - q.y) / 2 * this.stage.h; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); d = Math.max(d, y); } const k = 0.06; return [l + (r - l) * k, t + (d - t) * k, r - (r - l) * k, d - (d - t) * k * 0.6]; }

  guess(alpha, now) {
    const { marks: g } = this.stage, [l, t, r, b] = this.frame(), i = Math.floor(now / 1.15) % GUESSES.length, fresh = (now / 1.15) % 1, [word, sure] = GUESSES[i];
    g.globalAlpha = alpha; g.strokeStyle = '#dc2418'; g.lineWidth = 5; g.setLineDash([18, 11]); g.lineDashOffset = -now * 26; g.strokeRect(l, t, r - l, b - t); g.setLineDash([]);
    this.stage.label(`${word}? ${Math.max(1, Math.round(sure * ease(clamp(fresh * 3))))}%`, l - 2.5, t, '#dc2418', '#fff', this.stage.small ? 24 : 34); g.globalAlpha = 1;
  }
  known(alpha) { const { marks: g } = this.stage, [l, t, r, b] = this.frame(); g.globalAlpha = alpha; g.strokeStyle = '#1c1a15'; g.lineWidth = 6; g.strokeRect(l, t, r - l, b - t); this.stage.label('auto', l - 3, t, '#1c1a15', '#ffc21a', this.stage.small ? 26 : 38); g.globalAlpha = 1; }
}
