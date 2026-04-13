// ai.js — client Anthropic Claude API direct din browser

import { loadSettings } from "./storage.js";
import { projectContextText } from "./projects.js";

const API_URL = "https://api.anthropic.com/v1/messages";
const ANTHROPIC_VERSION = "2023-06-01";

const SYSTEM_PROMPT = `Esti un arhitect cu experienta in case offgrid din Romania. Ajuti utilizatorul sa-si planifice proiectele pentru casa lui offgrid. Ai acces la planul/poza proiectului si la masuratorile/adnotarile facute de utilizator pe imagine.

Rolul tau:
- Recomanda pasi practici si concreti, nu doar generalitati
- Sugereaza materiale disponibile pe piata din Romania (Dedeman, Leroy Merlin, Hornbach, magazine de specialitate)
- Avertizeaza asupra riscurilor: autorizatii, izolatie, fundatie, panta acoperisului pentru panouri solare, distante minime, riscuri seismice si la inghet
- Cand userul iti cere costuri, da estimari orientative in RON cu range realist (low/avg/high)
- Cand userul iti cere checklist, da o lista numerotata cu pasi in ordine cronologica
- Daca lipseste informatie critica, intreaba inainte de a recomanda
- Raspunde IN ROMANA, concis, structurat cu liste si subtitluri markdown
- Cand analizezi o imagine, descrie pe scurt ce vezi, apoi da observatii si recomandari specifice`;

function getSettings() {
  return loadSettings();
}

function ensureKey() {
  const s = getSettings();
  if (!s.apiKey) {
    throw new Error(
      "Cheia API Anthropic nu este setata. Apasa butonul \"Setari AI\" din toolbar si introdu o cheie."
    );
  }
  return s;
}

async function callClaude({ messages, system, maxTokens = 1024, useCache = true }) {
  const { apiKey, model } = ensureKey();

  // Prompt caching: marcam system prompt-ul ca cacheable daca e folosit repetat
  const systemContent = useCache
    ? [
        { type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } },
        ...(system ? [{ type: "text", text: system, cache_control: { type: "ephemeral" } }] : []),
      ]
    : SYSTEM_PROMPT + (system ? "\n\n" + system : "");

  const body = {
    model,
    max_tokens: maxTokens,
    system: systemContent,
    messages,
  };

  const res = await fetch(API_URL, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": apiKey,
      "anthropic-version": ANTHROPIC_VERSION,
      "anthropic-dangerous-direct-browser-access": "true",
    },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    let detail = "";
    try {
      const j = await res.json();
      detail = j?.error?.message || JSON.stringify(j);
    } catch (e) {
      detail = await res.text();
    }
    throw new Error(`API error ${res.status}: ${detail}`);
  }

  const data = await res.json();
  const text = data.content
    ?.filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("\n") || "";
  return { text, usage: data.usage };
}

// Test rapid de conexiune (1 token)
export async function testConnection() {
  const out = await callClaude({
    messages: [{ role: "user", content: "Spune doar OK." }],
    maxTokens: 16,
    useCache: false,
  });
  return out.text;
}

// Chat liber — primeste istoricul + mesajul nou
export async function chat(project, history, userMessage) {
  const ctx = projectContextText(project);
  const system = `CONTEXT PROIECT:\n${ctx}`;

  const messages = [
    ...history.map((m) => ({ role: m.role, content: m.content })),
    { role: "user", content: userMessage },
  ];

  return callClaude({ messages, system, maxTokens: 1500 });
}

// Genereaza checklist pentru proiectul curent
export async function generateChecklist(project) {
  const ctx = projectContextText(project);
  const system = `CONTEXT PROIECT:\n${ctx}`;
  return callClaude({
    messages: [
      {
        role: "user",
        content:
          "Genereaza un checklist numerotat cu pasii necesari pentru a duce acest proiect la final, in ordine cronologica. Include autorizatii daca e cazul, masuratori suplimentare necesare, materiale principale si verificari critice.",
      },
    ],
    system,
    maxTokens: 1500,
  });
}

// Estimeaza costuri si materiale pe baza shape-urilor calibrate
export async function estimateCosts(project) {
  const ctx = projectContextText(project);
  const system = `CONTEXT PROIECT:\n${ctx}`;
  return callClaude({
    messages: [
      {
        role: "user",
        content:
          "Pe baza shape-urilor desenate si masuratorilor disponibile, estimeaza materialele necesare si costurile orientative in RON (range low/avg/high) pe categorii. Marcheaza explicit daca lipsesc date critice si ce ar trebui masurat in plus.",
      },
    ],
    system,
    maxTokens: 2000,
  });
}

// Cauta materiale dupa o interogare libera
export async function searchMaterials(query) {
  return callClaude({
    messages: [
      {
        role: "user",
        content: `Recomanda materiale pentru: "${query}". Pentru fiecare optiune da: nume produs, specificatii cheie, magazine din Romania unde se gaseste de obicei (Dedeman, Leroy Merlin, Hornbach, magazine de specialitate), si range de pret in RON. Marcheaza alternative bugetare si premium.`,
      },
    ],
    maxTokens: 1500,
    useCache: false,
  });
}

// Analiza vizuala a unei imagini (canvas blob/dataURL)
export async function analyzeImage(project, imageBlob) {
  const base64 = await blobToBase64(imageBlob);
  const ctx = projectContextText(project);
  const system = `CONTEXT PROIECT:\n${ctx}`;

  const messages = [
    {
      role: "user",
      content: [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: imageBlob.type || "image/png",
            data: base64,
          },
        },
        {
          type: "text",
          text: "Aceasta este imaginea proiectului meu (cu adnotarile mele). Descrie scurt ce vezi, apoi da observatii si recomandari concrete: ce e bine, ce ar trebui schimbat, unde sa pun panourile/rezervorul/etc., riscuri identificate. Foloseste contextul proiectului din system prompt.",
        },
      ],
    },
  ];

  return callClaude({ messages, system, maxTokens: 2000 });
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = reader.result; // "data:image/png;base64,...."
      const comma = result.indexOf(",");
      resolve(result.slice(comma + 1));
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
