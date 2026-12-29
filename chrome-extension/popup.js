const DEFAULT_URL = "https://cyberguard-ai-f548.onrender.com";

const appUrlInput = document.getElementById("appUrl");
const autoToggle = document.getElementById("autoToggle");
const statusEl = document.getElementById("status");

chrome.storage.local.get(["cyberguardUrl", "autoRedirectOnCopy"], (res) => {
  appUrlInput.value = res.cyberguardUrl || DEFAULT_URL;
  autoToggle.checked = typeof res.autoRedirectOnCopy === "boolean" ? res.autoRedirectOnCopy : true;
});

function saveSettings(msg) {
  const url = (appUrlInput.value || DEFAULT_URL).trim().replace(/\/+$/, "");
  chrome.storage.local.set(
    {
      cyberguardUrl: url,
      autoRedirectOnCopy: autoToggle.checked,
    },
    () => {
      statusEl.textContent = msg || "Saved.";
      setTimeout(() => {
        statusEl.textContent = "";
      }, 2000);
    }
  );
}

document.getElementById("saveBtn").addEventListener("click", () => saveSettings("Settings saved."));
autoToggle.addEventListener("change", () =>
  saveSettings(autoToggle.checked ? "Auto-redirect enabled." : "Auto-redirect paused.")
);

document.getElementById("openAppBtn").addEventListener("click", () => {
  const url = (appUrlInput.value || DEFAULT_URL).trim().replace(/\/+$/, "");
  chrome.tabs.create({ url });
});

document.getElementById("openWaBtn").addEventListener("click", () => {
  chrome.tabs.create({ url: "https://web.whatsapp.com/" });
});
