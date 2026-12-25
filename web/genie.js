/* 4. Map. The flat video gets pulled down onto the road, like a genie going back into its lamp.
   Every row of the picture lands where it belongs, with the same geometry that measures the metres. */
import * as THREE from './lib/three.js';
import { clamp, ease } from './world.js';

export class Genie {
  constructor(stage) {
    this.stage = stage;
    const cloth = this.cloth = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 90, 90), new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, toneMapped: false,
      uniforms: { video: { value: stage.picture }, pull: { value: 0 }, show: { value: 0 }, lens: { value: 1229 }, up: { value: 1.3 }, horizon: { value: 260 }, ahead: { value: 480 }, size: { value: new THREE.Vector2(1280, 720) }, centre: { value: new THREE.Vector3(0, 3.6, -7) }, tall: { value: 4.6 } },
      vertexShader: `
        uniform float pull, lens, up, horizon, ahead, tall; uniform vec2 size; uniform vec3 centre; varying vec2 at; varying float landed, far;
        void main(){
          at = uv; float x = uv.x * size.x, y = (1. - uv.y) * size.y, drop = y - horizon;
          vec3 flatOne = centre + vec3((uv.x - .5) * tall * size.x / size.y, (uv.y - .5) * tall, 0.);
          far = drop > 38. ? lens * up / drop : 42. + (38. - drop) * .12;
          vec3 ground = vec3((x - ahead) * min(far, 46.) / lens, .03, -far);
          float t = clamp(pull * 2.15 - uv.y * 1.15, 0., 1.); t = t * t * (3. - 2. * t); landed = t;
          vec3 neck = vec3((uv.x - .5) * .7, 1.1 + uv.y * .5, -3.4 - uv.y * 1.5);                      // everything has to pass this narrow place
          vec3 p = mix(mix(flatOne, neck, t), mix(neck, ground, t), t);
          gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: `
        uniform sampler2D video; uniform float show; varying vec2 at; varying float landed, far;
        void main(){ vec2 e = min(at, 1. - at) * vec2(1.7778, 1.); float rim = min(e.x, e.y); vec3 c = pow(texture2D(video, at).rgb, vec3(2.2)); if (rim < .014) c = vec3(.011, .0095, .006);
          float keep = mix(1., (1. - smoothstep(24., 44., far)) * smoothstep(3.5, 6., far), smoothstep(.75, 1., landed)); gl_FragColor = vec4(c, show * keep);
          #include <colorspace_fragment>
        }` }));
    cloth.frustumCulled = false; cloth.renderOrder = 6; this.camera = new THREE.PerspectiveCamera(38, 1.6, 0.1, 160); this.v = new THREE.Vector3();
  }

  draw(p, dt, now) {
    const { stage, camera, cloth } = this, world = stage.world, u = cloth.material.uniforms, slim = stage.w / stage.h < 1, f = clamp(Math.round(stage.frame), 0, world.drive.frames - 1);
    const come = ease(clamp((p - 0.05) / 0.08)), pull = clamp((p - 0.36) / 0.2), rise = ease(clamp((p - 0.38) / 0.2)), grow = clamp((p - 0.52) / 0.07), end = clamp((p - 0.955) / 0.045);
    world.theme(stage.seeing || 'normal', 1);
    if (!cloth.parent) world.scene.add(cloth); cloth.visible = pull < 1; u.show.value = come * (1 - clamp((pull - 0.9) / 0.1)); u.pull.value = pull; u.lens.value = world.lens; u.up.value = world.drive.up; u.horizon.value = world.drive.horizon[f]; u.ahead.value = world.drive.ahead[f];
    u.tall.value = (slim ? 2.7 : 4.6) * (0.72 + 0.28 * come); u.centre.value.set(slim ? 0 : 2.35, (slim ? 4.4 : 3.5) - (1 - come) * 3 + Math.sin(now * 0.9) * 0.05, -6.5);
    world.flat.material.uniforms.strength.value = clamp((pull - 0.82) / 0.18); world.lines.visible = pull > 0.5; world.ink.opacity = 0.8 * clamp((p - 0.5) / 0.08); world.me.visible = p > 0.3 && !(slim && p > 0.5); world.me.scale.setScalar(Math.max(0.001, ease(clamp((p - 0.3) / 0.05))));
    const back = (v) => { const s = 1.7; return 1 + (s + 1) * (v - 1) ** 3 + s * (v - 1) ** 2; };
    const list = world.show(stage.frame, dt, { growth: grow <= 0 ? 0 : back(grow), trails: p > 0.6 });
    camera.fov = slim ? 52 : 38; camera.aspect = stage.w / stage.h; const drift = stage.calm ? 0 : Math.sin(now * 0.23) * 1.6;
    camera.position.set(THREE.MathUtils.lerp(0, drift, rise), THREE.MathUtils.lerp(3.2, slim ? 17 : 14.5, rise), THREE.MathUtils.lerp(4.2, slim ? 6 : 5.2, rise)); camera.lookAt(0, THREE.MathUtils.lerp(3.1, 0, rise), THREE.MathUtils.lerp(-8, -12.5, rise));
    slim ? camera.setViewOffset(stage.w, stage.h, 0, stage.h * 0.1 * rise, stage.w, stage.h) : camera.setViewOffset(stage.w, stage.h, -stage.w * 0.15 * rise, 0, stage.w, stage.h); camera.updateProjectionMatrix();
    stage.renderer.render(world.scene, camera); stage.flood(end > 0 ? '#ffc21a' : p < 0.05 ? '#e9e2d2' : null, end > 0 ? end : 1 - clamp(p / 0.05));
    if (grow > 0.9) this.tell(list, clamp((p - 0.585) / 0.03) * (1 - clamp((p - 0.92) / 0.03)));
  }

  spot(side, up, far) { this.v.set(side, up, -far).project(this.camera); return [(this.v.x + 1) / 2 * this.stage.w, (1 - this.v.y) / 2 * this.stage.h]; }
  tell(list, alpha) {
    const { stage } = this, g = stage.marks, size = stage.small ? 15 : 20, used = [], words = document.querySelector('#map .say.on')?.getBoundingClientRect(); if (alpha <= 0) return; g.globalAlpha = alpha;
    g.fillStyle = '#1c1a15'; g.font = `600 ${size}px "Anek Latin", sans-serif`; g.textAlign = 'right'; for (const far of [10, 20, 30]) { const [x, y] = this.spot(-far * 0.665, 0, far * 0.75); g.fillText(`${far} m`, x - 8, y + 6); } g.textAlign = 'left';
    if (words) used.push([words.left, words.top, words.right, words.bottom]);
    for (const h of list) { if (h.far > 34 || h.grow < 0.6) continue; const [x, y] = this.spot(h.side, h.name === 'bus' || h.name === 'truck' ? 3.4 : 2.1, h.far + (h.name === 'bus' || h.name === 'truck' ? 3 : 1)), text = `${h.name} ${h.far > 30 || !h.sureMetres ? 'far' : Math.round(h.far) + ' m'}`, w = text.length * size * 0.55 + 12, box = [x - w / 2, y - size * 1.4, x + w / 2, y]; if (used.some((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1])) continue; used.push(box); stage.label(text, x - w / 2, y, '#1c1a15', '#fffdf6', size); }
    g.globalAlpha = 1;
  }
  press(x, y) { const world = this.stage.world, ray = this.stage.ray(x, y, this.camera); let best = null; for (const one of world.things) if (one.copy.visible) { const hit = ray.intersectObject(one.copy, true)[0]; if (hit && (!best || hit.distance < best[0])) best = [hit.distance, one]; } if (best) world.push(best[1]); }
  leave() { const world = this.stage.world; this.cloth.visible = false; world.flat.material.uniforms.strength.value = 1; world.lines.visible = true; world.ink.opacity = 0.8; world.me.visible = true; world.me.scale.setScalar(1); }
}
