// tools.js — controller pentru unelte (select, pan, calibrate, measure, rect, circle, text)

export function uid() {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
}

export class ToolController {
  constructor(view, callbacks) {
    this.view = view;
    this.canvas = view.canvas;
    this.callbacks = callbacks; // { onShapeAdded, onShapeDeleted, onCalibrate, requestLabel }
    this.activeTool = "select";
    this.color = "#f05f44";
    this.dragging = null;
    this.spaceDown = false;

    this._bindEvents();
  }

  setTool(name) {
    this.activeTool = name;
    this.dragging = null;
    this.canvas.className = `tool-${name}`;
  }

  setColor(c) {
    this.color = c;
  }

  _bindEvents() {
    this.canvas.addEventListener("mousedown", (e) => this._onMouseDown(e));
    this.canvas.addEventListener("mousemove", (e) => this._onMouseMove(e));
    window.addEventListener("mouseup", (e) => this._onMouseUp(e));
    this.canvas.addEventListener("wheel", (e) => this._onWheel(e), { passive: false });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    window.addEventListener("keydown", (e) => {
      if (e.code === "Space") this.spaceDown = true;
      if (e.key === "Delete" || e.key === "Backspace") {
        if (
          document.activeElement &&
          (document.activeElement.tagName === "INPUT" ||
            document.activeElement.tagName === "TEXTAREA")
        )
          return;
        if (this.view.selectedShapeId) {
          this.callbacks.onShapeDeleted?.(this.view.selectedShapeId);
        }
      }
    });
    window.addEventListener("keyup", (e) => {
      if (e.code === "Space") this.spaceDown = false;
    });
  }

  _localCoords(e) {
    const rect = this.canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  _onMouseDown(e) {
    const p = this._localCoords(e);
    const w = this.view.screenToWorld(p.x, p.y);
    const tool = this.spaceDown || e.button === 1 ? "pan" : this.activeTool;

    if (tool === "pan") {
      this.dragging = { type: "pan", lastX: p.x, lastY: p.y };
      this.canvas.classList.add("dragging");
      return;
    }

    if (tool === "select") {
      const hit = this.view.hitTest(w.x, w.y);
      this.view.selectShape(hit ? hit.id : null);
      return;
    }

    if (tool === "rect") {
      this.dragging = {
        type: "rect",
        shape: { id: uid(), type: "rect", x: w.x, y: w.y, w: 0, h: 0, color: this.color },
      };
    } else if (tool === "circle") {
      this.dragging = {
        type: "circle",
        shape: { id: uid(), type: "circle", cx: w.x, cy: w.y, r: 0, color: this.color },
      };
    } else if (tool === "measure" || tool === "calibrate") {
      this.dragging = {
        type: tool,
        shape: {
          id: uid(),
          type: tool === "calibrate" ? "calibrate" : "measure",
          x1: w.x,
          y1: w.y,
          x2: w.x,
          y2: w.y,
          color: tool === "calibrate" ? "#2563eb" : this.color,
        },
      };
    } else if (tool === "text") {
      this.callbacks.requestLabel("", (label) => {
        if (label) {
          const shape = {
            id: uid(),
            type: "text",
            x: w.x,
            y: w.y,
            label,
            color: this.color,
          };
          this.callbacks.onShapeAdded?.(shape);
        }
      });
    }
  }

  _onMouseMove(e) {
    const p = this._localCoords(e);
    if (!this.dragging) return;

    if (this.dragging.type === "pan") {
      const dx = p.x - this.dragging.lastX;
      const dy = p.y - this.dragging.lastY;
      this.dragging.lastX = p.x;
      this.dragging.lastY = p.y;
      this.view.pan(dx, dy);
      return;
    }

    const w = this.view.screenToWorld(p.x, p.y);
    const s = this.dragging.shape;
    if (this.dragging.type === "rect") {
      s.w = w.x - s.x;
      s.h = w.y - s.y;
    } else if (this.dragging.type === "circle") {
      s.r = Math.hypot(w.x - s.cx, w.y - s.cy);
    } else if (this.dragging.type === "measure" || this.dragging.type === "calibrate") {
      s.x2 = w.x;
      s.y2 = w.y;
    }
    this.view.setPreview(s);
  }

  _onMouseUp(e) {
    if (!this.dragging) return;
    const drag = this.dragging;
    this.dragging = null;
    this.canvas.classList.remove("dragging");

    if (drag.type === "pan") return;
    const s = drag.shape;
    this.view.setPreview(null);

    // ignoram shape-uri prea mici (click-uri accidentale)
    const tooSmall =
      (s.type === "rect" && Math.abs(s.w) < 3 && Math.abs(s.h) < 3) ||
      (s.type === "circle" && s.r < 3) ||
      ((s.type === "measure" || s.type === "calibrate") &&
        Math.hypot(s.x2 - s.x1, s.y2 - s.y1) < 3);
    if (tooSmall) return;

    if (drag.type === "calibrate") {
      const px = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
      this.callbacks.onCalibrate?.(s, px);
      return;
    }

    if (drag.type === "rect" || drag.type === "circle") {
      // optional: cere label
      this.callbacks.requestLabel("", (label) => {
        if (label) s.label = label;
        this.callbacks.onShapeAdded?.(s);
      });
      return;
    }

    this.callbacks.onShapeAdded?.(s);
  }

  _onWheel(e) {
    e.preventDefault();
    const p = this._localCoords(e);
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    this.view.zoomBy(factor, p.x, p.y);
  }
}
