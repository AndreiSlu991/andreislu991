// canvas.js — render canvas, viewport (pan + zoom), hit testing

export class CanvasView {
  constructor(canvasEl, opts = {}) {
    this.canvas = canvasEl;
    this.ctx = canvasEl.getContext("2d");
    this.image = null; // HTMLImageElement
    this.viewport = { x: 0, y: 0, scale: 1 };
    this.shapes = [];
    this.previewShape = null;
    this.selectedShapeId = null;
    this.pixelsPerMeter = null;
    this.offscreen = !!opts.offscreen;
    this.dpr = 1;

    if (!this.offscreen) {
      this.resize = this.resize.bind(this);
      window.addEventListener("resize", this.resize);
      this.resize();
    }
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    this.canvas.width = rect.width * dpr;
    this.canvas.height = rect.height * dpr;
    this.dpr = dpr;
    this.draw();
  }

  setImage(image) {
    this.image = image;
    if (image) {
      this.fitToScreen();
    }
    this.draw();
  }

  setShapes(shapes) {
    this.shapes = shapes || [];
    this.draw();
  }

  setPixelsPerMeter(ppm) {
    this.pixelsPerMeter = ppm;
    this.draw();
  }

  fitToScreen() {
    if (!this.image) return;
    const rect = this.canvas.getBoundingClientRect();
    const sx = rect.width / this.image.width;
    const sy = rect.height / this.image.height;
    const scale = Math.min(sx, sy) * 0.95;
    this.viewport.scale = scale;
    this.viewport.x = (rect.width - this.image.width * scale) / 2;
    this.viewport.y = (rect.height - this.image.height * scale) / 2;
    this.draw();
  }

  zoomBy(factor, centerX, centerY) {
    const rect = this.canvas.getBoundingClientRect();
    if (centerX === undefined) centerX = rect.width / 2;
    if (centerY === undefined) centerY = rect.height / 2;

    const worldBefore = this.screenToWorld(centerX, centerY);
    this.viewport.scale = Math.max(0.05, Math.min(20, this.viewport.scale * factor));
    const worldAfter = this.screenToWorld(centerX, centerY);
    this.viewport.x += (worldAfter.x - worldBefore.x) * this.viewport.scale;
    this.viewport.y += (worldAfter.y - worldBefore.y) * this.viewport.scale;
    this.draw();
  }

  pan(dx, dy) {
    this.viewport.x += dx;
    this.viewport.y += dy;
    this.draw();
  }

  screenToWorld(sx, sy) {
    return {
      x: (sx - this.viewport.x) / this.viewport.scale,
      y: (sy - this.viewport.y) / this.viewport.scale,
    };
  }

  worldToScreen(wx, wy) {
    return {
      x: wx * this.viewport.scale + this.viewport.x,
      y: wy * this.viewport.scale + this.viewport.y,
    };
  }

  setPreview(shape) {
    this.previewShape = shape;
    this.draw();
  }

  draw() {
    const ctx = this.ctx;
    const dpr = this.dpr || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    let width, height;
    if (this.offscreen) {
      width = this.canvas.width;
      height = this.canvas.height;
    } else {
      const rect = this.canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
    }
    ctx.clearRect(0, 0, width, height);

    // Aplicam transformarea viewport
    ctx.save();
    ctx.translate(this.viewport.x, this.viewport.y);
    ctx.scale(this.viewport.scale, this.viewport.scale);

    if (this.image) {
      ctx.drawImage(this.image, 0, 0);
    }

    for (const s of this.shapes) {
      this.drawShape(ctx, s, s.id === this.selectedShapeId);
    }
    if (this.previewShape) {
      this.drawShape(ctx, this.previewShape, false, true);
    }

    ctx.restore();
  }

  drawShape(ctx, s, selected = false, preview = false) {
    const color = s.color || "#f05f44";
    ctx.lineWidth = (selected ? 3 : 2) / this.viewport.scale;
    ctx.strokeStyle = color;
    ctx.fillStyle = hexToRgba(color, preview ? 0.15 : 0.25);
    ctx.setLineDash(preview ? [6 / this.viewport.scale, 4 / this.viewport.scale] : []);

    if (s.type === "rect") {
      ctx.beginPath();
      ctx.rect(s.x, s.y, s.w, s.h);
      ctx.fill();
      ctx.stroke();
      this.drawLabel(ctx, s, this.formatRectLabel(s));
    } else if (s.type === "circle") {
      ctx.beginPath();
      ctx.arc(s.cx, s.cy, Math.max(0, s.r), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      this.drawLabel(
        ctx,
        { x: s.cx - s.r, y: s.cy - s.r, w: s.r * 2, h: s.r * 2 },
        this.formatCircleLabel(s)
      );
    } else if (s.type === "line" || s.type === "measure" || s.type === "calibrate") {
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
      // capete
      const r = 4 / this.viewport.scale;
      ctx.beginPath();
      ctx.arc(s.x1, s.y1, r, 0, Math.PI * 2);
      ctx.arc(s.x2, s.y2, r, 0, Math.PI * 2);
      ctx.fill();
      const midX = (s.x1 + s.x2) / 2;
      const midY = (s.y1 + s.y2) / 2;
      const text = s.type === "calibrate" ? s.label || "calibrare" : this.formatLineLabel(s);
      this.drawText(ctx, midX, midY, text);
    } else if (s.type === "text") {
      this.drawText(ctx, s.x, s.y, s.label || "");
    }
    ctx.setLineDash([]);
  }

  drawLabel(ctx, box, text) {
    if (!text) return;
    this.drawText(ctx, box.x + box.w / 2, box.y + box.h / 2, text);
  }

  drawText(ctx, x, y, text) {
    if (!text) return;
    const fontSize = 13 / this.viewport.scale;
    ctx.font = `${fontSize}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const padding = 3 / this.viewport.scale;
    const metrics = ctx.measureText(text);
    const w = metrics.width + padding * 2;
    const h = fontSize + padding * 2;
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.fillRect(x - w / 2, y - h / 2, w, h);
    ctx.fillStyle = "#1f2937";
    ctx.fillText(text, x, y);
    ctx.restore();
  }

  formatLineLabel(s) {
    const dx = s.x2 - s.x1;
    const dy = s.y2 - s.y1;
    const px = Math.sqrt(dx * dx + dy * dy);
    if (this.pixelsPerMeter) {
      const m = px / this.pixelsPerMeter;
      return m >= 1 ? `${m.toFixed(2)} m` : `${(m * 100).toFixed(0)} cm`;
    }
    return `${Math.round(px)} px`;
  }

  formatRectLabel(s) {
    const wpx = Math.abs(s.w);
    const hpx = Math.abs(s.h);
    let dims;
    if (this.pixelsPerMeter) {
      const wm = wpx / this.pixelsPerMeter;
      const hm = hpx / this.pixelsPerMeter;
      dims = `${wm.toFixed(2)}x${hm.toFixed(2)} m`;
    } else {
      dims = `${Math.round(wpx)}x${Math.round(hpx)} px`;
    }
    return s.label ? `${s.label} (${dims})` : dims;
  }

  formatCircleLabel(s) {
    const rpx = Math.abs(s.r);
    let dim;
    if (this.pixelsPerMeter) {
      const rm = rpx / this.pixelsPerMeter;
      dim = `r=${rm.toFixed(2)} m`;
    } else {
      dim = `r=${Math.round(rpx)} px`;
    }
    return s.label ? `${s.label} (${dim})` : dim;
  }

  // Hit test simplu — returneaza shape-ul aflat sub coordonata lume (sau null)
  hitTest(wx, wy) {
    for (let i = this.shapes.length - 1; i >= 0; i--) {
      const s = this.shapes[i];
      if (s.type === "rect") {
        const x1 = Math.min(s.x, s.x + s.w);
        const x2 = Math.max(s.x, s.x + s.w);
        const y1 = Math.min(s.y, s.y + s.h);
        const y2 = Math.max(s.y, s.y + s.h);
        if (wx >= x1 && wx <= x2 && wy >= y1 && wy <= y2) return s;
      } else if (s.type === "circle") {
        const dx = wx - s.cx;
        const dy = wy - s.cy;
        if (Math.sqrt(dx * dx + dy * dy) <= s.r) return s;
      } else if (s.type === "line" || s.type === "measure" || s.type === "calibrate") {
        if (distToSegment(wx, wy, s.x1, s.y1, s.x2, s.y2) < 8 / this.viewport.scale) return s;
      } else if (s.type === "text") {
        const fs = 16 / this.viewport.scale;
        if (Math.abs(wx - s.x) < 60 && Math.abs(wy - s.y) < fs) return s;
      }
    }
    return null;
  }

  selectShape(id) {
    this.selectedShapeId = id;
    this.draw();
  }
}

function hexToRgba(hex, alpha) {
  const m = hex.replace("#", "").match(/.{2}/g);
  if (!m) return `rgba(240,95,68,${alpha})`;
  const [r, g, b] = m.map((h) => parseInt(h, 16));
  return `rgba(${r},${g},${b},${alpha})`;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return Math.hypot(px - cx, py - cy);
}
