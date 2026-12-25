/* Save a clip to share. We film the cockpit while it plays: the video with its boxes on top, the 3D road below, in the shape that phones like.
   The film is made in the browser too, so this also needs no server. */
const WIDE = 1080, TALL = 1350, EDGE = 30, KINDS = ['video/mp4;codecs=avc1.640028', 'video/mp4;codecs=avc1.42E01E', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'];

export class Clip {
  constructor(stage, cockpit) { this.stage = stage; this.cockpit = cockpit; this.sheet = Object.assign(document.createElement('canvas'), { width: WIDE, height: TALL }); this.g = this.sheet.getContext('2d'); this.kind = window.MediaRecorder && KINDS.find((k) => MediaRecorder.isTypeSupported(k)); }

  /* copy one part of the page into the film, as large as it fits */
  copy(from, x, y, w, h, tall) { const k = Math.max((WIDE - 2 * EDGE) / w, tall / h), sw = (WIDE - 2 * EDGE) / k, sh = tall / k; return (top) => this.g.drawImage(from, x + (w - sw) / 2, y + (h - sh) / 2, sw, sh, EDGE, top, WIDE - 2 * EDGE, tall); }

  /* called right after the page has drawn itself */
  draw() {
    if (!this.film) return; const { g, stage, cockpit } = this, { film } = cockpit, floor = cockpit.floor.getBoundingClientRect(), half = (TALL - 118 - EDGE - 14) / 2;
    g.fillStyle = `#${stage.world.paper.ground.getHexString()}`; g.fillRect(0, 0, WIDE, TALL); g.fillStyle = '#1c1a15'; g.textBaseline = 'alphabetic'; g.font = '66px Shrikhand, serif'; g.fillText('Nazar', EDGE, 82);
    g.font = '600 29px "Anek Latin", sans-serif'; g.textAlign = 'right'; g.fillText('An AI that learns to see Indian roads', WIDE - EDGE, 74); g.textAlign = 'left';
    this.copy(film, 0, 0, film.width, film.height, half)(118);
    for (const layer of [stage.renderer.domElement, stage.marks.canvas]) { const r = layer.width / stage.w; this.copy(layer, floor.left * r, floor.top * r, floor.width * r, floor.height * r, half)(118 + half + 14); }
    this.tell();
  }

  /* play the whole video once and film it */
  start(name, tell) {
    const { stage } = this, { drive } = stage.world; if (!this.kind) return tell('Your browser can’t save videos. Chrome and Edge can.', true); if (this.film) return this.film.stop();
    const parts = [], film = this.film = new MediaRecorder(this.sheet.captureStream(30), { mimeType: this.kind, videoBitsPerSecond: 9e6 }), end = (drive.frames - 1) / drive.rate; let last = -1;
    this.tell = () => { const at = stage.video.currentTime - stage.from; if (at < last - 0.3 || at >= end - 0.06) return film.state === 'recording' && film.stop(); last = at; tell(`Filming, ${Math.max(0, Math.ceil(end - at))} s left`); };
    film.ondataavailable = (e) => e.data.size && parts.push(e.data);
    film.onstop = () => { this.film = null; const file = new Blob(parts, { type: this.kind.split(';')[0] }), link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: `${name}.${this.kind.includes('mp4') ? 'mp4' : 'webm'}` }); link.click(); setTimeout(() => URL.revokeObjectURL(link.href), 60000); this.saved = file; tell('Saved in your downloads', true); };
    stage.video.currentTime = stage.from; stage.video.onseeked = () => { stage.video.onseeked = null; if (this.film !== film) return; film.start(500); this.cockpit.toggle(true); };
  }
}
