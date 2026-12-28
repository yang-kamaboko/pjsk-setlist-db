import { EVENT_TYPES, escapeHtml } from "./config.js";
import { store } from "./data.js";

let sortOrder = "desc"; // "desc" = 新しい順, "asc" = 古い順
let currentTypeFilter = "1";
let openEventCallback = null;

export function initListControls({ onOpenEvent }) {
    openEventCallback = onOpenEvent;

    const sortBar = document.getElementById("listSortToggle");
    if (sortBar) {
        sortBar.addEventListener("click", (e) => {
            const btn = e.target.closest("button[data-sort]");
            if (!btn) return;
            const nextOrder = btn.dataset.sort;
            if (nextOrder === sortOrder) return;
            sortOrder = nextOrder;
            sortBar.querySelectorAll("button[data-sort]").forEach((b) => {
                b.classList.toggle("active", b.dataset.sort === sortOrder);
            });
            renderList(currentTypeFilter);
        });
    }

    const container = document.getElementById("results");
    if (container) {
        container.addEventListener("click", (e) => {
            const card = e.target.closest(".event-card[data-event-id]");
            if (!card) return;
            openEventCallback?.(card.dataset.eventId, 0);
        });
    }
}

export function renderList(typeFilter) {
    currentTypeFilter = String(typeFilter);
    const container = document.getElementById("results");
    const countEl = document.getElementById("listCountLabel");
    if (!container) return;

    const filtered = store.eventsData
        .filter((e) => e._eventType === currentTypeFilter)
        .sort((a, b) => {
            const diff = a._sortTime - b._sortTime || Number(a.id) - Number(b.id);
            return sortOrder === "desc" ? -diff : diff;
        });

    if (countEl) {
        const typeMeta = EVENT_TYPES[currentTypeFilter];
        countEl.textContent = `${typeMeta ? typeMeta.name : ""} 全 ${filtered.length} 件`;
    }

    if (filtered.length === 0) {
        container.innerHTML =
            "<p class='empty-state'>データが見つかりません / 该分类下暂无活动</p>";
        return;
    }

    const typeMeta = EVENT_TYPES[currentTypeFilter];
    const bannerHtml = typeMeta
        ? `<div class="card-banner ${typeMeta.bannerClass}">${typeMeta.bannerText}</div>`
        : "";

    const isLogoCard = Boolean(typeMeta?.isLogoCard);
    const cardClass = isLogoCard ? "event-card is-logo-card" : "event-card";

    container.innerHTML = filtered
        .map((event, idx) => {
            const delay = Math.min(idx * 30, 300);
            const imgHtml = event.image
                ? `<img src="${escapeHtml(event.image)}" class="event-card-img" alt="${escapeHtml(event.title)}" loading="lazy" decoding="async">`
                : "";
            return `
                <article class="${cardClass}" data-event-id="${escapeHtml(event.id)}" style="animation-delay:${delay}ms" tabindex="0" role="button">
                    ${imgHtml}
                    ${bannerHtml}
                    <div class="card-content">
                        <div class="event-card-title">${escapeHtml(event.title)}</div>
                        <div class="event-card-date">
                            <i class="far fa-calendar-alt"></i> ${escapeHtml(event.date)}
                        </div>
                    </div>
                </article>`;
        })
        .join("");

    // Support Enter/Space activation on focused cards
    container.querySelectorAll(".event-card").forEach((card) => {
        card.addEventListener("keydown", (e) => {
            if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                openEventCallback?.(card.dataset.eventId, 0);
            }
        });
    });
}
