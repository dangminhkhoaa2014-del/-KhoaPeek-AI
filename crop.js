(() => {
  const HOST_ID = "kp-hud-host-root";

  function getOrCreateHud() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement("div");
      host.id = HOST_ID;
      host.style.cssText =
        "position:fixed !important;left:auto !important;top:auto !important;right:16px !important;bottom:16px !important;z-index:2147483647 !important;all:initial;";

      const shadow = host.attachShadow({ mode: "open" });
      shadow.innerHTML = `
        <style>
          .hud {
            width: 320px;
            max-height: 250px;
            background: rgba(15, 17, 26, 0.97);
            color: #f4f4f5;
            border: 1px solid rgba(139, 92, 246, 0.8);
            border-radius: 12px;
            box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
            font-family: system-ui, -apple-system, sans-serif;
            display: none;
            flex-direction: column;
            overflow: hidden;
          }
          .head {
            display: flex;
            justify-content: space-between;
            align-items: center;
            padding: 8px 11px;
            background: rgba(124, 58, 237, 0.28);
            border-bottom: 1px solid rgba(255, 255, 255, 0.1);
            font-size: 12px;
            font-weight: 700;
          }
          .btns { display: flex; gap: 6px; }
          button {
            background: rgba(255, 255, 255, 0.14);
            color: #fff;
            border: none;
            border-radius: 6px;
            padding: 3px 8px;
            font-size: 11px;
            cursor: pointer;
          }
          button:hover { background: rgba(139, 92, 246, 0.65); }
          .body {
            padding: 10px 11px;
            font-size: 12.5px;
            line-height: 1.45;
            white-space: pre-wrap;
            overflow-y: auto;
            max-height: 195px;
            cursor: pointer;
          }
        </style>
        <div class="hud" id="hud">
          <div class="head">
            <span>KhoaPeek AI • Dap An</span>
            <div class="btns">
              <button id="copyBtn">Copy</button>
              <button id="hideBtn">An</button>
            </div>
          </div>
          <div class="body" id="body">San sang (Alt + Q)</div>
        </div>
      `;

      (document.documentElement || document.body).appendChild(host);

      const hud = shadow.getElementById("hud");
      const body = shadow.getElementById("body");
      const copyBtn = shadow.getElementById("copyBtn");
      const hideBtn = shadow.getElementById("hideBtn");

      const copyText = () => {
        navigator.clipboard.writeText(body.textContent || "");
        copyBtn.textContent = "OK!";
        setTimeout(() => (copyBtn.textContent = "Copy"), 1200);
      };

      copyBtn.addEventListener("click", copyText);
      body.addEventListener("click", copyText);

      hideBtn.addEventListener("click", () => {
        delete body.dataset.loading;
        hud.style.display = "none";
        chrome.storage.local.set({ hud_enabled: false });
      });

      chrome.storage.local.get(["hud_enabled", "last_answer"], (res) => {
        if (res.last_answer) body.textContent = res.last_answer;
        if (res.hud_enabled && res.last_answer) hud.style.display = "flex";
      });
    }

    const shadow = host.shadowRoot;
    return {
      host,
      hud: shadow.getElementById("hud"),
      body: shadow.getElementById("body")
    };
  }

  function startCrop(screenshotUrl) {
    document.getElementById("kp-crop-overlay")?.remove();

    const overlay = document.createElement("div");
    overlay.id = "kp-crop-overlay";

    const box = document.createElement("div");
    box.id = "kp-crop-box";

    const sizeTag = document.createElement("div");
    sizeTag.id = "kp-crop-size";

    const tip = document.createElement("div");
    tip.id = "kp-crop-tip";
    tip.textContent = "Keo chuot can chinh vung cau hoi roi tha • ESC de huy";

    overlay.append(box, sizeTag, tip);
    (document.documentElement || document.body).appendChild(overlay);

    let sx = 0, sy = 0, dragging = false;

    const cleanup = () => {
      overlay.remove();
      window.removeEventListener("keydown", onEsc);
    };

    const onEsc = (e) => {
      if (e.key === "Escape") cleanup();
    };
    window.addEventListener("keydown", onEsc);

    overlay.addEventListener("mousedown", (e) => {
      dragging = true;
      sx = e.clientX;
      sy = e.clientY;
      box.style.display = "block";
      sizeTag.style.display = "block";
      box.style.left = sx + "px";
      box.style.top = sy + "px";
      box.style.width = "0px";
      box.style.height = "0px";
    });

    overlay.addEventListener("mousemove", (e) => {
      if (!dragging) return;
      const x = Math.min(e.clientX, sx);
      const y = Math.min(e.clientY, sy);
      const w = Math.abs(e.clientX - sx);
      const h = Math.abs(e.clientY - sy);

      box.style.left = x + "px";
      box.style.top = y + "px";
      box.style.width = w + "px";
      box.style.height = h + "px";

      sizeTag.textContent = `${Math.round(w)} x ${Math.round(h)}`;
      sizeTag.style.left = x + "px";
      sizeTag.style.top = Math.max(4, y - 22) + "px";
    });

    overlay.addEventListener("mouseup", (e) => {
      if (!dragging) return;
      dragging = false;

      const x = Math.min(e.clientX, sx);
      const y = Math.min(e.clientY, sy);
      const w = Math.abs(e.clientX - sx);
      const h = Math.abs(e.clientY - sy);
      cleanup();

      if (w < 12 || h < 12) return;

      const img = new Image();
      img.onload = () => {
        const dpr = window.devicePixelRatio || 1;
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        const ctx = canvas.getContext("2d");
        ctx.drawImage(
          img,
          Math.round(x * dpr),
          Math.round(y * dpr),
          Math.round(w * dpr),
          Math.round(h * dpr),
          0,
          0,
          canvas.width,
          canvas.height
        );
        chrome.runtime.sendMessage({
          action: "CROPPED_IMAGE",
          image: canvas.toDataURL("image/png")
        });
      };
      img.src = screenshotUrl;
    });
  }

  if (window.__kpMsgListener) {
    chrome.runtime.onMessage.removeListener(window.__kpMsgListener);
  }

  window.__kpMsgListener = (msg) => {
    const { hud, body } = getOrCreateHud();

    if (msg.action === "START_CROP") {
      startCrop(msg.screenshot);
    } else if (msg.action === "TOGGLE_HUD") {
      hud.style.display = msg.enabled ? "flex" : "none";
    } else if (msg.action === "HUD_LOADING") {
      body.dataset.loading = "1";
      hud.style.display = "flex";
      body.textContent = msg.text;
    } else if (msg.action === "HUD_RESULT") {
      delete body.dataset.loading;
      hud.style.display = "flex";
      body.textContent = msg.text;
    }
  };

  chrome.runtime.onMessage.addListener(window.__kpMsgListener);

  if (!window.__kpStorageListener) {
    window.__kpStorageListener = (changes, area) => {
      if (area !== "local") return;
      const { hud, body } = getOrCreateHud();

      if (changes.hud_enabled) {
        hud.style.display = changes.hud_enabled.newValue ? "flex" : "none";
      }
      if (changes.last_answer && !body.dataset.loading) {
        const val = changes.last_answer.newValue || "";
        if (val) {
          body.textContent = val;
          hud.style.display = "flex";
        }
      }
    };
    chrome.storage.onChanged.addListener(window.__kpStorageListener);
  }

  if (!window.__kpDomGuard && document.documentElement) {
    window.__kpDomGuard = new MutationObserver(() => {
      if (!document.getElementById(HOST_ID)) {
        chrome.storage.local.get(["hud_enabled", "last_answer"], (res) => {
          if (!res.hud_enabled || !res.last_answer) return;
          const { hud, body } = getOrCreateHud();
          body.textContent = res.last_answer;
          hud.style.display = "flex";
        });
      }
    });
    window.__kpDomGuard.observe(document.documentElement, {
      childList: true
    });
  }

  getOrCreateHud();
})();