import { escapeHtml, EVENT_TYPES, SAFE_PLACEHOLDER } from "./config.js";
import { getSongRecord, store } from "./data.js";

export function initSearch({ onOpenEvent, onOpenSong }) {
    const input = document.getElementById("globalSearchInput");
    const clearBtn = document.getElementById("globalSearchClear");
    const dropdown = document.getElementById("globalSearchResults");
    if (!input || !dropdown) return;

    const closeDropdown = () => {
        dropdown.classList.remove("is-open");
    };

    const runSearch = () => {
        const raw = input.value.trim();
        if (clearBtn) clearBtn.classList.toggle("hidden", !raw);

        if (!raw) {
            closeDropdown();
            return;
        }

        const q = raw.toLowerCase();

        // 1. Matching events (title, date, location, shortTag, performers)
        const matchedEvents = store.eventsData
            .filter((ev) => {
                const performers = Array.isArray(ev.performers)
                    ? ev.performers.join(" ")
                    : String(ev.performers || "");
                const haystack = `${ev.title} ${ev.shortTag || ""} ${ev.date} ${ev.location} ${performers}`.toLowerCase();
                return haystack.includes(q);
            })
            .sort((a, b) => b._sortTime - a._sortTime)
            .slice(0, 6);

        // 2. Matching songs (title, unit, default singers, live singers)
        const matchedSongs = [];
        Object.keys(store.songLibrary).forEach((sid) => {
            const info = store.songLibrary[sid];
            const rec = getSongRecord(sid);
            const title = info.title || sid;
            const singersStr = rec ? Array.from(rec.allSingers).join(" ") : (info.singers || []).join(" ");
            const unitStr = info.unit || "";
            const titleLower = title.toLowerCase();

            let score = 0;
            if (titleLower === q) score = 100;
            else if (titleLower.startsWith(q)) score = 60;
            else if (titleLower.includes(q)) score = 40;
            else if (singersStr.toLowerCase().includes(q) || unitStr.toLowerCase().includes(q)) score = 20;

            if (score > 0) {
                matchedSongs.push({
                    id: sid,
                    title,
                    cover: info.cover || SAFE_PLACEHOLDER,
                    count: rec ? rec.totalCount : 0,
                    score: score + (rec ? Math.min(rec.totalCount, 15) : 0),
                });
            }
        });

        matchedSongs.sort((a, b) => b.score - a.score || b.count - a.count);
        const topSongs = matchedSongs.slice(0, 10);

        if (matchedEvents.length === 0 && topSongs.length === 0) {
            dropdown.innerHTML = `<div class="search-empty">「${escapeHtml(raw)}」に一致する楽曲・公演が見つかりませんでした</div>`;
            dropdown.classList.add("is-open");
            return;
        }

        let html = "";
        if (topSongs.length > 0) {
            html += `<div class="search-group-title"><i class="fas fa-music"></i> 楽曲 (${matchedSongs.length}件)</div>`;
            html += topSongs
                .map(
                    (s) => `
                    <button type="button" class="search-result-item" data-search-song="${escapeHtml(s.id)}">
                        <img src="${escapeHtml(s.cover)}" class="search-thumb" alt="">
                        <span class="search-item-main">${escapeHtml(s.title)}</span>
                        <span class="search-item-badge">${s.count}回</span>
                    </button>`
                )
                .join("");
        }

        if (matchedEvents.length > 0) {
            html += `<div class="search-group-title"><i class="fas fa-calendar-alt"></i> 公演 (${matchedEvents.length}件)</div>`;
            html += matchedEvents
                .map((ev) => {
                    const meta = EVENT_TYPES[ev._eventType] || { tagClass: "tag-connect", shortName: "" };
                    return `
                        <button type="button" class="search-result-item" data-search-event="${escapeHtml(ev.id)}">
                            <span class="song-tag ${meta.tagClass}">${escapeHtml(ev.shortTag || meta.shortName)}</span>
                            <span class="search-item-main">${escapeHtml(ev.title)}</span>
                            <span class="search-item-sub">${escapeHtml(ev.date)}</span>
                        </button>`;
                })
                .join("");
        }

        dropdown.innerHTML = html;
        dropdown.classList.add("is-open");
    };

    input.addEventListener("input", runSearch);
    input.addEventListener("focus", () => {
        if (input.value.trim()) runSearch();
    });

    if (clearBtn) {
        clearBtn.addEventListener("click", () => {
            input.value = "";
            clearBtn.classList.add("hidden");
            closeDropdown();
            input.focus();
        });
    }

    dropdown.addEventListener("click", (e) => {
        const songBtn = e.target.closest("[data-search-song]");
        if (songBtn) {
            closeDropdown();
            onOpenSong?.(songBtn.dataset.searchSong);
            return;
        }
        const evBtn = e.target.closest("[data-search-event]");
        if (evBtn) {
            closeDropdown();
            onOpenEvent?.(evBtn.dataset.searchEvent, 0);
        }
    });

    document.addEventListener("click", (e) => {
        if (!e.target.closest(".global-search-box")) {
            closeDropdown();
        }
    });

    input.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            closeDropdown();
            input.blur();
        }
    });
}
