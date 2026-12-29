(function () {
  const MIN_PHOTO_DIM = 64;
  const MAX_PHOTOS = 5;
  let autoRedirectOnCopy = true;
  let lastTriggerAt = 0;

  chrome.storage.local.get(["autoRedirectOnCopy"], (res) => {
    if (typeof res.autoRedirectOnCopy === "boolean") {
      autoRedirectOnCopy = res.autoRedirectOnCopy;
    }
    updateFloatingPill();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.autoRedirectOnCopy) {
      autoRedirectOnCopy = Boolean(changes.autoRedirectOnCopy.newValue);
      updateFloatingPill();
    }
  });

  function getActiveChatName() {
    const headerTitle =
      document.querySelector('#main header span[title]') ||
      document.querySelector('#main header [data-testid="conversation-info-header-chat-title"]');
    return headerTitle ? (headerTitle.getAttribute("title") || headerTitle.textContent || "").trim() : "";
  }

  async function urlToPhotoPayload(src, index) {
    try {
      const resp = await fetch(src);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      if (!blob.type.startsWith("image/") && !src.startsWith("data:image/")) return null;
      const dataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = () => reject(new Error("FileReader failed"));
        reader.readAsDataURL(blob);
      });
      const ext = (blob.type.split("/")[1] || "png").split(";")[0];
      return {
        name: `whatsapp_photo_${index + 1}.${ext}`,
        mime: blob.type || "image/png",
        dataUrl,
      };
    } catch {
      return null;
    }
  }

  function collectImagesFromContainer(container) {
    if (!container) return [];
    const urls = [];
    const imgs = container.querySelectorAll("img[src]");
    for (const img of imgs) {
      const src = img.getAttribute("src") || "";
      if (!src || (!src.startsWith("blob:") && !src.startsWith("data:image/"))) continue;
      if (img.hasAttribute("data-plain-text") || img.className?.includes?.("emoji")) continue;
      const rect = img.getBoundingClientRect();
      const w = Math.max(rect.width, img.naturalWidth || 0);
      const h = Math.max(rect.height, img.naturalHeight || 0);
      if (w >= MIN_PHOTO_DIM && h >= MIN_PHOTO_DIM) {
        urls.push(src);
      }
    }
    return urls;
  }

  function findVisibleMediaViewerImages() {
    const urls = [];
    const viewer =
      document.querySelector('[data-testid="media-viewer"]') ||
      document.querySelector('div[role="dialog"]');
    if (viewer) {
      urls.push(...collectImagesFromContainer(viewer));
    }
    return urls;
  }

  function extractTextFromRow(rowEl) {
    if (!rowEl) return "";
    const parts = [];
    const copyables = rowEl.querySelectorAll(".copyable-text, [data-pre-plain-text]");
    for (const el of copyables) {
      const t = (el.innerText || el.textContent || "").trim();
      if (t) parts.push(t);
    }
    return parts.join("\n").trim();
  }

  async function captureSelectionAndSend(forceFromButton) {
    const now = Date.now();
    if (!forceFromButton && now - lastTriggerAt < 400) return;
    lastTriggerAt = now;

    const sel = window.getSelection();
    let capturedText = sel ? sel.toString().trim() : "";
    const imageUrlSet = new Set();

    // 1. Check message rows intersecting current selection
    if (sel && sel.rangeCount > 0) {
      const range = sel.getRangeAt(0);
      const anchorEl =
        range.commonAncestorContainer?.nodeType === 1
          ? range.commonAncestorContainer
          : range.commonAncestorContainer?.parentElement;

      if (anchorEl) {
        const row = anchorEl.closest?.('[data-id], [role="row"], .message-in, .message-out');
        if (row) {
          for (const u of collectImagesFromContainer(row)) imageUrlSet.add(u);
          if (!capturedText) capturedText = extractTextFromRow(row);
        }
        // Check images inside multi-message selection fragment
        const allRows = document.querySelectorAll('[data-id], [role="row"]');
        for (const r of allRows) {
          try {
            if (sel.containsNode(r, true)) {
              for (const u of collectImagesFromContainer(r)) imageUrlSet.add(u);
            }
          } catch {
            // Ignore detached range node
          }
        }
      }
    }

    // 2. Check open WhatsApp media viewer (e.g. when viewing or copying a photo directly)
    for (const u of findVisibleMediaViewerImages()) {
      imageUrlSet.add(u);
    }

    // 3. When user clicks manual button cleanly inside a chat with no text highlighted, grab latest visible message/photo
    if (forceFromButton && !capturedText && imageUrlSet.size === 0) {
      const rows = Array.from(document.querySelectorAll('#main [role="row"]'));
      const lastRow = rows[rows.length - 1];
      if (lastRow) {
        capturedText = extractTextFromRow(lastRow);
        for (const u of collectImagesFromContainer(lastRow)) imageUrlSet.add(u);
      }
    }

    if (!capturedText && imageUrlSet.size === 0) {
      if (forceFromButton) {
        showToast("Select a message or open a photo first to send to CyberGuard AI.");
      }
      return;
    }

    const imageUrls = Array.from(imageUrlSet).slice(0, MAX_PHOTOS);
    const photos = [];
    for (let i = 0; i < imageUrls.length; i += 1) {
      const item = await urlToPhotoPayload(imageUrls[i], i);
      if (item) photos.push(item);
    }

    showToast("Redirecting to CyberGuard AI...");
    chrome.runtime.sendMessage({
      type: "CG_CAPTURED_PAYLOAD",
      text: capturedText,
      photos,
      sourceChat: getActiveChatName(),
    });
  }

  // Intercept Copy (Ctrl+C or context menu Copy) on WhatsApp Web
  document.addEventListener(
    "copy",
    () => {
      if (!autoRedirectOnCopy) return;
      // Run shortly after copy so Chrome completes native clipboard copy too
      setTimeout(() => {
        captureSelectionAndSend(false);
      }, 60);
    },
    true
  );

  // Subtle floating CyberGuard Bridge widget inside WhatsApp Web
  let pillEl = null;
  let toastEl = null;

  function showToast(text) {
    if (!toastEl) {
      toastEl = document.createElement("div");
      toastEl.style.cssText =
        "position:fixed;bottom:76px;right:20px;z-index:999999;background:#101828;color:#fff;font:500 12px/1.4 Inter,system-ui,sans-serif;padding:8px 12px;border-radius:8px;box-shadow:0 8px 24px rgba(16,24,40,0.2);pointer-events:none;transition:opacity 0.2s";
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = text;
    toastEl.style.opacity = "1";
    clearTimeout(toastEl._hideTimer);
    toastEl._hideTimer = setTimeout(() => {
      if (toastEl) toastEl.style.opacity = "0";
    }, 2600);
  }

  function updateFloatingPill() {
    if (!pillEl) {
      pillEl = document.createElement("div");
      pillEl.id = "cyberguard-wa-bridge-pill";
      pillEl.style.cssText =
        "position:fixed;bottom:20px;right:20px;z-index:999998;display:flex;align-items:center;gap:6px;background:#fff;border:1px solid #E4E7EC;border-radius:10px;padding:6px 8px;box-shadow:0 8px 24px rgba(16,24,40,0.12);font:500 12px Inter,system-ui,sans-serif;color:#101828";

      const sendBtn = document.createElement("button");
      sendBtn.type = "button";
      sendBtn.textContent = "Scan in CyberGuard";
      sendBtn.style.cssText =
        "background:#1D4ED8;color:#fff;border:0;border-radius:6px;padding:6px 10px;font:500 12px Inter,sans-serif;cursor:pointer";
      sendBtn.addEventListener("click", () => captureSelectionAndSend(true));

      const toggleBtn = document.createElement("button");
      toggleBtn.type = "button";
      toggleBtn.id = "cg-wa-auto-toggle";
      toggleBtn.style.cssText =
        "background:#FAFAFB;color:#101828;border:1px solid #D0D5DD;border-radius:6px;padding:6px 8px;font:500 11px Inter,sans-serif;cursor:pointer";
      toggleBtn.addEventListener("click", () => {
        const next = !autoRedirectOnCopy;
        chrome.storage.local.set({ autoRedirectOnCopy: next });
      });

      pillEl.appendChild(sendBtn);
      pillEl.appendChild(toggleBtn);
      document.body.appendChild(pillEl);
    }

    const tBtn = document.getElementById("cg-wa-auto-toggle");
    if (tBtn) {
      tBtn.textContent = autoRedirectOnCopy ? "Copy Redirect: ON" : "Copy Redirect: OFF";
      tBtn.style.color = autoRedirectOnCopy ? "#027A48" : "#475467";
    }
  }

  if (document.body) {
    updateFloatingPill();
  } else {
    window.addEventListener("DOMContentLoaded", updateFloatingPill);
  }
})();
