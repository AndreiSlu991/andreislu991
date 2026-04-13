// projects.js — CRUD proiecte si helper-i pentru context

import {
  loadProjects,
  saveProjects,
  deleteImage,
  deleteChatHistory,
} from "./storage.js";
import { uid } from "./tools.js";

export class ProjectStore {
  constructor() {
    this.projects = loadProjects();
    this.activeId = this.projects[0]?.id || null;
  }

  list() {
    return this.projects;
  }

  active() {
    return this.projects.find((p) => p.id === this.activeId) || null;
  }

  setActive(id) {
    this.activeId = id;
  }

  create(name = "Proiect nou") {
    const p = {
      id: uid(),
      name,
      status: "idea",
      notes: "",
      pixelsPerMeter: null,
      shapes: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    this.projects.push(p);
    this.activeId = p.id;
    this._save();
    return p;
  }

  update(id, patch) {
    const p = this.projects.find((x) => x.id === id);
    if (!p) return;
    Object.assign(p, patch, { updatedAt: Date.now() });
    this._save();
  }

  async delete(id) {
    this.projects = this.projects.filter((p) => p.id !== id);
    if (this.activeId === id) this.activeId = this.projects[0]?.id || null;
    await deleteImage(id);
    deleteChatHistory(id);
    this._save();
  }

  addShape(projectId, shape) {
    const p = this.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.shapes.push(shape);
    p.updatedAt = Date.now();
    this._save();
  }

  deleteShape(projectId, shapeId) {
    const p = this.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.shapes = p.shapes.filter((s) => s.id !== shapeId);
    p.updatedAt = Date.now();
    this._save();
  }

  setCalibration(projectId, ppm) {
    const p = this.projects.find((x) => x.id === projectId);
    if (!p) return;
    p.pixelsPerMeter = ppm;
    p.updatedAt = Date.now();
    this._save();
  }

  _save() {
    saveProjects(this.projects);
  }
}

// Construieste o descriere text a proiectului pentru context AI
export function projectContextText(project) {
  if (!project) return "Niciun proiect activ.";
  const lines = [];
  lines.push(`Proiect: ${project.name}`);
  lines.push(`Status: ${statusLabel(project.status)}`);
  if (project.pixelsPerMeter) {
    lines.push(`Calibrare: ${project.pixelsPerMeter.toFixed(2)} pixeli/metru`);
  } else {
    lines.push(`Calibrare: necalibrat (masuratorile sunt in pixeli)`);
  }
  if (project.notes && project.notes.trim()) {
    lines.push(`Note utilizator:\n${project.notes.trim()}`);
  }
  if (project.shapes.length) {
    lines.push(`\nShape-uri / adnotari pe imagine (${project.shapes.length}):`);
    for (const s of project.shapes) {
      lines.push("- " + describeShape(s, project.pixelsPerMeter));
    }
  } else {
    lines.push("Nu sunt shape-uri pe imagine.");
  }
  return lines.join("\n");
}

function statusLabel(s) {
  return (
    {
      idea: "idee",
      planning: "in planificare",
      "in-progress": "in lucru",
      done: "finalizat",
    }[s] || s
  );
}

function describeShape(s, ppm) {
  const m = (px) => (ppm ? (px / ppm).toFixed(2) + " m" : Math.round(px) + " px");
  if (s.type === "rect") {
    const w = m(Math.abs(s.w));
    const h = m(Math.abs(s.h));
    const area = ppm ? `, suprafata ~${((Math.abs(s.w) * Math.abs(s.h)) / (ppm * ppm)).toFixed(2)} m²` : "";
    return `dreptunghi ${w} x ${h}${area}${s.label ? ` - "${s.label}"` : ""}`;
  }
  if (s.type === "circle") {
    const r = m(s.r);
    const area = ppm ? `, suprafata ~${((Math.PI * s.r * s.r) / (ppm * ppm)).toFixed(2)} m²` : "";
    return `cerc raza ${r}${area}${s.label ? ` - "${s.label}"` : ""}`;
  }
  if (s.type === "measure" || s.type === "line") {
    const len = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    return `masuratoare ${m(len)}${s.label ? ` - "${s.label}"` : ""}`;
  }
  if (s.type === "calibrate") {
    return `linie de calibrare`;
  }
  if (s.type === "text") {
    return `text "${s.label || ""}"`;
  }
  return s.type;
}
