(function () {
  function isCyberGuardPage() {
    const appMeta = document.querySelector('meta[name="application-name"]');
    if (appMeta && appMeta.getAttribute("content") === "CyberGuard AI") return true;
    return Boolean(document.getElementById("scan-section") || document.getElementById("scanCard"));
  }

  if (!isCyberGuardPage()) return;

  // Register this open CyberGuard tab so WhatsApp Copy knows where to redirect back
  chrome.runtime.sendMessage({
    type: "CG_REGISTER_APP",
    origin: window.location.origin,
  });

  function pushPayloadToPage(payload) {
    if (!payload || (!payload.text && (!payload.photos || payload.photos.length === 0))) return;
    window.postMessage(
      {
        source: "cyberguard-extension",
        type: "CG_WA_IMPORT",
        payload,
      },
      window.location.origin
    );
    chrome.runtime.sendMessage({ type: "CG_REGISTER_APP", origin: window.location.origin });
  }

  async function checkAndDeliverPending() {
    const data = await chrome.storage.local.get(["pendingPayload"]);
    if (data && data.pendingPayload) {
      const payload = data.pendingPayload;
      await chrome.storage.local.remove("pendingPayload");
      pushPayloadToPage(payload);
    }
  }

  // Deliver payload if CyberGuard just loaded/redirected via ?wa_import=1
  if (document.readyState === "complete") {
    checkAndDeliverPending();
  } else {
    window.addEventListener("load", checkAndDeliverPending);
  }

  // Deliver immediately if this CyberGuard tab was already open when user copied on WhatsApp
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === "CG_DELIVER_NOW" && msg.payload) {
      chrome.storage.local.remove("pendingPayload").catch(() => {});
      pushPayloadToPage(msg.payload);
      sendResponse({ ok: true });
    }
  });

  // Notify extension when CyberGuard triggers "Open WhatsApp Web" or signals readiness
  window.addEventListener("message", (event) => {
    if (event.origin !== window.location.origin || !event.data || typeof event.data !== "object") return;
    if (event.data.source !== "cyberguard-webapp") return;

    if (event.data.type === "CG_OPENED_WHATSAPP") {
      chrome.runtime.sendMessage({
        type: "CG_LAUNCHED_WHATSAPP",
        origin: window.location.origin,
      });
    } else if (event.data.type === "CG_WEBAPP_READY") {
      checkAndDeliverPending();
    }
  });
})();
