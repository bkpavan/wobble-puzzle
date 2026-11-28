// Fake PuzzleEngine for FUN tests: draws the picture in a board and lets tests snap pieces.
export class PuzzleEngine {
  constructor(container, opts) {
    this.c = container; this.o = opts; this.placed = 0; this.total = opts.step.pieces; this.calls = [];
    this.cv = document.createElement('canvas'); this.cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%';
    container.append(this.cv);
  }
  start() { this.draw(); window.__fake = this; }
  rect() {
    const r = this.c.getBoundingClientRect();
    const w = r.width - 32, h = Math.min(r.height * 0.62, w * 1.2);
    const left = r.left + 16, top = r.top + 8;
    const aspect = w / h; const img = this.o.image;
    const ia = img.width / img.height;
    let sw = 1, sh = 1;
    if (aspect < ia) sw = aspect / ia; else sh = ia / aspect;
    return { left, top, width: w, height: h, crop: { sx: (1 - sw) / 2, sy: (1 - sh) / 2, sw, sh } };
  }
  draw() {
    const r = this.c.getBoundingClientRect(); const dpr = 2;
    this.cv.width = r.width * dpr; this.cv.height = r.height * dpr;
    const g = this.cv.getContext('2d'); g.scale(dpr, dpr);
    const b = this.rect(); const x = b.left - r.left, y = b.top - r.top; const img = this.o.image;
    g.fillStyle = '#fff'; g.beginPath(); g.roundRect(x - 6, y - 6, b.width + 12, b.height + 12, 18); g.fill();
    g.globalAlpha = this.placed >= this.total ? 1 : 0.25 + 0.75 * (this.placed / this.total);
    const c = b.crop; g.drawImage(img, c.sx * img.width, c.sy * img.height, c.sw * img.width, c.sh * img.height, x, y, b.width, b.height);
    g.globalAlpha = 1;
    if (this.peeking) { g.fillStyle = 'rgba(255,255,255,.4)'; g.fillRect(x, y, b.width, b.height); }
    // loose "pieces" scatter area
    for (let i = this.placed; i < Math.min(this.total, 14); i++) { g.fillStyle = `hsl(${i * 47},80%,65%)`; g.beginPath(); g.roundRect(20 + (i % 5) * 64, y + b.height + 30 + Math.floor(i / 5) * 60, 52, 52, 12); g.fill(); }
  }
  snap() { this.placed++; this.draw(); this.o.onPickUp && this.o.onPickUp(1); this.o.onDrop && this.o.onDrop(1, { snapped: true }); this.o.onSnap && this.o.onSnap(1, { placed: this.placed, total: this.total }); if (this.placed >= this.total && this.o.onComplete) this.o.onComplete(); }
  __debugPlaceAll(leave = 0) { while (this.placed < this.total - leave) { this.placed++; this.draw(); this.o.onSnap && this.o.onSnap(1, { placed: this.placed, total: this.total }); } }
  miss() { this.o.onDrop && this.o.onDrop(1, { snapped: false }); }
  peek(on) { this.peeking = on; this.calls.push('peek:' + on); this.draw(); }
  hint() { this.calls.push('hint'); }
  sortEdges() { this.calls.push('sortEdges'); }
  resetZoom() { this.calls.push('resetZoom'); }
  getImageRect() { return this.rect(); }
  getState() { return { placed: this.placed, total: this.total, pieces: [] }; }
  destroy() { this.cv.remove(); this.destroyed = true; }
}
