let suppressHashEvent = false;
let routeHandler = null;

export function parseHash() {
    const raw = window.location.hash.replace(/^#/, "");
    if (!raw) return { view: "ranking" };

    const params = new URLSearchParams(raw);
    const eventId = params.get("event");
    const tab = params.get("tab");
    const song = params.get("song");
    const view = params.get("view");

    if (eventId) {
        return {
            eventId,
            tab: tab !== null ? Number(tab) : 0,
            view: view || null,
        };
    }
    if (song) {
        return {
            songId: song,
            view: view || null,
        };
    }
    if (view) {
        return { view };
    }
    if (raw === "ranking" || ["1", "2", "3", "4", "5"].includes(raw)) {
        return { view: raw };
    }
    return { view: "ranking" };
}

export function setHash(hashStr, { replace = false } = {}) {
    const normalized = hashStr.startsWith("#") ? hashStr : `#${hashStr}`;
    if (window.location.hash === normalized) return;
    suppressHashEvent = true;
    if (replace) {
        history.replaceState(null, "", normalized);
    } else {
        window.location.hash = normalized;
    }
    setTimeout(() => {
        suppressHashEvent = false;
    }, 0);
}

export function buildViewHash(view) {
    return view === "ranking" ? "#ranking" : `#view=${encodeURIComponent(view)}`;
}

export function buildEventHash(eventId, tab = 0, view = null) {
    const params = new URLSearchParams();
    if (view) params.set("view", view);
    params.set("event", String(eventId));
    if (tab > 0) params.set("tab", String(tab));
    return `#${params.toString()}`;
}

export function buildSongHash(songId, view = null) {
    const params = new URLSearchParams();
    if (view) params.set("view", view);
    params.set("song", songId);
    return `#${params.toString()}`;
}

export function initRouter(onRoute) {
    routeHandler = onRoute;
    window.addEventListener("hashchange", () => {
        if (suppressHashEvent) return;
        routeHandler?.(parseHash());
    });
    routeHandler?.(parseHash());
}
