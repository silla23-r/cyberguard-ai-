const DEFAULT_APP_URL = "https://cyberguard-ai-f548.onrender.com";

chrome.runtime.onInstalled.addListener(async () => {
  const existing = await chrome.storage.local.get(["cyberguardUrl", "autoRedirectOnCopy"]);
  const updates = {};
  if (!existing.cyberguardUrl) updates.cyberguardUrl = DEFAULT_APP_URL;
  if (typeof existing.autoRedirectOnCopy !== "boolean") updates.autoRedirectOnCopy = true;
  if (Object.keys(updates).length > 0) {
    await chrome.storage.local.set(updates);
  }
});

async function getAppConfig() {
  const data = await chrome.storage.local.get([
    "cyberguardUrl",
    "cyberguardTabId",
    "autoRedirectOnCopy",
  ]);
  return {
    cyberguardUrl: (data.cyberguardUrl || DEFAULT_APP_URL).replace(/\/+$/, ""),
    cyberguardTabId: data.cyberguardTabId || null,
    autoRedirectOnCopy:
      typeof data.autoRedirectOnCopy === "boolean" ? data.autoRedirectOnCopy : true,
  };
}

async function deliverToExistingOrOpen(appUrl, storedTabId, whatsappSenderTabId, payload) {
  let targetTab = null;

  if (storedTabId && storedTabId !== whatsappSenderTabId) {
    try {
      const candidate = await chrome.tabs.get(storedTabId);
      if (candidate && candidate.url && candidate.url.startsWith(appUrl)) {
        targetTab = candidate;
      }
    } catch {
      targetTab = null;
    }
  }

  if (!targetTab) {
    const allTabs = await chrome.tabs.query({});
    targetTab =
      allTabs.find(
        (t) => t.id !== whatsappSenderTabId && t.url && t.url.startsWith(appUrl)
      ) || null;
  }

  if (targetTab && targetTab.id) {
    await chrome.storage.local.set({ cyberguardTabId: targetTab.id });
    try {
      await chrome.windows.update(targetTab.windowId, { focused: true });
    } catch {
      // Ignore window focus restriction
    }
    await chrome.tabs.update(targetTab.id, { active: true });
    try {
      await chrome.tabs.sendMessage(targetTab.id, {
        type: "CG_DELIVER_NOW",
        payload,
      });
      return;
    } catch {
      // Bridge wasn't injected yet on that tab; reload with import query flag
      await chrome.tabs.update(targetTab.id, { url: `${appUrl}/?wa_import=1`, active: true });
      return;
    }
  }

  // No open CyberGuard tab found (e.g. same-tab redirect replaced it): redirect WhatsApp tab back directly
  const importUrl = `${appUrl}/?wa_import=1`;
  if (whatsappSenderTabId) {
    await chrome.tabs.update(whatsappSenderTabId, { url: importUrl, active: true });
  } else {
    await chrome.tabs.create({ url: importUrl, active: true });
  }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg !== "object") return;

  if (msg.type === "CG_REGISTER_APP") {
    const updates = {};
    if (msg.origin && /^https?:\/\//i.test(msg.origin)) {
      updates.cyberguardUrl = msg.origin.replace(/\/+$/, "");
    }
    if (sender.tab?.id) {
      updates.cyberguardTabId = sender.tab.id;
    }
    chrome.storage.local.set(updates).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "CG_LAUNCHED_WHATSAPP") {
    const updates = { launchedFromCyberguardAt: Date.now() };
    if (msg.origin && /^https?:\/\//i.test(msg.origin)) {
      updates.cyberguardUrl = msg.origin.replace(/\/+$/, "");
    }
    if (sender.tab?.id) {
      updates.cyberguardTabId = sender.tab.id;
    }
    chrome.storage.local.set(updates).then(() => sendResponse({ ok: true }));
    return true;
  }

  if (msg.type === "CG_CAPTURED_PAYLOAD") {
    (async () => {
      const cfg = await getAppConfig();
      const payload = {
        text: String(msg.text || ""),
        photos: Array.isArray(msg.photos) ? msg.photos : [],
        sourceChat: String(msg.sourceChat || ""),
        capturedAt: Date.now(),
      };
      await chrome.storage.local.set({ pendingPayload: payload });
      await deliverToExistingOrOpen(
        cfg.cyberguardUrl,
        cfg.cyberguardTabId,
        sender.tab?.id || null,
        payload
      );
      sendResponse({ ok: true, targetUrl: cfg.cyberguardUrl });
    })();
    return true;
  }
});
