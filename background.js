const MODEL_POOL = [
  "gemini-3.5-flash-lite",
  "gemini-3.6-flash",
  "gemini-3.8-flash"
];

function setCustomIcon() {
  const sizes = [16, 48];
  const imageData = {};

  for (const size of sizes) {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d");

    const grad = ctx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, "#8b5cf6");
    grad.addColorStop(1, "#ec4899");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, size * 0.25);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = `bold ${Math.round(size * 0.62)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("K", size / 2, size / 2 + size * 0.04);

    imageData[size] = ctx.getImageData(0, 0, size, size);
  }

  chrome.action.setIcon({ imageData });
}

chrome.runtime.onInstalled.addListener(() => {
  setCustomIcon();
  chrome.storage.local.get(["hud_enabled", "selected_model"], (res) => {
    const updates = {};
    if (res.hud_enabled === undefined) updates.hud_enabled = true;
    if (!res.selected_model) updates.selected_model = "auto";
    if (Object.keys(updates).length > 0) {
      chrome.storage.local.set(updates);
    }
  });
});

async function injectHudFiles(tabId) {
  await chrome.scripting.insertCSS({ target: { tabId }, files: ["crop.css"] });
  await chrome.scripting.executeScript({ target: { tabId }, files: ["crop.js"] });
}

async function safeSendMessage(tabId, payload) {
  try {
    await chrome.tabs.sendMessage(tabId, payload);
  } catch (_) {}
}

async function triggerCropOnTab(tabId) {
  try {
    const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: "png" });
    await injectHudFiles(tabId);
    await safeSendMessage(tabId, { action: "START_CROP", screenshot: dataUrl });
  } catch (err) {
    console.warn("Khong chup duoc tab nay:", err);
  }
}

async function toggleCornerHud(tabId, forceState = null) {
  const { hud_enabled = true, last_answer = "" } = await chrome.storage.local.get([
    "hud_enabled",
    "last_answer"
  ]);
  const nextState = forceState !== null ? forceState : !hud_enabled;
  await chrome.storage.local.set({ hud_enabled: nextState });

  try {
    await injectHudFiles(tabId);
    await safeSendMessage(tabId, { action: "TOGGLE_HUD", enabled: nextState });
    if (nextState && last_answer) {
      await safeSendMessage(tabId, { action: "HUD_RESULT", text: last_answer });
    }
  } catch (err) {
    console.warn("Khong doi duoc trang thai HUD:", err);
  }
}

function buildOrderedModels(selectedModel) {
  if (!selectedModel || selectedModel === "auto") {
    return [...MODEL_POOL];
  }
  const rest = MODEL_POOL.filter((m) => m !== selectedModel);
  return [selectedModel, ...rest];
}

async function requestSingleModel(apiKey, model, payload) {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

  let res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey
    },
    body: JSON.stringify(payload)
  });

  let data = await res.json().catch(() => ({}));

  if (!res.ok && res.status === 401) {
    res = await fetch(`${endpoint}?key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    data = await res.json().catch(() => ({}));
  }

  if (!res.ok || data.error) {
    const msg = data.error?.message || res.statusText || "Loi khong xac dinh";
    const err = new Error(`[${res.status}] (${model}): ${msg}`);
    err.status = res.status;
    throw err;
  }

  const text = data.candidates?.[0]?.content?.parts?.[0]?.text || "";
  if (!text.trim()) {
    throw new Error(`[EMPTY] (${model}): Khong nhan duoc noi dung tra loi`);
  }

  return { text, usedModel: model };
}

async function callGeminiAcrossModels(apiKey, selectedModel, cleanBase64, onTryModel) {
  const candidates = buildOrderedModels(selectedModel);
  const payload = {
    contents: [
      {
        parts: [
          {
            text: "Giai cau hoi trong anh bang tieng Viet ro rang, ngan gon. Dong dau ghi ro DAP AN DUNG, dong sau giai thich ngan gon, khong dung ky hieu $."
          },
          {
            inline_data: {
              mime_type: "image/png",
              data: cleanBase64
            }
          }
        ]
      }
    ]
  };

  const errors = [];

  for (const model of candidates) {
    if (onTryModel) onTryModel(model);
    try {
      return await requestSingleModel(apiKey, model, payload);
    } catch (err) {
      errors.push(err.message);
      if (err.status === 401 || err.status === 403) {
        throw err;
      }
    }
  }

  throw new Error(errors.join(" | "));
}

function cleanAnswerText(rawText) {
  return String(rawText || "")
    .replace(/\$/g, "")
    .replace(/\r\n/g, "\n")
    .trim();
}

async function solveWithGemini(base64Image, tabId) {
  const { gemini_api_key, selected_model = "auto" } = await chrome.storage.local.get([
    "gemini_api_key",
    "selected_model"
  ]);

  await chrome.storage.local.set({ hud_enabled: true });

  try {
    await injectHudFiles(tabId);
  } catch (err) {
    console.warn("Khong chen duoc HUD vao tab:", err);
  }

  const cleanKey = (gemini_api_key || "").trim();
  if (!cleanKey) {
    const noKeyMsg = "Chua nhap Gemini API Key! Mo popup extension de dan key roi bam Luu.";
    await chrome.storage.local.set({ last_answer: noKeyMsg, hud_enabled: true });
    await safeSendMessage(tabId, { action: "HUD_RESULT", text: noKeyMsg });
    return;
  }

  await safeSendMessage(tabId, {
    action: "HUD_LOADING",
    text: "Dang doc cau hoi..."
  });

  try {
    const cleanBase64 = base64Image.split(",")[1];
    const { text, usedModel } = await callGeminiAcrossModels(
      cleanKey,
      selected_model,
      cleanBase64,
      (tryingModel) => {
        safeSendMessage(tabId, {
          action: "HUD_LOADING",
          text: `Dang thu ${tryingModel}...`
        });
      }
    );

    const formattedText = cleanAnswerText(text);
    const finalOutput = `[Model: ${usedModel}]\n${formattedText}`;

    await chrome.storage.local.set({ last_answer: finalOutput, hud_enabled: true });
    await safeSendMessage(tabId, { action: "HUD_RESULT", text: finalOutput });
  } catch (err) {
    const errMsg = "Loi: " + err.message;
    await chrome.storage.local.set({ last_answer: errMsg, hud_enabled: true });
    await safeSendMessage(tabId, { action: "HUD_RESULT", text: errMsg });
  }
}

chrome.commands.onCommand.addListener(async (command) => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) return;

  if (command === "capture-quiz") {
    triggerCropOnTab(tab.id);
  } else if (command === "toggle-hud") {
    toggleCornerHud(tab.id);
  }
});

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg.action === "POPUP_CAPTURE") {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab?.id) triggerCropOnTab(tab.id);
    });
  } else if (msg.action === "POPUP_TOGGLE_HUD") {
    chrome.tabs.query({ active: true, currentWindow: true }, ([tab]) => {
      if (tab?.id) toggleCornerHud(tab.id, msg.enabled);
    });
  } else if (msg.action === "CROPPED_IMAGE" && sender.tab?.id) {
    solveWithGemini(msg.image, sender.tab.id);
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.status !== "complete" || !tab.url?.startsWith("http")) return;

  const { hud_enabled, last_answer } = await chrome.storage.local.get([
    "hud_enabled",
    "last_answer"
  ]);

  if (hud_enabled && last_answer) {
    try {
      await injectHudFiles(tabId);
      await safeSendMessage(tabId, { action: "HUD_RESULT", text: last_answer });
    } catch (_) {}
  }
});