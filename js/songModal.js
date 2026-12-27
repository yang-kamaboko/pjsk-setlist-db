import { escapeHtml, EVENT_TYPES, getColor } from "./config.js";
import { getSongRecord } from "./data.js";

let callbacks = {
    onJumpToEvent: null,
    onClose: null,
};

export function initSongModal(opts = {}) {
    callbacks = { ...callbacks, ...opts };

    const overlay = document.getElementById("songModal");
    if (!overlay) return;

    overlay.addEventListener("click", (e) => {
        if (e.target === overlay || e.target.closest("[data-close-modal='song']")) {
            closeSongModal();
            return;
        }
        const jumpBtn = e.target.closest("[data-jump-event]");
        if (jumpBtn) {
            const eventId = jumpBtn.dataset.jumpEvent;
            const tabIdx = Number(jumpBtn.dataset.jumpTab || 0);
            closeSongModal({ silent: true });
            callbacks.onJumpToEvent?.(eventId, tabIdx);
        }
    });
}

export function isSongModalOpen() {
    const overlay = document.getElementById("songModal");
    return Boolean(overlay && overlay.classList.contains("is-open"));
}

export function openSongModal(songId) {
    const rec = getSongRecord(songId);
    if (!rec) return false;

    const overlay = document.getElementById("songModal");
    const body = document.getElementById("songModalBody");
    if (!overlay || !body) return false;

    // Count by event type
    const typeCounts = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    rec.events.forEach((ev) => {
        if (typeCounts[ev.eventType] !== undefined) typeCounts[ev.eventType]++;
    });

    const unitBadge = rec.unit
        ? `<span class="performer-badge" style="background-color:${getColor(rec.unit)}">${escapeHtml(rec.unit)}</span>`
        : `<span class="performer-badge" style="background-color:#888">混合 / その他</span>`;

    const defaultSingersHtml = rec.defaultSingers.length
        ? rec.defaultSingers
              .map((s) => `<span class="singer-badge" style="background-color:${getColor(s)}">${escapeHtml(s)}</span>`)
              .join("")
        : "";

    const breakdownHtml = Object.values(EVENT_TYPES)
        .map((et) => {
            const cnt = typeCounts[et.id];
            return `
                <div class="song-stat-pill ${cnt > 0 ? et.tagClass : "tag-inactive"}">
                    <span>${et.shortName}</span>
                    <strong>${cnt}</strong>
                </div>`;
        })
        .join("");

    // Render performances newest-first for easy scanning
    const sortedEvents = [...rec.events].reverse();
    const timelineHtml =
        sortedEvents.length === 0
            ? `<div class="empty-state">ライブ披露履歴はまだありません</div>`
            : sortedEvents
                  .map((ev) => {
                      const typeMeta = EVENT_TYPES[ev.eventType] || { tagClass: "tag-connect", shortName: "" };
                      const sessionChips = ev.sessions
                          .map((s) => {
                              const label = s.subName || "本公演";
                              const flags = [
                                  s.liveVocals ? "生歌唱" : "",
                                  s.shortVer ? "Short" : "",
                                  s.medley ? "メドレー" : "",
                              ].filter(Boolean);
                              const flagText = flags.length ? ` (${flags.join("/")})` : "";
                              return `<button type="button" class="history-session-chip" data-jump-event="${escapeHtml(ev.eventId)}" data-jump-tab="${s.subIndex}">
                                  ${escapeHtml(label + flagText)} <i class="fas fa-arrow-right"></i>
                              </button>`;
                          })
                          .join("");

                      // Show distinct singers from first session
                      const firstSingers = ev.sessions[0]?.singers || [];
                      const singersHtml = firstSingers
                          .map((s) => `<span class="singer-badge" style="background-color:${getColor(s)}">${escapeHtml(s)}</span>`)
                          .join("");

                      const isPremiere = String(ev.eventId) === rec.firstEventId;
                      const premiereChip = isPremiere
                          ? `<span class="song-tag tag-premiere-inline"><i class="fas fa-star"></i> 初披露</span>`
                          : "";

                      return `
                          <div class="song-history-item${isPremiere ? " is-premiere-item" : ""}">
                              <div class="song-history-top">
                                  <span class="song-tag ${typeMeta.tagClass}">${escapeHtml(ev.shortTag)}</span>
                                  ${premiereChip}
                                  <button type="button" class="song-history-event-link" data-jump-event="${escapeHtml(ev.eventId)}" data-jump-tab="${ev.sessions[0]?.subIndex || 0}">
                                      ${escapeHtml(ev.eventTitle)}
                                  </button>
                                  <span class="song-history-date">${escapeHtml(ev.date)}</span>
                              </div>
                              <div class="song-history-singers">${singersHtml}</div>
                              <div class="song-history-sessions">${sessionChips}</div>
                          </div>`;
                  })
                  .join("");

    body.innerHTML = `
        <div class="song-modal-hero">
            <img src="${escapeHtml(rec.cover)}" alt="${escapeHtml(rec.title)}" class="song-modal-cover">
            <div class="song-modal-meta">
                <h2 class="song-modal-title">${escapeHtml(rec.title)}</h2>
                <div class="song-modal-unit-row">
                    ${unitBadge}
                    <span class="song-modal-total">ライブ披露 <strong>${rec.totalCount}</strong> 回</span>
                </div>
                ${defaultSingersHtml ? `<div class="singer-tags">${defaultSingersHtml}</div>` : ""}
            </div>
        </div>
        <div class="song-stat-breakdown">${breakdownHtml}</div>
        <div class="song-history-section">
            <h3 class="song-history-heading"><i class="fas fa-history"></i> 披露履歴（クリックで公演へ移動）</h3>
            <div class="song-history-list">${timelineHtml}</div>
        </div>
    `;

    overlay.classList.add("is-open");
    const content = overlay.querySelector(".song-modal-content");
    if (content) content.scrollTop = 0;
    return true;
}

export function closeSongModal({ silent = false } = {}) {
    const overlay = document.getElementById("songModal");
    if (!overlay || !overlay.classList.contains("is-open")) return;
    overlay.classList.remove("is-open");
    if (!silent) {
        callbacks.onClose?.();
    }
}
