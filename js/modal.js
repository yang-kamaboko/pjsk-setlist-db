import {
    escapeHtml,
    getColor,
    getTagClassByType,
    hexToRgba,
    resolveSongUnit,
    SAFE_PLACEHOLDER,
    unitLogos,
    WHITE_LOGO_UNITS,
} from "./config.js";
import { getEventById, getPremiereStatus, getSongRecord, store } from "./data.js";
import { saveSetlistImage } from "./exportImage.js";

let currentEventData = null;
let currentSublists = [];
let currentTabIndex = 0;
let diffHighlightMode = false;
let commonSongIds = null; // Set of songIds present in ALL non-empty sublists of currentEventData
let eventHasSessionDiff = false;

let callbacks = {
    onOpenSong: null,
    onJumpToEvent: null,
    onTabChange: null,
    onClose: null,
};

function computeSessionDiffMeta(sublists) {
    const nonEmpty = (sublists || []).filter((s) =>
        (s.data || []).some((item) => item.type !== "break" && item.type !== "mc" && item.songId)
    );
    if (nonEmpty.length < 2) {
        return { common: null, hasDiff: false };
    }

    const sets = nonEmpty.map(
        (s) =>
            new Set(
                (s.data || [])
                    .filter((item) => item.type !== "break" && item.type !== "mc" && item.songId)
                    .map((item) => item.songId)
            )
    );

    const common = new Set([...sets[0]].filter((sid) => sets.every((st) => st.has(sid))));
    const union = new Set();
    sets.forEach((st) => st.forEach((sid) => union.add(sid)));

    return {
        common,
        hasDiff: union.size > common.size,
    };
}

function syncDiffButtonUi() {
    const btn = document.getElementById("diffToggleBtn");
    const summaryBar = document.getElementById("diffSummaryBar");
    if (!btn) return;

    if (!eventHasSessionDiff) {
        btn.classList.add("hidden");
        btn.classList.remove("active");
        btn.setAttribute("aria-pressed", "false");
        if (summaryBar) summaryBar.classList.add("hidden");
        return;
    }

    btn.classList.remove("hidden");
    btn.classList.toggle("active", diffHighlightMode);
    btn.setAttribute("aria-pressed", String(diffHighlightMode));
}

export function initEventModal(opts = {}) {
    callbacks = { ...callbacks, ...opts };

    const overlay = document.getElementById("detailModal");
    if (!overlay) return;

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay || e.target.closest("[data-close-modal='detail']")) {
            closeEventModal();
        }
    });

    const saveBtn = document.getElementById("saveSetlistBtn");
    if (saveBtn) {
        saveBtn.addEventListener("click", () => {
            const activeSub = currentSublists?.[currentTabIndex];
            saveSetlistImage(currentEventData?.title || "setlist", activeSub?.name || "");
        });
    }

    const diffBtn = document.getElementById("diffToggleBtn");
    if (diffBtn) {
        diffBtn.addEventListener("click", () => {
            if (!eventHasSessionDiff) return;
            diffHighlightMode = !diffHighlightMode;
            syncDiffButtonUi();
            const listData =
                currentSublists.length > 0
                    ? currentSublists[currentTabIndex]?.data
                    : currentEventData?.setlist;
            renderSongs(listData);
        });
    }

    const copyBtn = document.getElementById("copyEventLinkBtn");
    if (copyBtn) {
        copyBtn.addEventListener("click", async () => {
            try {
                await navigator.clipboard.writeText(window.location.href);
                const original = copyBtn.innerHTML;
                copyBtn.innerHTML = '<i class="fas fa-check"></i> コピー済';
                copyBtn.classList.add("copied");
                setTimeout(() => {
                    copyBtn.innerHTML = original;
                    copyBtn.classList.remove("copied");
                }, 1600);
            } catch {
                prompt("リンクをコピーしてください:", window.location.href);
            }
        });
    }

    const songsContainer = document.getElementById("modalSongs");
    if (songsContainer) {
        songsContainer.addEventListener("click", (e) => {
            const tagEl = e.target.closest(".song-tag[data-event-id]");
            if (tagEl) {
                e.stopPropagation();
                const targetId = tagEl.dataset.eventId;
                if (targetId && String(targetId) !== String(currentEventData?.id)) {
                    callbacks.onJumpToEvent?.(targetId, 0);
                }
                return;
            }
            const row = e.target.closest(".song-row[data-song-id]");
            if (row) {
                callbacks.onOpenSong?.(row.dataset.songId);
            }
        });
    }
}

export function isEventModalOpen() {
    const overlay = document.getElementById("detailModal");
    return Boolean(overlay && overlay.classList.contains("is-open"));
}

export function getCurrentEventState() {
    return { event: currentEventData, tabIndex: currentTabIndex };
}

export function openEventModal(id, tabIndex = 0) {
    const event = getEventById(id);
    if (!event) return false;

    const isSameEvent = currentEventData && String(currentEventData.id) === String(event.id);
    currentEventData = event;
    currentSublists = [];
    currentTabIndex = 0;

    if (!isSameEvent) {
        diffHighlightMode = false;
    }

    const watermark = document.getElementById("modalWatermark");
    if (watermark) {
        if (event.image) {
            watermark.src = event.image;
            watermark.style.display = "block";
        } else {
            watermark.style.display = "none";
        }
    }

    document.getElementById("modalTitle").textContent = event.title;
    updateDateLocation(event.date, event.location);
    renderPerformers(event.performers);

    const toggleContainer = document.getElementById("sessionToggles");
    toggleContainer.innerHTML = "";

    if (event.sublists && event.sublists.length > 0) {
        currentSublists = event.sublists;
        const diffMeta = computeSessionDiffMeta(currentSublists);
        commonSongIds = diffMeta.common;
        eventHasSessionDiff = diffMeta.hasDiff;
        if (!eventHasSessionDiff) diffHighlightMode = false;

        toggleContainer.classList.remove("hidden");
        syncDiffButtonUi();

        const safeIdx = Math.max(0, Math.min(Number(tabIndex) || 0, currentSublists.length - 1));
        currentSublists.forEach((sub, index) => {
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = `session-btn${index === safeIdx ? " active" : ""}`;
            btn.textContent = sub.name;
            btn.addEventListener("click", () => switchEventTab(index, true));
            toggleContainer.appendChild(btn);
        });

        switchEventTab(safeIdx, false);
    } else {
        commonSongIds = null;
        eventHasSessionDiff = false;
        diffHighlightMode = false;
        syncDiffButtonUi();
        toggleContainer.classList.add("hidden");
        renderSongs(event.setlist);
    }

    const overlay = document.getElementById("detailModal");
    overlay.classList.add("is-open");
    const content = overlay.querySelector(".modal-content");
    if (content) content.scrollTop = 0;
    return true;
}

export function switchEventTab(index, notifyRouter = false) {
    if (!currentSublists || !currentSublists[index]) return;
    currentTabIndex = index;
    const targetSub = currentSublists[index];

    const btns = document.querySelectorAll("#sessionToggles .session-btn");
    btns.forEach((b, i) => b.classList.toggle("active", i === index));

    renderSongs(targetSub.data);

    const displayDate = targetSub.date || currentEventData.date;
    const displayLocation = targetSub.location || currentEventData.location;
    updateDateLocation(displayDate, displayLocation);

    const displayPerformers = targetSub.performers || currentEventData.performers;
    renderPerformers(displayPerformers);

    if (notifyRouter) {
        callbacks.onTabChange?.(currentEventData.id, index);
    }
}

export function stepEventTab(delta) {
    if (!currentSublists || currentSublists.length <= 1) return;
    const next = (currentTabIndex + delta + currentSublists.length) % currentSublists.length;
    switchEventTab(next, true);
}

export function closeEventModal({ silent = false } = {}) {
    const overlay = document.getElementById("detailModal");
    if (!overlay || !overlay.classList.contains("is-open")) return;
    overlay.classList.remove("is-open");
    if (!silent) {
        callbacks.onClose?.();
    }
}

function updateDateLocation(dateText, locationText) {
    document.getElementById("modalDate").innerHTML =
        `<i class="far fa-calendar-alt"></i> ${escapeHtml(dateText)} &nbsp;|&nbsp; <i class="fas fa-map-marker-alt"></i> ${escapeHtml(locationText)}`;
}

function renderPerformers(rawPerformers) {
    const list = Array.isArray(rawPerformers)
        ? rawPerformers
        : String(rawPerformers || "").split(/,|、|，/);

    const badgesHtml = list
        .map((n) => n.trim())
        .filter(Boolean)
        .map((name) => {
            const color = getColor(name);
            return `<span class="performer-badge" style="background-color:${color}">${escapeHtml(name)}</span>`;
        })
        .join("");

    document.getElementById("modalPerformers").innerHTML = `
        <div class="performers-wrapper">
            <div class="performers-label"><i class="fas fa-users"></i> 出演:</div>
            ${badgesHtml}
        </div>
    `;
}

function renderSongs(rawSetlist) {
    const songsContainer = document.getElementById("modalSongs");
    const summaryBar = document.getElementById("diffSummaryBar");
    songsContainer.innerHTML = "";

    const listData = rawSetlist || [];
    if (listData.length === 0) {
        if (summaryBar) summaryBar.classList.add("hidden");
        songsContainer.innerHTML = "<div class='empty-state'>No Data / データなし</div>";
        return;
    }

    let songCounter = 0;
    let diffCount = 0;
    let commonCount = 0;

    const processed = listData.map((item) => {
        if (item.type === "break" || item.type === "mc") return item;
        songCounter++;
        const isDiff = Boolean(
            diffHighlightMode && commonSongIds && item.songId && !commonSongIds.has(item.songId)
        );
        const isCommon = Boolean(
            diffHighlightMode && commonSongIds && item.songId && commonSongIds.has(item.songId)
        );
        if (isDiff) diffCount++;
        if (isCommon) commonCount++;
        return { ...item, _displayIndex: songCounter, _isDiff: isDiff, _isCommon: isCommon };
    });

    if (summaryBar) {
        if (diffHighlightMode && eventHasSessionDiff) {
            const activeName = currentSublists[currentTabIndex]?.name || "この公演";
            summaryBar.innerHTML = `
                <i class="fas fa-code-branch"></i>
                <span><strong>${escapeHtml(activeName)}</strong> の差分表示中：</span>
                <span class="diff-summary-chip is-diff">回替わり ${diffCount}曲</span>
                <span class="diff-summary-chip is-common">全公演共通 ${commonCount}曲</span>
            `;
            summaryBar.classList.remove("hidden");
        } else {
            summaryBar.classList.add("hidden");
        }
    }

    const splitIndex = Math.ceil(processed.length / 2);
    const leftSongs = processed.slice(0, splitIndex);
    const rightSongs = processed.slice(splitIndex);

    const renderColumn = (list) =>
        list
            .map((item) => {
                if (item.type === "break") {
                    return `
                        <div class="setlist-separator">
                            <i class="fas fa-bullhorn"></i>
                            <span>${escapeHtml(item.text)}</span>
                        </div>`;
                }

                if (item.type === "mc") {
                    const colorHex = getColor(item.unit || "System");
                    const bgStyle = `background-color:${hexToRgba(colorHex, 0.25)};border-color:${hexToRgba(colorHex, 0.4)};`;
                    return `
                        <div class="setlist-mc" style="${bgStyle}">
                            <i class="fas fa-microphone-alt"></i>
                            <span>${escapeHtml(item.text)}</span>
                        </div>`;
                }

                const globalIndex = item._displayIndex;
                const songId = item.songId;
                const songInfo = store.songLibrary[songId] || {
                    title: songId,
                    cover: "",
                    singers: ["Unknown"],
                };
                const songRec = getSongRecord(songId);

                const displaySingers = item.singers || songInfo.singers || [];
                const displayCover = item.cover || songInfo.cover || SAFE_PLACEHOLDER;
                const displayTitle = item.title || songInfo.title;

                // Auto-premiere badge (rendered inline next to song title to never overlap cover badges)
                let premiereHtml = "";
                const premiere = getPremiereStatus(songId, currentEventData);
                if (premiere) {
                    const pClass =
                        premiere.kind === "overall"
                            ? "badge-premiere-overall"
                            : `badge-premiere-type-${premiere.eventType}`;
                    premiereHtml = `<span class="premiere-inline-pill ${pClass}">${escapeHtml(premiere.label)}</span>`;
                }

                const liveHtml = item.liveVocals
                    ? `<div class="badge-horizontal badge-live-red">生歌唱</div>`
                    : "";
                const shortHtml = item.shortVer
                    ? `<div class="badge-bottom-right badge-short-grey">Short Ver.</div>`
                    : "";
                const medleyHtml = item.medley
                    ? `<div class="badge-bottom-right badge-medley-glass">メドレー</div>`
                    : "";

                const singersHtml = displaySingers
                    .map((name) => {
                        const color = getColor(name);
                        return `<span class="singer-badge" style="background-color:${color}">${escapeHtml(name)}</span>`;
                    })
                    .join("");

                const dynamicTags = songRec ? songRec.tags : [];
                const songCount = songRec ? songRec.totalCount : 0;

                const tagSpans = dynamicTags.map((t) => {
                    const tagClass = getTagClassByType(t.eventType, t.text);
                    const isCurrent = String(t.eventId) === String(currentEventData?.id);
                    return `<span class="song-tag ${tagClass}${isCurrent ? " is-current-event" : ""}" data-event-id="${escapeHtml(t.eventId)}" title="${isCurrent ? "現在の公演" : "この公演を開く"}">${escapeHtml(t.text)}</span>`;
                });
                if (item.note) {
                    tagSpans.push(`<span class="song-tag tag-version">${escapeHtml(item.note)}</span>`);
                }
                const tagsHtml = tagSpans.length
                    ? `<div class="song-tags-container">${tagSpans.join("")}</div>`
                    : "";

                const targetUnit = resolveSongUnit(item, songInfo, displaySingers);
                let watermarkHtml = "";
                let rowStyle = "";
                let rowClasses = ["song-row"];

                if (targetUnit && unitLogos[targetUnit]) {
                    const extraClass = WHITE_LOGO_UNITS.includes(targetUnit) ? "invert-white" : "";
                    watermarkHtml = `<img src="${unitLogos[targetUnit]}" class="unit-watermark ${extraClass}" alt="">`;
                    rowStyle = `background-color:${hexToRgba(getColor(targetUnit), 0.15)};`;
                } else {
                    rowClasses.push("rainbow-bg");
                }

                if (item._isDiff) rowClasses.push("is-session-diff");
                if (item._isCommon) rowClasses.push("is-session-common");

                const diffBadgeHtml = item._isDiff
                    ? `<span class="diff-inline-pill">回替わり</span>`
                    : "";

                const commentHtml = item.comment
                    ? `<div class="song-comment-row">${escapeHtml(item.comment)}</div>`
                    : "";

                return `
                    <div class="${rowClasses.join(" ")}" style="${rowStyle}" data-song-id="${escapeHtml(songId)}" title="クリックで楽曲の歌唱履歴を表示">
                        ${watermarkHtml}
                        <div class="song-body">
                            <div class="song-left-col">
                                <img src="${escapeHtml(displayCover)}" class="song-cover-img" alt="cover" loading="lazy">
                                ${liveHtml}
                                ${shortHtml}
                                ${medleyHtml}
                            </div>
                            <div class="song-info">
                                <div class="song-title">
                                    <span class="song-number-inline">#${globalIndex}</span>${escapeHtml(displayTitle)}${premiereHtml}${diffBadgeHtml}
                                </div>
                                <div class="singer-tags">${singersHtml}</div>
                            </div>
                        </div>
                        <div class="song-footer">
                            <div class="song-footer-left">
                                <span class="song-count-label">歌唱回数: ${songCount}</span>
                            </div>
                            <div class="song-footer-right">${tagsHtml}</div>
                        </div>
                        ${commentHtml}
                    </div>`;
            })
            .join("");

    songsContainer.innerHTML = `
        <div class="setlist-column">${renderColumn(leftSongs)}</div>
        <div class="setlist-column">${renderColumn(rightSongs)}</div>
    `;
}
