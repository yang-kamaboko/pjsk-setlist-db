#!/usr/bin/env python3
"""
PJSK Setlist DB maintenance utility.

Usage:
  python3 scripts/sync_and_validate.py              # Validate all JSONs, covers, logos & colors
  python3 scripts/sync_and_validate.py --sync-tags  # Sync songs.json defaultTags from event JSONs
  python3 scripts/sync_and_validate.py --sync-songs # Fetch new songs & covers from Sekai-World master DB
"""

import argparse
import json
import os
import re
import sys
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
EVENT_FILES = [
    "data_sekalai.json",
    "data_kanshasai.json",
    "data_fanmeeting.json",
    "data_symphony.json",
    "data_connect.json",
]
MUSICS_URL = "https://raw.githubusercontent.com/Sekai-World/sekai-master-db-diff/main/musics.json"
JACKET_URL_TMPL = "https://storage.sekai.best/sekai-jp-assets/music/jacket/{ab}/{ab}.webp"


def parse_start_date(date_str):
    m = re.search(r"(\d{4})\.(\d{1,2})\.(\d{1,2})", str(date_str or ""))
    return (int(m.group(1)), int(m.group(2)), int(m.group(3))) if m else (9999, 99, 99)


def sync_songs():
    print("Fetching latest musics.json from Sekai-World/sekai-master-db-diff...")
    req = urllib.request.Request(MUSICS_URL, headers={"User-Agent": "Mozilla/5.0"})
    with urllib.request.urlopen(req, timeout=20) as resp:
        musics = json.loads(resp.read().decode("utf-8"))

    songs_path = ROOT / "songs.json"
    with open(songs_path, encoding="utf-8") as f:
        songs = json.load(f)

    existing_ab = {v.get("assetbundleName") for v in songs.values() if v.get("assetbundleName")}
    existing_titles = set(songs.keys())
    missing = sorted(
        [m for m in musics if m["assetbundleName"] not in existing_ab and m["title"] not in existing_titles],
        key=lambda m: m["id"],
    )

    if not missing:
        print("songs.json is already up to date with master DB.")
        return

    hbd = songs.pop("Happy Birthday to You", None)
    downloaded = 0
    for m in missing:
        ab = m["assetbundleName"]
        title = m["title"]
        cover_rel = f"./assets/covers/{ab}.webp"
        cover_abs = ROOT / "assets" / "covers" / f"{ab}.webp"
        if not cover_abs.exists():
            url = JACKET_URL_TMPL.format(ab=ab)
            c_req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            try:
                with urllib.request.urlopen(c_req, timeout=15) as resp:
                    data = resp.read()
                if len(data) > 500:
                    cover_abs.write_bytes(data)
                    downloaded += 1
            except Exception as exc:
                print(f"  WARN: failed to download cover for {title} ({ab}): {exc}")

        songs[title] = {
            "assetbundleName": ab,
            "title": title,
            "cover": cover_rel,
            "singers": [],
            "unit": "",
            "defaultTags": [],
        }

    if hbd is not None:
        songs["Happy Birthday to You"] = hbd

    with open(songs_path, "w", encoding="utf-8") as f:
        json.dump(songs, f, ensure_ascii=False, indent=2)
    print(f"Added {len(missing)} new songs, downloaded {downloaded} covers.")


def sync_tags():
    songs_path = ROOT / "songs.json"
    with open(songs_path, encoding="utf-8") as f:
        songs = json.load(f)

    all_events = []
    for fname in EVENT_FILES:
        with open(ROOT / fname, encoding="utf-8") as f:
            all_events.extend(json.load(f).get("events", []))

    all_events.sort(key=lambda e: (parse_start_date(e.get("date")), int(e["id"])))

    tag_map = {k: [] for k in songs}
    for ev in all_events:
        tag = ev.get("shortTag") or ev["title"]
        sids = set()
        for sub in ev.get("sublists", []):
            for item in sub.get("data", []):
                if item.get("songId"):
                    sids.add(item["songId"])
        for item in ev.get("setlist", []) or []:
            if item.get("songId"):
                sids.add(item["songId"])
        for sid in sids:
            if sid in tag_map and tag not in tag_map[sid]:
                tag_map[sid].append(tag)

    for k, tags in tag_map.items():
        songs[k]["defaultTags"] = tags

    with open(songs_path, "w", encoding="utf-8") as f:
        json.dump(songs, f, ensure_ascii=False, indent=2)
    print(f"Synced defaultTags across {len(songs)} songs from {len(all_events)} events.")


def validate():
    with open(ROOT / "songs.json", encoding="utf-8") as f:
        songs = json.load(f)
    config_text = (ROOT / "js" / "config.js").read_text(encoding="utf-8")
    char_keys = set(re.findall(r'"([^"]+)":\s*"#[0-9A-Fa-f]{6}"', config_text))

    errors = []
    warnings = []

    for title, info in songs.items():
        cov = info.get("cover")
        if cov and not (ROOT / cov.lstrip("./")).exists():
            errors.append(f"Missing song cover for '{title}': {cov}")

    seen_ids = set()
    total_events = 0
    for fname in EVENT_FILES:
        with open(ROOT / fname, encoding="utf-8") as f:
            events = json.load(f).get("events", [])
        for ev in events:
            total_events += 1
            eid = ev.get("id")
            if eid in seen_ids:
                errors.append(f"Duplicate event id {eid} in {fname}")
            seen_ids.add(eid)

            if not ev.get("shortTag"):
                warnings.append(f"{fname} [{eid}]: missing shortTag")

            img = ev.get("image")
            if img and not (ROOT / img.lstrip("./")).exists():
                errors.append(f"{fname} [{eid}]: missing event image {img}")

            sessions = ev.get("sublists") or ([{"name": "", "data": ev.get("setlist", [])}] if ev.get("setlist") else [])
            for sub in sessions:
                for item in sub.get("data", []):
                    sid = item.get("songId")
                    if not sid:
                        continue
                    if sid not in songs:
                        if item.get("singers"):
                            warnings.append(f"{fname} [{eid}] {sub.get('name')}: guest/non-library song '{sid}'")
                        else:
                            errors.append(f"{fname} [{eid}] {sub.get('name')}: unknown songId '{sid}'")
                    else:
                        singers = item.get("singers") or songs[sid].get("singers") or []
                        for sg in singers:
                            if sg not in char_keys:
                                warnings.append(f"{fname} [{eid}] {sid}: singer '{sg}' not in charColors")

    print(f"Validated {total_events} events and {len(songs)} songs.")
    print(f"Errors: {len(errors)}, Warnings: {len(warnings)}")
    for err in errors:
        print(f"  ERROR: {err}")
    for warn in warnings[:20]:
        print(f"  WARN: {warn}")
    if len(warnings) > 20:
        print(f"  ... and {len(warnings) - 20} more warnings")

    return 1 if errors else 0


def main():
    parser = argparse.ArgumentParser(description="Sync & validate PJSK Setlist DB")
    parser.add_argument("--sync-songs", action="store_true", help="Fetch new songs & covers from Sekai-World")
    parser.add_argument("--sync-tags", action="store_true", help="Sync songs.json defaultTags from event JSONs")
    args = parser.parse_args()

    if args.sync_songs:
        sync_songs()
    if args.sync_tags:
        sync_tags()
    sys.exit(validate())


if __name__ == "__main__":
    main()
