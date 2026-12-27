import { parseEventDate, SAFE_PLACEHOLDER, UNIT_FILTER_OPTIONS } from "./config.js";

export const store = {
    eventsData: [],
    eventsById: new Map(),
    songLibrary: {},
    songHistoryMap: new Map(),
    loaded: false,
};

const VALID_UNIT_IDS = new Set(UNIT_FILTER_OPTIONS.map((u) => u.id));

function normalizeSongUnit(rawUnit) {
    if (!rawUnit) return "mixed";
    if (VALID_UNIT_IDS.has(rawUnit)) return rawUnit;
    return "mixed";
}

export async function loadAllData() {
    const [sekalai, kanshasai, fanmeeting, symphony, connect, songLibraryResult] = await Promise.all([
        fetch("data_sekalai.json").then((r) => r.json()),
        fetch("data_kanshasai.json").then((r) => r.json()),
        fetch("data_fanmeeting.json").then((r) => r.json()),
        fetch("data_symphony.json").then((r) => r.json()),
        fetch("data_connect.json").then((r) => r.json()),
        fetch("songs.json").then((r) => r.json()),
    ]);

    const getEvents = (data) => data?.events || data || [];
    const merged = [
        ...getEvents(sekalai),
        ...getEvents(kanshasai),
        ...getEvents(fanmeeting),
        ...getEvents(symphony),
        ...getEvents(connect),
    ];

    merged.forEach((ev) => {
        ev._sortTime = parseEventDate(ev.date);
        ev._eventType = String(ev.eventType || "");
        store.eventsById.set(String(ev.id), ev);
    });

    store.eventsData = merged;
    store.songLibrary = songLibraryResult || {};
    buildSongHistoryIndex();
    store.loaded = true;
}

function buildSongHistoryIndex() {
    const map = new Map();

    // Sort events chronologically so tags & performance histories are always in date order
    const chronoEvents = [...store.eventsData].sort(
        (a, b) => a._sortTime - b._sortTime || Number(a.id) - Number(b.id)
    );

    const ensureRecord = (songId) => {
        if (!map.has(songId)) {
            const info = store.songLibrary[songId] || {
                title: songId,
                cover: "",
                singers: [],
                unit: "",
            };
            map.set(songId, {
                id: songId,
                title: info.title || songId,
                cover: info.cover || SAFE_PLACEHOLDER,
                unit: info.unit || "",
                filterUnit: normalizeSongUnit(info.unit),
                defaultSingers: info.singers || [],
                events: [],
                tags: [],
                historyTypes: new Set(),
                detailedHistory: {},
                allSingers: new Set(info.singers || []),
                firstEventId: null,
                firstEventByType: {},
                totalCount: 0,
            });
        }
        return map.get(songId);
    };

    chronoEvents.forEach((event) => {
        const eType = event._eventType;
        const shortTag = event.shortTag || event.title;
        const sessions = event.sublists && event.sublists.length > 0
            ? event.sublists.map((sub, idx) => ({ subIndex: idx, subName: sub.name || "", data: sub.data || [] }))
            : [{ subIndex: 0, subName: "", data: event.setlist || [] }];

        // Collect all appearances of each song within this event
        const perEventSongs = new Map();

        sessions.forEach(({ subIndex, subName, data }) => {
            data.forEach((item) => {
                if (item.type === "break" || item.type === "mc" || !item.songId) return;
                const sid = item.songId;
                const rec = ensureRecord(sid);
                const singers = item.singers || rec.defaultSingers || [];
                singers.forEach((s) => rec.allSingers.add(s));

                if (!perEventSongs.has(sid)) {
                    perEventSongs.set(sid, []);
                }
                perEventSongs.get(sid).push({
                    subIndex,
                    subName,
                    singers,
                    liveVocals: Boolean(item.liveVocals),
                    shortVer: Boolean(item.shortVer),
                    medley: Boolean(item.medley),
                    note: item.note || "",
                    comment: item.comment || "",
                });

                if (!rec.detailedHistory[eType]) rec.detailedHistory[eType] = [];
                const detailLine = subName ? `${event.title} [${subName}]` : event.title;
                if (!rec.detailedHistory[eType].includes(detailLine)) {
                    rec.detailedHistory[eType].push(detailLine);
                }
            });
        });

        perEventSongs.forEach((sessionAppearances, sid) => {
            const rec = ensureRecord(sid);
            if (rec.firstEventId === null) {
                rec.firstEventId = String(event.id);
            }
            if (!rec.firstEventByType[eType]) {
                rec.firstEventByType[eType] = String(event.id);
            }
            rec.historyTypes.add(eType);
            rec.events.push({
                eventId: event.id,
                eventTitle: event.title,
                eventType: eType,
                shortTag,
                date: event.date,
                sortTime: event._sortTime,
                sessions: sessionAppearances,
            });
            rec.tags.push({
                text: shortTag,
                eventType: eType,
                eventId: event.id,
            });
            rec.totalCount = rec.events.length;
        });
    });

    store.songHistoryMap = map;
}

export function getPremiereStatus(songId, event) {
    if (!event || !songId) return null;
    const rec = store.songHistoryMap.get(songId);
    if (!rec) return null;
    const eid = String(event.id);
    const eType = event._eventType || String(event.eventType || "");

    if (rec.firstEventId === eid) {
        return { kind: "overall", label: "初披露", eventType: eType };
    }
    if (rec.firstEventByType[eType] === eid) {
        const seriesLabels = {
            "1": "セカライ初",
            "2": "感謝祭初",
            "3": "交響初",
            "4": "コネライ初",
            "5": "ファンミ初",
        };
        return { kind: "series", label: seriesLabels[eType] || "初", eventType: eType };
    }
    return null;
}

export function getSongRecord(songId) {
    if (store.songHistoryMap.has(songId)) {
        return store.songHistoryMap.get(songId);
    }
    const info = store.songLibrary[songId];
    if (!info) return null;
    return {
        id: songId,
        title: info.title || songId,
        cover: info.cover || SAFE_PLACEHOLDER,
        unit: info.unit || "",
        filterUnit: normalizeSongUnit(info.unit),
        defaultSingers: info.singers || [],
        events: [],
        tags: [],
        historyTypes: new Set(),
        detailedHistory: {},
        allSingers: new Set(info.singers || []),
        totalCount: 0,
    };
}

export function getEventById(id) {
    return store.eventsById.get(String(id)) || null;
}
