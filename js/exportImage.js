function sanitizeFilename(name) {
    return String(name || "setlist")
        .replace(/[\\/:*?"<>|]/g, "_")
        .replace(/\s+/g, " ")
        .trim();
}

export async function saveSetlistImage(eventTitle = "setlist", sessionName = "") {
    const source = document.querySelector("#detailModal .modal-content");
    if (!source || typeof window.html2canvas !== "function") return;

    const isIOS =
        /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const isMobile = isIOS || /Android/i.test(navigator.userAgent);
    const isDark = document.documentElement.dataset.theme === "dark";
    const bgHex = isDark ? "#1c222d" : "#ffffff";

    const stage = document.createElement("div");
    stage.style.cssText = [
        "position:fixed",
        "top:0",
        "left:-100000px",
        "width:" + source.offsetWidth + "px",
        "background:" + bgHex,
        "z-index:-1",
        "pointer-events:none",
    ].join(";");

    const clone = source.cloneNode(true);
    clone.style.position = "static";
    clone.style.maxHeight = "none";
    clone.style.height = "auto";
    clone.style.overflow = "visible";
    clone.style.borderRadius = "0";
    clone.style.width = source.offsetWidth + "px";
    clone.style.margin = "0";
    clone.style.transform = "none";
    clone.style.animation = "none";
    clone.style.backgroundColor = bgHex;

    // Strip interactive controls from the exported image
    const removeSelectors = [
        ".save-btn",
        ".copy-link-btn",
        ".diff-toggle-btn",
        ".close-btn",
        ".modal-bottom-actions",
        ".modal-header-actions",
    ];
    removeSelectors.forEach((sel) => {
        clone.querySelectorAll(sel).forEach((el) => el.remove());
    });

    // Embed active session name clearly into the exported header so A/B or DAY1/DAY2 is unmistakable
    if (sessionName) {
        const titleEl = clone.querySelector("#modalTitle");
        if (titleEl) {
            const badge = document.createElement("span");
            badge.className = "export-session-pill";
            badge.textContent = sessionName;
            titleEl.appendChild(document.createTextNode(" "));
            titleEl.appendChild(badge);
        }
        // Replace multi-button session switcher in export with clean compact label (no clutter)
        const switchGroup = clone.querySelector("#sessionToggles");
        if (switchGroup) {
            switchGroup.remove();
        }
    }

    stage.appendChild(clone);
    document.body.appendChild(stage);

    const loadingTip = document.createElement("div");
    loadingTip.className = "export-loading-toast";
    loadingTip.textContent = "画像を生成中...";
    document.body.appendChild(loadingTip);

    const cleanup = () => {
        stage.remove();
        loadingTip.remove();
    };

    const safetyTimer = setTimeout(() => {
        cleanup();
        alert("画像生成がタイムアウトしました。もう一度お試しください。");
    }, 20000);

    try {
        await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

        const imgs = Array.from(clone.querySelectorAll("img"));
        await Promise.all(
            imgs.map((img) => {
                if (img.complete && img.naturalWidth > 0) return Promise.resolve();
                return new Promise((resolve) => {
                    const done = () => resolve();
                    img.addEventListener("load", done, { once: true });
                    img.addEventListener("error", done, { once: true });
                    setTimeout(done, 4000);
                });
            })
        );

        const dpr = window.devicePixelRatio || 1;
        const scale = isMobile
            ? isIOS ? 1 : Math.min(1.5, dpr)
            : Math.max(2, Math.min(3, dpr * 2));

        const canvas = await window.html2canvas(clone, {
            scale,
            useCORS: true,
            allowTaint: false,
            backgroundColor: bgHex,
            logging: false,
            imageTimeout: 8000,
            foreignObjectRendering: false,
            width: clone.scrollWidth,
            height: clone.scrollHeight,
        });

        const mime = isMobile ? "image/jpeg" : "image/png";
        const quality = isMobile ? 0.9 : 1.0;
        const ext = isMobile ? ".jpg" : ".png";
        const dataUrl = canvas.toDataURL(mime, quality);

        clearTimeout(safetyTimer);
        cleanup();

        if (!dataUrl || dataUrl === "data:,") {
            alert("画像が大きすぎて生成に失敗しました。もう一度お試しください。");
            return;
        }

        const rawName = sessionName ? `${eventTitle}_${sessionName}` : eventTitle;
        showImagePreview(dataUrl, `${sanitizeFilename(rawName)}${ext}`);
    } catch (err) {
        console.error("Screenshot failed:", err);
        clearTimeout(safetyTimer);
        cleanup();
        alert("保存に失敗しました：" + (err?.message || err));
    }
}

function showImagePreview(dataUrl, filename) {
    document.getElementById("imgPreviewOverlay")?.remove();

    const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent);
    const tip = isMobile
        ? "📱 画像を長押しして「写真に保存」を選択してください"
        : "💻 下のボタンからダウンロード、または画像を右クリックして保存できます";

    const wrap = document.createElement("div");
    wrap.id = "imgPreviewOverlay";
    wrap.className = "img-preview-overlay";

    wrap.innerHTML = `
        <div class="img-preview-tip">${tip}</div>
        <div class="img-preview-actions">
            <a id="imgPreviewDl" href="${dataUrl}" download="${filename}" class="img-preview-dl">
                ⬇ ダウンロード
            </a>
            <button id="imgPreviewClose" type="button" class="img-preview-close">
                ✕ 閉じる
            </button>
        </div>
        <img id="imgPreviewImg" src="${dataUrl}" alt="setlist" class="img-preview-img">
    `;

    document.body.appendChild(wrap);

    const close = () => wrap.remove();
    wrap.querySelector("#imgPreviewClose").onclick = close;
    wrap.addEventListener("click", (e) => {
        if (e.target === wrap) close();
    });
}
