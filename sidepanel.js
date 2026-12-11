const apiKeyEl = document.getElementById("apiKey");
const saveKeyBtn = document.getElementById("saveKey");
const hudToggleEl = document.getElementById("hudToggle");
const modelSelectEl = document.getElementById("modelSelect");
const askBtn = document.getElementById("askBtn");
const miniAnsEl = document.getElementById("miniAns");

chrome.storage.local.get(
  ["gemini_api_key", "selected_model", "hud_enabled", "last_answer"],
  (res) => {
    if (res.gemini_api_key) apiKeyEl.value = res.gemini_api_key;
    if (res.hud_enabled !== undefined) hudToggleEl.checked = res.hud_enabled;
    if (res.selected_model) modelSelectEl.value = res.selected_model;
    if (res.last_answer) miniAnsEl.textContent = res.last_answer;
  }
);

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.last_answer && changes.last_answer.newValue !== undefined) {
    miniAnsEl.textContent = changes.last_answer.newValue || "Chua co cau tra loi nao.";
  }
  if (changes.hud_enabled && changes.hud_enabled.newValue !== undefined) {
    hudToggleEl.checked = changes.hud_enabled.newValue;
  }
});

saveKeyBtn.addEventListener("click", () => {
  chrome.storage.local.set({ gemini_api_key: apiKeyEl.value.trim() }, () => {
    saveKeyBtn.textContent = "Xong";
    setTimeout(() => (saveKeyBtn.textContent = "Luu"), 1000);
  });
});

modelSelectEl.addEventListener("change", () => {
  chrome.storage.local.set({ selected_model: modelSelectEl.value });
});

hudToggleEl.addEventListener("change", () => {
  chrome.runtime.sendMessage({
    action: "POPUP_TOGGLE_HUD",
    enabled: hudToggleEl.checked
  });
});

askBtn.addEventListener("click", () => {
  chrome.runtime.sendMessage({ action: "POPUP_CAPTURE" });
  window.close();
});