// ai-ui.js — UI pentru panel-ul de chat AI

import {
  chat,
  generateChecklist,
  estimateCosts,
  searchMaterials,
  analyzeImage,
} from "./ai.js";
import {
  loadChatHistory,
  saveChatHistory,
  deleteChatHistory,
} from "./storage.js";
import { renderProjectToCanvas } from "./export.js";

export class ChatPanel {
  constructor(opts) {
    this.messagesEl = opts.messagesEl;
    this.inputEl = opts.inputEl;
    this.sendBtn = opts.sendBtn;
    this.usageEl = opts.usageEl;
    this.getActiveProject = opts.getActiveProject;
    this.getActiveImage = opts.getActiveImage;
    this.history = [];
    this.projectId = null;
    this.busy = false;

    this.sendBtn.addEventListener("click", () => this.handleSend());
    this.inputEl.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        this.handleSend();
      }
    });
  }

  setProject(projectId) {
    this.projectId = projectId;
    this.history = projectId ? loadChatHistory(projectId) : [];
    this.render();
  }

  clearHistory() {
    if (!this.projectId) return;
    if (!confirm("Sterge istoricul chat-ului pentru proiectul curent?")) return;
    this.history = [];
    deleteChatHistory(this.projectId);
    this.render();
  }

  render() {
    this.messagesEl.innerHTML = "";
    if (!this.history.length) {
      const empty = document.createElement("div");
      empty.className = "chat-empty";
      empty.textContent = "Pune o intrebare arhitectului AI sau foloseste un buton de mai sus.";
      this.messagesEl.appendChild(empty);
      return;
    }
    for (const msg of this.history) {
      this.messagesEl.appendChild(this.renderMessage(msg));
    }
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  renderMessage(msg) {
    const div = document.createElement("div");
    div.className = `chat-msg ${msg.role}`;
    if (msg.role === "user") {
      div.textContent = msg.content;
    } else {
      try {
        div.innerHTML = window.marked.parse(msg.content || "");
      } catch (e) {
        div.textContent = msg.content;
      }
    }
    return div;
  }

  appendThinking() {
    const div = document.createElement("div");
    div.className = "chat-msg thinking";
    div.textContent = "Se gandeste...";
    div.id = "thinking-bubble";
    this.messagesEl.appendChild(div);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  removeThinking() {
    document.getElementById("thinking-bubble")?.remove();
  }

  async handleSend() {
    const text = this.inputEl.value.trim();
    if (!text || this.busy) return;
    this.inputEl.value = "";
    await this.runUserTurn(text, (project, history) => chat(project, history, text));
  }

  async runQuickAction(label, fn) {
    if (this.busy) return;
    await this.runUserTurn(`[${label}]`, fn);
  }

  async runUserTurn(userVisibleText, fn) {
    const project = this.getActiveProject();
    if (!project) {
      this.showError("Selecteaza sau creeaza un proiect intai.");
      return;
    }

    this.busy = true;
    this.sendBtn.disabled = true;

    this.history.push({ role: "user", content: userVisibleText });
    this.render();
    this.appendThinking();

    try {
      const result = await fn(project, this.history.slice(0, -1));
      this.removeThinking();
      this.history.push({ role: "assistant", content: result.text });
      saveChatHistory(this.projectId, this.history);
      this.render();
      this.showUsage(result.usage);
    } catch (err) {
      this.removeThinking();
      this.history.pop(); // scoatem mesajul user-ului ca sa nu salvam unul fara raspuns
      this.render();
      this.showError(err.message);
    } finally {
      this.busy = false;
      this.sendBtn.disabled = false;
    }
  }

  showError(message) {
    const div = document.createElement("div");
    div.className = "chat-msg error";
    div.textContent = "Eroare: " + message;
    this.messagesEl.appendChild(div);
    this.messagesEl.scrollTop = this.messagesEl.scrollHeight;
  }

  showUsage(usage) {
    if (!usage) {
      this.usageEl.textContent = "";
      return;
    }
    const inT = usage.input_tokens ?? 0;
    const outT = usage.output_tokens ?? 0;
    const cacheR = usage.cache_read_input_tokens ?? 0;
    const cacheC = usage.cache_creation_input_tokens ?? 0;
    let str = `tokens: ${inT} in / ${outT} out`;
    if (cacheR) str += ` (cached: ${cacheR})`;
    else if (cacheC) str += ` (cache create: ${cacheC})`;
    this.usageEl.textContent = str;
  }

  // Quick actions
  doChecklist() {
    return this.runQuickAction("Genereaza checklist", (p) => generateChecklist(p));
  }

  doCosts() {
    return this.runQuickAction("Estimeaza costuri", (p) => estimateCosts(p));
  }

  doSearch() {
    const q = prompt("Ce material cauti?");
    if (!q) return;
    return this.runQuickAction(`Cauta: ${q}`, () => searchMaterials(q));
  }

  async doVision() {
    const image = this.getActiveImage();
    if (!image) {
      this.showError("Incarca o imagine in proiect inainte de analiza vizuala.");
      return;
    }
    return this.runQuickAction("Analizeaza imaginea", async (p) => {
      // randam canvas-ul cu adnotari, apoi il trimitem ca blob
      const off = renderProjectToCanvas(p, image);
      const blob = await new Promise((res) => off.toBlob(res, "image/png"));
      return analyzeImage(p, blob);
    });
  }
}
