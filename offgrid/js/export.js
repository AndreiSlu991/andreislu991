// export.js — export PNG si PDF cu canvas redesenat la rezolutie nativa

import { CanvasView } from "./canvas.js";

// Randeaza un proiect pe un canvas off-screen la rezolutia nativa a imaginii
export function renderProjectToCanvas(project, image) {
  if (!image) return null;
  const off = document.createElement("canvas");
  off.width = image.width;
  off.height = image.height;

  // Reutilizam logica din CanvasView in mod offscreen (fara listener resize)
  const view = new CanvasView(off, { offscreen: true });
  view.dpr = 1;
  view.viewport = { x: 0, y: 0, scale: 1 };
  view.image = image;
  view.shapes = project.shapes || [];
  view.pixelsPerMeter = project.pixelsPerMeter;
  view.draw();
  return off;
}

export async function exportPNG(project, image) {
  const canvas = renderProjectToCanvas(project, image);
  if (!canvas) {
    alert("Nu exista imagine pentru proiect.");
    return;
  }
  return new Promise((resolve) => {
    canvas.toBlob((blob) => {
      const url = URL.createObjectURL(blob);
      triggerDownload(url, sanitizeName(project.name) + ".png");
      setTimeout(() => URL.revokeObjectURL(url), 5000);
      resolve();
    }, "image/png");
  });
}

export async function exportPDF(project, image) {
  const canvas = renderProjectToCanvas(project, image);
  if (!canvas) {
    alert("Nu exista imagine pentru proiect.");
    return;
  }
  const dataUrl = canvas.toDataURL("image/png");
  const { jsPDF } = window.jspdf;
  // dimensiune pagina in functie de raportul imaginii
  const orientation = canvas.width >= canvas.height ? "l" : "p";
  const pdf = new jsPDF({ orientation, unit: "mm", format: "a4" });
  const pageW = pdf.internal.pageSize.getWidth();
  const pageH = pdf.internal.pageSize.getHeight();
  const margin = 10;

  // Header
  pdf.setFontSize(16);
  pdf.text(project.name || "Proiect", margin, margin + 6);
  pdf.setFontSize(10);
  pdf.text(
    `Status: ${project.status} | Data export: ${new Date().toLocaleDateString("ro-RO")}`,
    margin,
    margin + 12
  );

  // Imagine
  const imgY = margin + 16;
  const availW = pageW - margin * 2;
  const availH = pageH - imgY - margin - 60; // lasam loc pentru note
  const ratio = Math.min(availW / canvas.width, availH / canvas.height);
  const w = canvas.width * ratio;
  const h = canvas.height * ratio;
  pdf.addImage(dataUrl, "PNG", margin, imgY, w, h);

  // Note + legenda pe pagina noua daca nu incape
  let cursorY = imgY + h + 6;
  if (cursorY > pageH - 50) {
    pdf.addPage();
    cursorY = margin;
  }

  pdf.setFontSize(11);
  pdf.text("Note proiect:", margin, cursorY);
  cursorY += 5;
  pdf.setFontSize(9);
  const noteLines = pdf.splitTextToSize(project.notes || "(fara note)", pageW - margin * 2);
  pdf.text(noteLines, margin, cursorY);
  cursorY += noteLines.length * 4 + 4;

  if (project.shapes?.length) {
    pdf.setFontSize(11);
    pdf.text("Legenda shape-uri:", margin, cursorY);
    cursorY += 5;
    pdf.setFontSize(9);
    for (const s of project.shapes) {
      const desc = describeShapeForPDF(s, project.pixelsPerMeter);
      pdf.text("- " + desc, margin, cursorY);
      cursorY += 4;
      if (cursorY > pageH - margin) {
        pdf.addPage();
        cursorY = margin;
      }
    }
  }

  pdf.save(sanitizeName(project.name) + ".pdf");
}

function describeShapeForPDF(s, ppm) {
  const m = (px) => (ppm ? (px / ppm).toFixed(2) + " m" : Math.round(px) + " px");
  if (s.type === "rect")
    return `dreptunghi ${m(Math.abs(s.w))} x ${m(Math.abs(s.h))}${s.label ? " - " + s.label : ""}`;
  if (s.type === "circle") return `cerc r=${m(s.r)}${s.label ? " - " + s.label : ""}`;
  if (s.type === "measure") return `masura ${m(Math.hypot(s.x2 - s.x1, s.y2 - s.y1))}`;
  if (s.type === "calibrate") return `linie calibrare`;
  if (s.type === "text") return `text: ${s.label}`;
  return s.type;
}

function triggerDownload(url, filename) {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

function sanitizeName(name) {
  return (name || "proiect").replace(/[^a-z0-9-_]+/gi, "_").slice(0, 40);
}
