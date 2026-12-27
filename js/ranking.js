import { escapeHtml, EVENT_TYPES, UNIT_FILTER_OPTIONS } from "./config.js";
import { store } from "./data.js";

let rankFilters = ["1", "2", "3", "4", "5"];
let unitFilter = "all";
let keywordFilter = "";
let rankingLimit = 30;
let openSongCallback = null;

export function initRanking({ onOpenSong }) {
    openSongCallback = onOpenSong;

    // Event type filter chips
    const typeFilterContainer = document.getElementById("rankTypeFilters");
    if (typeFilterContainer) {
        typeFilterContainer.addEventListener("click", (e) => {
            const btn = e.target.closest(".filter-chip[data-type]");
            if (!btn) return;
            const type = btn.dataset.type;
            if (rankFilters.includes(type)) {
                rankFilters = rankFilters.filter((t) => t !== type);
                btn.classList.remove("active");
            } else {
                rankFilters.push(type);
                btn.classList.add("active");
            }
            rankingLimit = 30;
            renderRanking();
        });
    }

    // Build & bind unit filter chips
    const unitContainer = document.getElementById("rankUnitFilters");
    if (unitContainer) {
        unitContainer.innerHTML = UNIT_FILTER_OPTIONS.map(
            (u) => `
                <button type="button" class="unit-chip${u.id === "all" ? " active" : ""}" data-unit="${escapeHtml(u.id)}" style="--unit-accent:${u.color}">
                    ${escapeHtml(u.label)}
                </button>`
        ).join("");

        unitContainer.addEventListener("click", (e) => {
            const btn = e.target.closest(".unit-chip[data-unit]");
            if (!btn) return;
            unitFilter = btn.dataset.unit;
            unitContainer.querySelectorAll(".unit-chip").forEach((b) => {
                b.classList.toggle("active", b.dataset.unit === unitFilter);
            });
            rankingLimit = 30;
            renderRanking();
        });
    }

    // Keyword filter inside ranking
    const keywordInput = document.getElementById("rankKeywordInput");
    if (keywordInput) {
        keywordInput.addEventListener("input", (e) => {
            keywordFilter = e.target.value.trim().toLowerCase();
            rankingLimit = 30;
            renderRanking();
        });
    }

    // Delegate clicks inside ranking list
    const listEl = document.getElementById("rankingList");
    if (listEl) {
        listEl.addEventListener("click", (e) => {
            const loadMoreBtn = e.target.closest(".ranking-load-more-btn");
            if (loadMoreBtn) {
                rankingLimit += 30;
                renderRanking();
                return;
            }

            // On touch devices, tapping a rank-tag opens the tag history popup
            const tagEl = e.target.closest(".rank-tag[data-tooltip]");
            if (tagEl && window.matchMedia("(hover: none)").matches) {
                const tip = tagEl.getAttribute("data-tooltip");
                if (tip) {
                    e.stopPropagation();
                    openTagPopup(tagEl.textContent.trim(), tip);
                    return;
                }
            }

            const row = e.target.closest(".ranking-row[data-song-id]");
            if (row) {
                openSongCallback?.(row.dataset.songId);
            }
        });
    }

    // Tag popup close handler
    const tagPopup = document.getElementById("tagInfoPopup");
    if (tagPopup) {
        tagPopup.addEventListener("click", (e) => {
            if (e.target === tagPopup || e.target.closest("[data-close-modal='tagPopup']")) {
                closeTagPopup();
            }
        });
    }
}

export function resetRankingLimit() {
    rankingLimit = 30;
}

export function renderRanking() {
    const container = document.getElementById("rankingList");
    const summaryEl = document.getElementById("rankingSummary");
    if (!container) return;

    if (rankFilters.length === 0) {
        if (summaryEl) summaryEl.textContent = "0 曲";
        container.innerHTML =
            "<div class='empty-state'>条件を選択してください<br><small>少なくとも1つのイベントを選択してください</small></div>";
        return;
    }

    const rankingArray = [];
    store.songHistoryMap.forEach((rec) => {
        if (unitFilter !== "all" && rec.filterUnit !== unitFilter) return;

        if (keywordFilter) {
            const titleMatch = rec.title.toLowerCase().includes(keywordFilter);
            const singerMatch = Array.from(rec.allSingers).some((s) =>
                s.toLowerCase().includes(keywordFilter)
            );
            if (!titleMatch && !singerMatch) return;
        }

        const filteredCount = rec.events.filter((ev) => rankFilters.includes(ev.eventType)).length;
        if (filteredCount > 0) {
            rankingArray.push({ rec, count: filteredCount });
        }
    });

    rankingArray.sort((a, b) => b.count - a.count || a.rec.title.localeCompare(b.rec.title, "ja"));

    if (summaryEl) {
        summaryEl.textContent = `全 ${rankingArray.length} 曲`;
    }

    if (rankingArray.length === 0) {
        container.innerHTML = "<div class='empty-state'>該当する楽曲がありません</div>";
        return;
    }

    const displayList = rankingArray.slice(0, rankingLimit);
    const fixedTags = Object.values(EVENT_TYPES);

    let currentRank = 1;
    let html = displayList
        .map(({ rec, count }, index) => {
            if (index > 0 && count < displayList[index - 1].count) {
                currentRank = index + 1;
            }
            const rank = currentRank;
            const rankClass = rank <= 3 ? `rank-${rank}` : "";

            const tagsHtml = fixedTags
                .map((tagDef) => {
                    const isColored = rec.historyTypes.has(tagDef.id) && rankFilters.includes(tagDef.id);
                    const cls = isColored ? tagDef.tagClass : "tag-inactive";
                    const tooltipText = rec.detailedHistory[tagDef.id]?.length
                        ? rec.detailedHistory[tagDef.id].join("\n")
                        : "";
                    return `<span class="rank-tag ${cls}" data-tooltip="${escapeHtml(tooltipText)}">${tagDef.shortName}</span>`;
                })
                .join("");

            return `
                <div class="ranking-row" data-song-id="${escapeHtml(rec.id)}" title="クリックで楽曲の歌唱履歴を表示">
                    <div class="rank-num ${rankClass}">#${rank}</div>
                    <img src="${escapeHtml(rec.cover)}" class="rank-cover" alt="" loading="lazy">
                    <div class="rank-song-info">
                        <div class="rank-song-title">${escapeHtml(rec.title)}</div>
                    </div>
                    <div class="rank-count-box mobile-hidden">
                        <span class="rank-count-num">${count}回</span>
                    </div>
                    <div class="rank-tags mobile-hidden">${tagsHtml}</div>
                    <div class="rank-meta-mobile">
                        <div><span class="rank-count-mobile">${count}回</span></div>
                        <div class="rank-tags-mobile">${tagsHtml}</div>
                    </div>
                </div>`;
        })
        .join("");

    if (rankingArray.length > rankingLimit) {
        const remaining = rankingArray.length - rankingLimit;
        html += `
            <button type="button" class="ranking-load-more-btn">
                <i class="fas fa-chevron-down"></i> もっと見る (あと${remaining}曲)
            </button>`;
    }

    container.innerHTML = html;
}

export function openTagPopup(title, body) {
    const popup = document.getElementById("tagInfoPopup");
    if (!popup) return;
    document.getElementById("tagPopupTitle").textContent = `${title} 演唱履歴`;
    document.getElementById("tagPopupBody").textContent = body || "データなし";
    popup.classList.add("is-open");
}

export function closeTagPopup() {
    document.getElementById("tagInfoPopup")?.classList.remove("is-open");
}
