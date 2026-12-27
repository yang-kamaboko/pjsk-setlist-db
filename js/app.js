import { getEventById, loadAllData } from "./data.js";
import { initListControls, renderList } from "./list.js";
import {
    closeEventModal,
    getCurrentEventState,
    isEventModalOpen,
    initEventModal,
    openEventModal,
    stepEventTab,
} from "./modal.js";
import {
    closeTagPopup,
    initRanking,
    renderRanking,
    resetRankingLimit,
} from "./ranking.js";
import {
    buildEventHash,
    buildSongHash,
    buildViewHash,
    initRouter,
    setHash,
} from "./router.js";
import { initSearch } from "./search.js";
import {
    closeSongModal,
    initSongModal,
    isSongModalOpen,
    openSongModal,
} from "./songModal.js";

let currentView = "ranking";

function syncBodyScrollLock() {
    const locked = isEventModalOpen() || isSongModalOpen();
    document.body.classList.toggle("modal-open", locked);
}

function switchView(viewName, { updateHash = true } = {}) {
    currentView = viewName;

    document.querySelectorAll(".view-btn[data-view]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.view === viewName);
    });

    const listView = document.getElementById("listView");
    const rankingView = document.getElementById("rankingView");

    if (viewName === "ranking") {
        listView.classList.add("hidden");
        rankingView.classList.remove("hidden");
        resetRankingLimit();
        renderRanking();
    } else {
        rankingView.classList.add("hidden");
        listView.classList.remove("hidden");
        renderList(viewName);
    }

    if (updateHash) {
        setHash(buildViewHash(viewName));
    }
}

function handleOpenEvent(eventId, tabIndex = 0, { updateHash = true } = {}) {
    closeSongModal({ silent: true });
    const ev = getEventById(eventId);
    if (!ev) return;

    // Ensure background view is initialized
    if (currentView === "ranking" && !document.getElementById("rankingList").children.length) {
        switchView("ranking", { updateHash: false });
    }

    // If the exact same event & tab is already open underneath (e.g. returning from songModal via Back), keep scroll position
    const current = getCurrentEventState();
    const sameAlreadyOpen =
        isEventModalOpen() &&
        current.event &&
        String(current.event.id) === String(eventId) &&
        current.tabIndex === (Number(tabIndex) || 0);

    if (!sameAlreadyOpen) {
        openEventModal(eventId, tabIndex);
    }
    syncBodyScrollLock();

    if (updateHash) {
        setHash(buildEventHash(eventId, tabIndex, currentView));
    }
}

function handleOpenSong(songId, { updateHash = true, keepEventOpen = false } = {}) {
    if (!keepEventOpen) {
        closeEventModal({ silent: true });
    }
    const ok = openSongModal(songId);
    if (!ok) return;
    syncBodyScrollLock();

    if (updateHash) {
        setHash(buildSongHash(songId, currentView));
    }
}

function handleRoute(route) {
    if (route.eventId) {
        const ev = getEventById(route.eventId);
        const bgView = route.view || (ev ? ev._eventType : currentView || "ranking");
        const alreadyShowingBg = currentView === bgView && (
            bgView === "ranking"
                ? document.getElementById("rankingList").children.length > 0
                : document.getElementById("results").children.length > 0
        );
        if (!alreadyShowingBg) {
            switchView(bgView, { updateHash: false });
        }
        handleOpenEvent(route.eventId, route.tab || 0, { updateHash: false });
        return;
    }

    if (route.songId) {
        const bgView = route.view || currentView || "ranking";
        if (!isEventModalOpen()) {
            switchView(bgView, { updateHash: false });
        }
        handleOpenSong(route.songId, { updateHash: false, keepEventOpen: isEventModalOpen() });
        return;
    }

    closeEventModal({ silent: true });
    closeSongModal({ silent: true });
    syncBodyScrollLock();
    switchView(route.view || "ranking", { updateHash: false });
}

function bindNavigationAndKeyboard() {
    const viewToggle = document.querySelector(".view-toggle");
    if (viewToggle) {
        viewToggle.addEventListener("click", (e) => {
            const btn = e.target.closest(".view-btn[data-view]");
            if (!btn) return;
            switchView(btn.dataset.view, { updateHash: true });
        });
    }

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            const preview = document.getElementById("imgPreviewOverlay");
            if (preview) {
                preview.remove();
                return;
            }
            const tagPopup = document.getElementById("tagInfoPopup");
            if (tagPopup?.classList.contains("is-open")) {
                closeTagPopup();
                return;
            }
            if (isSongModalOpen()) {
                closeSongModal();
                return;
            }
            if (isEventModalOpen()) {
                closeEventModal();
            }
            return;
        }

        if (isEventModalOpen() && !isSongModalOpen()) {
            if (e.key === "ArrowLeft") {
                stepEventTab(-1);
            } else if (e.key === "ArrowRight") {
                stepEventTab(1);
            }
        }
    });
}

function initThemeToggle() {
    const btn = document.getElementById("themeToggleBtn");
    if (!btn) return;

    const updateIcon = () => {
        const isDark = document.documentElement.dataset.theme === "dark";
        btn.innerHTML = isDark ? '<i class="fas fa-sun"></i>' : '<i class="fas fa-moon"></i>';
        btn.setAttribute("aria-label", isDark ? "ライトモードに切替" : "ダークモードに切替");
        btn.title = isDark ? "ライトモードに切替" : "ダークモードに切替";
    };

    updateIcon();

    btn.addEventListener("click", () => {
        const nextDark = document.documentElement.dataset.theme !== "dark";
        if (nextDark) {
            document.documentElement.dataset.theme = "dark";
        } else {
            delete document.documentElement.dataset.theme;
        }
        try {
            localStorage.setItem("pjsk_theme", nextDark ? "dark" : "light");
        } catch {}
        updateIcon();
    });
}

async function bootstrap() {
    initThemeToggle();
    try {
        await loadAllData();
    } catch (error) {
        console.error("JSON読み込み失敗:", error);
        const container = document.getElementById("rankingList");
        if (container) {
            container.innerHTML =
                "<div class='empty-state'>データの読み込みに失敗しました。再読み込みしてください。</div>";
        }
        return;
    }

    initListControls({
        onOpenEvent: (eventId, tab) => handleOpenEvent(eventId, tab),
    });

    initRanking({
        onOpenSong: (songId) => handleOpenSong(songId),
    });

    initEventModal({
        onOpenSong: (songId) => handleOpenSong(songId, { keepEventOpen: true }),
        onJumpToEvent: (eventId, tab) => handleOpenEvent(eventId, tab),
        onTabChange: (eventId, tab) => {
            setHash(buildEventHash(eventId, tab, currentView), { replace: true });
        },
        onClose: () => {
            syncBodyScrollLock();
            setHash(buildViewHash(currentView));
        },
    });

    initSongModal({
        onJumpToEvent: (eventId, tab) => handleOpenEvent(eventId, tab),
        onClose: () => {
            syncBodyScrollLock();
            if (isEventModalOpen()) {
                const { event, tabIndex } = getCurrentEventState();
                if (event) {
                    setHash(buildEventHash(event.id, tabIndex, currentView));
                    return;
                }
            }
            setHash(buildViewHash(currentView));
        },
    });

    initSearch({
        onOpenEvent: (eventId, tab) => handleOpenEvent(eventId, tab),
        onOpenSong: (songId) => handleOpenSong(songId),
    });

    bindNavigationAndKeyboard();
    initRouter(handleRoute);
}

bootstrap();
