// storage.js — wrapper IndexedDB pentru imagini + localStorage pentru metadata

const DB_NAME = "offgridDB";
const DB_VERSION = 1;
const IMAGE_STORE = "images";

const LS_PROJECTS = "offgrid.projects";
const LS_SETTINGS = "offgrid.settings";
const LS_CHAT_PREFIX = "offgrid.chat.";

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IMAGE_STORE)) {
        db.createObjectStore(IMAGE_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function tx(storeName, mode) {
  return openDB().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

export async function saveImage(projectId, blob) {
  const store = await tx(IMAGE_STORE, "readwrite");
  return new Promise((resolve, reject) => {
    const req = store.put(blob, projectId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

export async function loadImage(projectId) {
  const store = await tx(IMAGE_STORE, "readonly");
  return new Promise((resolve, reject) => {
    const req = store.get(projectId);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteImage(projectId) {
  const store = await tx(IMAGE_STORE, "readwrite");
  return new Promise((resolve, reject) => {
    const req = store.delete(projectId);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}

// Proiecte
export function loadProjects() {
  try {
    const raw = localStorage.getItem(LS_PROJECTS);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    console.warn("loadProjects failed", e);
    return [];
  }
}

export function saveProjects(projects) {
  localStorage.setItem(LS_PROJECTS, JSON.stringify(projects));
}

// Setari
export function loadSettings() {
  try {
    const raw = localStorage.getItem(LS_SETTINGS);
    return raw ? JSON.parse(raw) : { apiKey: "", model: "claude-opus-4-6" };
  } catch (e) {
    return { apiKey: "", model: "claude-opus-4-6" };
  }
}

export function saveSettings(settings) {
  localStorage.setItem(LS_SETTINGS, JSON.stringify(settings));
}

// Chat history per proiect
export function loadChatHistory(projectId) {
  try {
    const raw = localStorage.getItem(LS_CHAT_PREFIX + projectId);
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

export function saveChatHistory(projectId, messages) {
  // pastram doar ultimele 20 ca sa nu umflam localStorage
  const truncated = messages.slice(-20);
  localStorage.setItem(LS_CHAT_PREFIX + projectId, JSON.stringify(truncated));
}

export function deleteChatHistory(projectId) {
  localStorage.removeItem(LS_CHAT_PREFIX + projectId);
}
