"use client";

import { AnalysisResponse } from "./types";

export interface PreparedPhotoBundle {
  pngBlob: Blob | null;
  dataUrls: string[];
  photoCount: number;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Could not decode ${file.name}`));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error(`Could not read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

/**
 * Converts one or more uploaded image Files into:
 * 1) a single stacked PNG Blob (so all photos paste in one Ctrl+V in WhatsApp Web)
 * 2) individual PNG Data URLs (so text/html clipboard preserves every separate image too).
 */
export async function preparePhotoBundle(files: File[]): Promise<PreparedPhotoBundle> {
  if (!files || files.length === 0) {
    return { pngBlob: null, dataUrls: [], photoCount: 0 };
  }

  const images: HTMLImageElement[] = [];
  for (const file of files) {
    try {
      const img = await loadImageElement(file);
      images.push(img);
    } catch {
      // Skip unreadable file rather than failing the whole share
    }
  }

  if (images.length === 0) {
    return { pngBlob: null, dataUrls: [], photoCount: 0 };
  }

  const maxWidth = 1080;
  const gap = 16;

  const scaled = images.map((img) => {
    const ratio = img.width > maxWidth ? maxWidth / img.width : 1;
    const width = Math.max(1, Math.round(img.width * ratio));
    const height = Math.max(1, Math.round(img.height * ratio));
    return { img, width, height };
  });

  const dataUrls: string[] = [];
  for (const item of scaled) {
    const singleCanvas = document.createElement("canvas");
    singleCanvas.width = item.width;
    singleCanvas.height = item.height;
    const sCtx = singleCanvas.getContext("2d");
    if (sCtx) {
      sCtx.drawImage(item.img, 0, 0, item.width, item.height);
      dataUrls.push(singleCanvas.toDataURL("image/png"));
    }
  }

  const totalWidth = Math.max(...scaled.map((s) => s.width));
  const totalHeight =
    scaled.reduce((sum, s) => sum + s.height, 0) + gap * Math.max(0, scaled.length - 1);

  const combinedCanvas = document.createElement("canvas");
  combinedCanvas.width = totalWidth;
  combinedCanvas.height = totalHeight;
  const ctx = combinedCanvas.getContext("2d");
  if (!ctx) {
    return { pngBlob: null, dataUrls, photoCount: images.length };
  }

  ctx.fillStyle = "#FFFFFF";
  ctx.fillRect(0, 0, totalWidth, totalHeight);

  let yOffset = 0;
  for (const item of scaled) {
    const xOffset = Math.round((totalWidth - item.width) / 2);
    ctx.drawImage(item.img, xOffset, yOffset, item.width, item.height);
    yOffset += item.height + gap;
  }

  const pngBlob = await canvasToPngBlob(combinedCanvas);
  return {
    pngBlob,
    dataUrls,
    photoCount: images.length,
  };
}

export function buildWhatsAppScanMessage(options: {
  messageText?: string;
  botReply?: string;
  result?: AnalysisResponse | null;
  label?: string;
  photoCount?: number;
  appUrl?: string;
}): string {
  const { messageText, botReply, result, label, photoCount = 0, appUrl } = options;
  const lines: string[] = [];

  lines.push("*CyberGuard AI — Scam & Evidence Report*");

  if (result?.verdict) {
    const v = result.verdict;
    const title = v.scam_archetype.replace(/_/g, " ");
    lines.push(`Verdict: *${v.severity}* (${v.risk_score}/100) — ${title}`);
    if (v.actionable_advisory) {
      lines.push(`Advisory: ${v.actionable_advisory}`);
    }
  }

  if (label && label !== messageText) {
    lines.push(`Item: ${label}`);
  }

  if (photoCount > 0) {
    lines.push(`Attached Photos: ${photoCount} screenshot(s)`);
  }

  if (messageText && messageText.trim()) {
    lines.push("");
    lines.push("*Message Content:*");
    lines.push(messageText.trim());
  } else if (result?.evidence?.raw_text?.trim()) {
    lines.push("");
    lines.push("*Extracted Message / OCR:*");
    lines.push(result.evidence.raw_text.trim());
  }

  if (botReply && botReply.trim()) {
    lines.push("");
    lines.push("*CyberGuard Responder:*");
    lines.push(botReply.trim());
  }

  if (result?.verdict?.reasoning?.length) {
    lines.push("");
    lines.push("*Evidence:*");
    result.verdict.reasoning.forEach((item) => lines.push(`- ${item}`));
  }

  if (result?.verdict?.safety_checklist?.length) {
    lines.push("");
    lines.push("*Do this now:*");
    result.verdict.safety_checklist.forEach((step) => lines.push(`- ${step}`));
  }

  const urls = result?.evidence?.extracted_urls || [];
  const vpas = result?.evidence?.upi_vpas || [];
  if (urls.length > 0) {
    lines.push("");
    lines.push(`Flagged URLs: ${urls.join(", ")}`);
  }
  if (vpas.length > 0) {
    lines.push(`Flagged UPI VPAs: ${vpas.join(", ")}`);
  }

  if (appUrl) {
    lines.push("");
    lines.push(`Check suspicious links or screenshots: ${appUrl}`);
  }
  lines.push("Emergency Cyber Crime Helpline: Dial 1930 | https://cybercrime.gov.in");

  return lines.join("\n");
}

export function buildWhatsAppWebUrl(text?: string): string {
  const isMobile =
    typeof navigator !== "undefined" &&
    /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

  const clean = (text || "").trim();
  if (!clean) {
    return isMobile ? "https://wa.me/" : "https://web.whatsapp.com/";
  }

  // Trim URL query payload under ~1800 chars to avoid URL length errors; full text stays on clipboard.
  const urlText = clean.length > 1800 ? `${clean.slice(0, 1780)}...` : clean;
  const encoded = encodeURIComponent(urlText);
  return isMobile ? `https://wa.me/?text=${encoded}` : `https://web.whatsapp.com/send?text=${encoded}`;
}

export interface ImportedPhotoData {
  name: string;
  mime: string;
  dataUrl: string;
}

export function dataUrlsToFiles(photos: ImportedPhotoData[]): File[] {
  const out: File[] = [];
  for (let i = 0; i < photos.length; i += 1) {
    const p = photos[i];
    if (!p?.dataUrl || !p.dataUrl.includes(",")) continue;
    try {
      const [header, b64] = p.dataUrl.split(",", 2);
      const mimeMatch = header.match(/data:([^;]+);base64/i);
      const mime = p.mime || mimeMatch?.[1] || "image/png";
      const binary = atob(b64);
      const bytes = new Uint8Array(binary.length);
      for (let j = 0; j < binary.length; j += 1) {
        bytes[j] = binary.charCodeAt(j);
      }
      const fname = p.name || `whatsapp_photo_${i + 1}.png`;
      out.push(new File([bytes], fname, { type: mime }));
    } catch {
      // Skip malformed image entry
    }
  }
  return out;
}

export interface WhatsAppShareOutcome {
  waUrl: string;
  copiedText: boolean;
  copiedPhotoCount: number;
  popupOpened: boolean;
}

/**
 * Copies the entire text + attached photos into the system clipboard (rich HTML + plain text + PNG)
 * and opens WhatsApp Web with pre-filled text so pasting in chat attaches photos cleanly.
 */
export async function copyEverythingAndOpenWhatsApp(options: {
  text?: string;
  photos?: File[];
  preparedBundle?: PreparedPhotoBundle | null;
  redirectSameTabIfBlocked?: boolean;
}): Promise<WhatsAppShareOutcome> {
  const { text = "", photos = [], preparedBundle, redirectSameTabIfBlocked = true } = options;
  const finalText = text.trim();
  const waUrl = buildWhatsAppWebUrl(finalText);

  const bundle =
    preparedBundle && preparedBundle.photoCount === photos.length
      ? preparedBundle
      : await preparePhotoBundle(photos);

  let copiedText = false;
  let copiedPhotoCount = 0;

  if ((finalText || bundle.pngBlob) && typeof navigator !== "undefined" && navigator.clipboard) {
    try {
      if (bundle.pngBlob && typeof ClipboardItem !== "undefined") {
        const htmlImgs = bundle.dataUrls
          .map(
            (src) =>
              `<p><img src="${src}" alt="Attached evidence" style="max-width:640px;height:auto;" /></p>`
          )
          .join("");
        const htmlDoc = `<div>${finalText ? `<pre style="font-family:Inter,sans-serif;white-space:pre-wrap;">${escapeHtml(finalText)}</pre>` : ""}${htmlImgs}</div>`;

        try {
          const items: Record<string, Blob> = {
            "text/html": new Blob([htmlDoc], { type: "text/html" }),
            "image/png": bundle.pngBlob,
          };
          if (finalText) {
            items["text/plain"] = new Blob([finalText], { type: "text/plain" });
          }
          await navigator.clipboard.write([new ClipboardItem(items)]);
          copiedText = Boolean(finalText);
          copiedPhotoCount = bundle.photoCount;
        } catch {
          try {
            const fallbackItems: Record<string, Blob> = { "image/png": bundle.pngBlob };
            if (finalText) {
              fallbackItems["text/plain"] = new Blob([finalText], { type: "text/plain" });
            }
            await navigator.clipboard.write([new ClipboardItem(fallbackItems)]);
            copiedText = Boolean(finalText);
            copiedPhotoCount = bundle.photoCount;
          } catch {
            try {
              await navigator.clipboard.write([new ClipboardItem({ "image/png": bundle.pngBlob })]);
              copiedPhotoCount = bundle.photoCount;
              copiedText = Boolean(finalText);
            } catch {
              if (finalText) {
                await navigator.clipboard.writeText(finalText);
                copiedText = true;
              }
            }
          }
        }
      } else if (finalText) {
        await navigator.clipboard.writeText(finalText);
        copiedText = true;
      }
    } catch {
      // Clipboard denied by browser policy; waUrl still opens WhatsApp directly
    }
  }

  let popupOpened = false;
  if (typeof window !== "undefined") {
    try {
      window.postMessage(
        {
          source: "cyberguard-webapp",
          type: "CG_OPENED_WHATSAPP",
          origin: window.location.origin,
        },
        window.location.origin
      );
    } catch {
      // Ignore bridge notification failure
    }
    const win = window.open(waUrl, "_blank", "noopener,noreferrer");
    popupOpened = Boolean(win);
    if (!win && redirectSameTabIfBlocked) {
      window.location.href = waUrl;
    }
  }

  return {
    waUrl,
    copiedText,
    copiedPhotoCount,
    popupOpened,
  };
}
