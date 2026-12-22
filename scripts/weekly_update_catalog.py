#!/usr/bin/env python3
"""
Weekly Auto-Updater for Satsang Catalog.

Checks official Art of Living & Gurudev Sri Sri Ravi Shankar YouTube channels
for new prayers, chants, bhajans, guided meditations, and calm music.
  - Uses YouTube Data API v3 free tier when YOUTUBE_API_KEY env var is set
  - Falls back to YouTube's official public Atom RSS feeds (zero API key needed!)
  - Verifies every new upload via oEmbed + /embed/ + thumbnail before adding
  - Syncs data/catalog.json, web/data/catalog.json, and docs/data/catalog.json
"""
import json
import os
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))

from discover_and_verify import (
    HEADERS,
    OFFICIAL_CHANNELS,
    classify_section,
    fetch_text,
    verify_item,
)
from build_catalog import clean_title, format_duration, is_excluded

DATA_CATALOG = os.path.join(ROOT, "data", "catalog.json")
WEB_CATALOG = os.path.join(ROOT, "web", "data", "catalog.json")
DOCS_CATALOG = os.path.join(ROOT, "docs", "data", "catalog.json")


def fetch_channel_recent_via_api(channel_id: str, api_key: str):
    """Fetch recent uploads via YouTube Data API v3 (1 unit via playlistItems)."""
    uploads_playlist = "UU" + channel_id[2:] if channel_id.startswith("UC") else channel_id
    params = urllib.parse.urlencode({
        "part": "snippet",
        "playlistId": uploads_playlist,
        "maxResults": 15,
        "key": api_key,
    })
    url = f"https://www.googleapis.com/youtube/v3/playlistItems?{params}"
    data = json.loads(fetch_text(url, timeout=12))
    out = []
    for item in data.get("items", []):
        sn = item.get("snippet", {})
        vid = sn.get("resourceId", {}).get("videoId")
        title = sn.get("title", "")
        if vid:
            out.append((vid, {"title": title, "durationSec": None}))
    return out


def fetch_channel_recent_via_rss(channel_id: str):
    """Fetch recent uploads via YouTube's official Atom RSS feed (zero API key)."""
    url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
    xml_txt = fetch_text(url, timeout=12)
    root = ET.fromstring(xml_txt)
    ns = {
        "atom": "http://www.w3.org/2005/Atom",
        "yt": "http://www.youtube.com/xml/schemas/2015",
    }
    out = []
    for entry in root.findall("atom:entry", ns):
        vid_el = entry.find("yt:videoId", ns)
        title_el = entry.find("atom:title", ns)
        if vid_el is not None and vid_el.text:
            out.append((vid_el.text.strip(), {"title": (title_el.text or "").strip(), "durationSec": None}))
    return out


def main():
    with open(DATA_CATALOG, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    existing_ids = {it["id"] for it in catalog["items"]}
    api_key = os.environ.get("YOUTUBE_API_KEY", "").strip()
    mode = "YouTube Data API v3" if api_key else "Official YouTube RSS Feeds"
    print(f"Checking official Art of Living channels via {mode}...", flush=True)

    candidates = []
    seen = set(existing_ids)
    for cid in OFFICIAL_CHANNELS:
        try:
            recent = (
                fetch_channel_recent_via_api(cid, api_key)
                if api_key
                else fetch_channel_recent_via_rss(cid)
            )
            for vid, hint in recent:
                if vid not in seen:
                    seen.add(vid)
                    candidates.append((vid, hint))
        except Exception as exc:
            print(f"  [WARN] Channel {cid}: {exc}", flush=True)

    added = []
    for vid, hint in candidates:
        res = verify_item((vid, hint))
        if not res:
            continue
        if is_excluded(res):
            continue
        entry = {
            "id": res["id"],
            "title": clean_title(res["title"]),
            "section": res["section"],
            "durationSec": int(res["durationSec"]),
            "duration": format_duration(int(res["durationSec"])),
            "channel": res["channel"],
            "channelId": res["channelId"],
            "thumbnail": res["thumbnail"],
            "officialAudioUrl": None,
            "isNew": True,
        }
        added.append(entry)

    if added:
        # Prepend newly discovered official items so they surface cleanly
        catalog["items"] = added + catalog["items"]
        catalog["count"] = len(catalog["items"])

    catalog["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for path in (DATA_CATALOG, WEB_CATALOG, DOCS_CATALOG):
        if os.path.isdir(os.path.dirname(path)):
            with open(path, "w", encoding="utf-8") as f:
                json.dump(catalog, f, indent=2, ensure_ascii=False)

    print(f"Weekly check complete: added {len(added)} new verified items (total: {catalog['count']}).", flush=True)


if __name__ == "__main__":
    main()
