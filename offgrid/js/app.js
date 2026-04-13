// app.js — bootstrap si glue intre toate modulele

import { CanvasView } from "./canvas.js";
import { ToolController } from "./tools.js";
import { ProjectStore } from "./projects.js";
import {
  saveImage,
  loadImage,
  loadSettings,
  saveSettings,
} from "./storage.js";
import { exportPNG, exportPDF } from "./export.js";
import { ChatPanel } from "./ai-ui.js";
import { testConnection } from "./ai.js";

// State global minimal
const state = {
  store: new ProjectStore(),
  view: null,
  tools: null,
  chat: null,
  currentImage: null, // HTMLImageElement
  pendingCalibrationShape: null,
  pendingLabelCallback: null,
};

// === Initializare ===
function init() {
  const canvas = document.getElementById("board");
  state.view = new CanvasView(canvas);

  state.tools = new ToolController(state.view, {
    onShapeAdded: handleShapeAdded,
    onShapeDeleted: handleShapeDeleted,
    onCalibrate: handleCalibrate,
    requestLabel: requestLabel,
  });

  state.chat = new ChatPanel({
    messagesEl: document.getElementById("chat-messages"),
    inputEl: document.getElementById("chat-input"),
    sendBtn: document.getElementById("chat-send"),
    usageEl: document.getElementById("chat-usage"),
    getActiveProject: () => state.store.active(),
    getActiveImage: () => state.currentImage,
  });

  bindToolbar();
  bindSidebar();
  bindModals();
  bindAIPanel();

  renderProjectList();
  loadActiveProject();
}

// === Toolbar ===
function bindToolbar() {
  const toolBtns = document.querySelectorAll("#tools-group .tool-btn");
  toolBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      toolBtns.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      state.tools.setTool(btn.dataset.tool);
    });
  });

  document.getElementById("color-picker").addEventListener("input", (e) => {
    state.tools.setColor(e.target.value);
  });

  document.getElementById("btn-upload").addEventListener("click", () => {
    if (!state.store.active()) {
      alert("Creeaza un proiect intai.");
      return;
    }
    document.getElementById("file-input").click();
  });

  document.getElementById("file-input").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const project = state.store.active();
    if (!project) return;
    await saveImage(project.id, file);
    await loadImageForActive();
    e.target.value = "";
  });

  document.getElementById("btn-zoom-in").addEventListener("click", () => state.view.zoomBy(1.2));
  document.getElementById("btn-zoom-out").addEventListener("click", () => state.view.zoomBy(1 / 1.2));
  document.getElementById("btn-zoom-fit").addEventListener("click", () => state.view.fitToScreen());

  document.getElementById("btn-export-png").addEventListener("click", async () => {
    const p = state.store.active();
    if (!p) return alert("Niciun proiect activ.");
    if (!state.currentImage) return alert("Incarca o imagine in proiect intai.");
    await exportPNG(p, state.currentImage);
  });

  document.getElementById("btn-export-pdf").addEventListener("click", async () => {
    const p = state.store.active();
    if (!p) return alert("Niciun proiect activ.");
    if (!state.currentImage) return alert("Incarca o imagine in proiect intai.");
    await exportPDF(p, state.currentImage);
  });

  document.getElementById("btn-settings").addEventListener("click", openSettings);

  document.getElementById("btn-toggle-ai").addEventListener("click", () => {
    document.getElementById("ai-panel").classList.toggle("hidden-panel");
    state.view.resize();
  });
}

// === Sidebar proiecte ===
function bindSidebar() {
  document.getElementById("btn-new-project").addEventListener("click", () => {
    const name = prompt("Nume proiect nou:", "Proiect nou");
    if (!name) return;
    state.store.create(name);
    renderProjectList();
    loadActiveProject();
  });

  document.getElementById("btn-rename-project").addEventListener("click", () => {
    const p = state.store.active();
    if (!p) return;
    const name = prompt("Nume nou:", p.name);
    if (!name) return;
    state.store.update(p.id, { name });
    renderProjectList();
    document.getElementById("proj-name").value = name;
  });

  document.getElementById("btn-delete-project").addEventListener("click", async () => {
    const p = state.store.active();
    if (!p) return;
    if (!confirm(`Sterge proiectul "${p.name}"? Aceasta actiune nu se poate anula.`)) return;
    await state.store.delete(p.id);
    renderProjectList();
    loadActiveProject();
  });

  // Form fields cu auto-save (debounce)
  const debouncedSave = debounce((patch) => {
    const p = state.store.active();
    if (!p) return;
    state.store.update(p.id, patch);
    renderProjectList();
  }, 400);

  document.getElementById("proj-name").addEventListener("input", (e) =>
    debouncedSave({ name: e.target.value })
  );
  document.getElementById("proj-status").addEventListener("change", (e) =>
    debouncedSave({ status: e.target.value })
  );
  document.getElementById("proj-notes").addEventListener("input", (e) =>
    debouncedSave({ notes: e.target.value })
  );
}

function renderProjectList() {
  const list = document.getElementById("project-list");
  list.innerHTML = "";
  const projects = state.store.list();
  for (const p of projects) {
    const li = document.createElement("li");
    if (p.id === state.store.activeId) li.classList.add("active");
    const name = document.createElement("span");
    name.textContent = p.name;
    const badge = document.createElement("span");
    badge.className = "status-badge " + p.status;
    badge.textContent = labelStatus(p.status);
    li.appendChild(name);
    li.appendChild(badge);
    li.addEventListener("click", () => {
      state.store.setActive(p.id);
      loadActiveProject();
      renderProjectList();
    });
    list.appendChild(li);
  }
}

function labelStatus(s) {
  return (
    {
      idea: "idee",
      planning: "planificare",
      "in-progress": "in lucru",
      done: "gata",
    }[s] || s
  );
}

async function loadActiveProject() {
  const p = state.store.active();
  const form = document.getElementById("active-project-form");
  const empty = document.getElementById("canvas-empty");

  if (!p) {
    form.hidden = true;
    state.view.setImage(null);
    state.view.setShapes([]);
    state.view.setPixelsPerMeter(null);
    state.currentImage = null;
    empty.style.display = "flex";
    state.chat.setProject(null);
    return;
  }

  form.hidden = false;
  document.getElementById("proj-name").value = p.name;
  document.getElementById("proj-status").value = p.status;
  document.getElementById("proj-notes").value = p.notes || "";
  document.getElementById("proj-scale-info").textContent = p.pixelsPerMeter
    ? `Calibrat: ${p.pixelsPerMeter.toFixed(1)} px/m`
    : "Necalibrat";

  state.view.setShapes(p.shapes);
  state.view.setPixelsPerMeter(p.pixelsPerMeter);
  await loadImageForActive();
  state.chat.setProject(p.id);
}

async function loadImageForActive() {
  const p = state.store.active();
  const empty = document.getElementById("canvas-empty");
  if (!p) return;
  const blob = await loadImage(p.id);
  if (!blob) {
    state.currentImage = null;
    state.view.setImage(null);
    empty.style.display = "flex";
    return;
  }
  const img = new Image();
  img.onload = () => {
    state.currentImage = img;
    state.view.setImage(img);
    empty.style.display = "none";
  };
  img.src = URL.createObjectURL(blob);
}

// === Shape callbacks ===
function handleShapeAdded(shape) {
  const p = state.store.active();
  if (!p) return;
  state.store.addShape(p.id, shape);
  state.view.setShapes(p.shapes);
}

function handleShapeDeleted(shapeId) {
  const p = state.store.active();
  if (!p) return;
  state.store.deleteShape(p.id, shapeId);
  state.view.selectShape(null);
  state.view.setShapes(p.shapes);
}

function handleCalibrate(shape, pixels) {
  state.pendingCalibrationShape = shape;
  document.getElementById("calib-pixels").textContent = Math.round(pixels);
  document.getElementById("modal-calibrate").hidden = false;
  document.getElementById("calib-meters").focus();
}

function requestLabel(initial, callback) {
  state.pendingLabelCallback = callback;
  const input = document.getElementById("label-input");
  input.value = initial || "";
  document.getElementById("modal-label").hidden = false;
  setTimeout(() => input.focus(), 50);
}

// === Modals ===
function bindModals() {
  // Calibrare
  document.getElementById("calib-cancel").addEventListener("click", () => {
    document.getElementById("modal-calibrate").hidden = true;
    state.pendingCalibrationShape = null;
  });
  document.getElementById("calib-ok").addEventListener("click", () => {
    const meters = parseFloat(document.getElementById("calib-meters").value);
    const s = state.pendingCalibrationShape;
    if (!meters || !s) {
      document.getElementById("modal-calibrate").hidden = true;
      return;
    }
    const px = Math.hypot(s.x2 - s.x1, s.y2 - s.y1);
    const ppm = px / meters;
    const p = state.store.active();
    state.store.setCalibration(p.id, ppm);
    state.view.setPixelsPerMeter(ppm);
    document.getElementById("proj-scale-info").textContent = `Calibrat: ${ppm.toFixed(1)} px/m`;
    document.getElementById("modal-calibrate").hidden = true;
    state.pendingCalibrationShape = null;
  });

  // Label
  document.getElementById("label-cancel").addEventListener("click", () => {
    document.getElementById("modal-label").hidden = true;
    if (state.pendingLabelCallback) state.pendingLabelCallback("");
    state.pendingLabelCallback = null;
  });
  document.getElementById("label-ok").addEventListener("click", () => {
    const v = document.getElementById("label-input").value.trim();
    document.getElementById("modal-label").hidden = true;
    if (state.pendingLabelCallback) state.pendingLabelCallback(v);
    state.pendingLabelCallback = null;
  });
  document.getElementById("label-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") document.getElementById("label-ok").click();
    if (e.key === "Escape") document.getElementById("label-cancel").click();
  });

  // Setari AI
  document.getElementById("setting-cancel").addEventListener("click", () => {
    document.getElementById("modal-settings").hidden = true;
  });
  document.getElementById("setting-save").addEventListener("click", () => {
    const apiKey = document.getElementById("setting-key").value.trim();
    const model = document.getElementById("setting-model").value;
    saveSettings({ apiKey, model });
    document.getElementById("setting-status").textContent = "Setari salvate.";
    setTimeout(() => {
      document.getElementById("modal-settings").hidden = true;
    }, 600);
  });
  document.getElementById("setting-test").addEventListener("click", async () => {
    const status = document.getElementById("setting-status");
    const apiKey = document.getElementById("setting-key").value.trim();
    const model = document.getElementById("setting-model").value;
    saveSettings({ apiKey, model });
    status.textContent = "Se testeaza...";
    try {
      const result = await testConnection();
      status.textContent = "OK: " + (result || "conexiune reusita");
    } catch (e) {
      status.textContent = "Eroare: " + e.message;
    }
  });
}

function openSettings() {
  const s = loadSettings();
  document.getElementById("setting-key").value = s.apiKey || "";
  document.getElementById("setting-model").value = s.model || "claude-opus-4-6";
  document.getElementById("setting-status").textContent = "";
  document.getElementById("modal-settings").hidden = false;
}

// === AI panel actions ===
function bindAIPanel() {
  document.getElementById("ai-checklist").addEventListener("click", () => state.chat.doChecklist());
  document.getElementById("ai-vision").addEventListener("click", () => state.chat.doVision());
  document.getElementById("ai-costs").addEventListener("click", () => state.chat.doCosts());
  document.getElementById("ai-search").addEventListener("click", () => state.chat.doSearch());
  document.getElementById("btn-clear-chat").addEventListener("click", () => state.chat.clearHistory());
}

// === Utils ===
function debounce(fn, ms) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}

// Pornire
init();
