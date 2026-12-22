#!/usr/bin/env python3
"""
Curate and build the final verified Satsang catalog (150+ official Art of Living
& Gurudev Sri Sri Ravi Shankar items across all 6 sections) from discovered_raw.json.

Strictly removes talks, interviews, promos, and duplicates, and prioritizes
primary official Art of Living / Gurudev / AOL Music / Meditations By Gurudev channels.
"""
import json
import os
import re
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_PATH = os.path.join(ROOT, "data", "discovered_raw.json")
OUT_DATA = os.path.join(ROOT, "data", "catalog.json")
OUT_WEB = os.path.join(ROOT, "web", "data", "catalog.json")

SECTIONS = [
    {
        "id": "guru-puja",
        "name": "Guru Puja",
        "shortName": "Guru Puja",
        "description": "Sacred Guru Puja chantings from the Art of Living tradition",
    },
    {
        "id": "guru-prayers",
        "name": "Guru Prayers",
        "shortName": "Guru Prayers",
        "description": "Guru Stotram, Guru Paduka Stotram, Guru Ashtakam, Guru Gita & Guru hymns",
    },
    {
        "id": "chants",
        "name": "Om Namah Shivaya & Chants",
        "shortName": "Chants",
        "description": "Om Namah Shivaya, Om chanting, Vedic mantras, stotrams & sacred hymns",
    },
    {
        "id": "satsang-bhajans",
        "name": "Satsang Bhajans",
        "shortName": "Bhajans",
        "description": "Soulful devotional bhajans and live satsangs from Art of Living singers",
    },
    {
        "id": "guided-meditations",
        "name": "Guided Meditations",
        "shortName": "Meditations",
        "description": "Effortless guided meditations in Gurudev Sri Sri Ravi Shankar's voice",
    },
    {
        "id": "sky-music",
        "name": "Sudarshan Kriya-Friendly Music",
        "shortName": "Kriya Music",
        "description": "Calm bamboo flute, veena, sitar & soothing music for quiet practice and rest",
    },
]

OFFICIAL_CHANNELS = [
    {"id": "UCvtVGPJsz1AST42hcgPMMqA", "name": "The Art of Living", "handle": "@artofliving-official"},
    {"id": "UC4qz5w2M-Xmju7WC9ynqRtw", "name": "Gurudev Sri Sri Ravi Shankar", "handle": "@gurudev"},
    {"id": "UCbB-ZFJDnWCndDepuoa9_HQ", "name": "Meditations By Gurudev", "handle": "@MeditationsByGurudev"},
    {"id": "UCEPBMXjF3_tRtYsLrIxcvEQ", "name": "The Art of Living Music", "handle": "@TheArtofLivingMusic"},
    {"id": "UCSaDoNtBHgipVbOvSaML8tw", "name": "Rishi Nityapragya", "handle": "@RishiNityapragya"},
    {"id": "UCEQ43IqEqj_5LAWwmYUEvTQ", "name": "Bhanumathi Narasimhan", "handle": "@bhanumathinarasimhan"},
    {"id": "UCiZncMshDjwkPr3c7C8Uh9Q", "name": "Vikram Hazra", "handle": "@VikramHazra"},
    {"id": "UCwW_Hz4g5b2jyIJ2wQLXXvw", "name": "Chitra Roy", "handle": "@ChitraRoy"},
]

STRICT_EXCLUDE_PATTERNS = [
    r"\bwhat is\b",
    r"\bwhy you need\b",
    r"\b5 signs\b",
    r"\b6 types\b",
    r"\bthe 3 forms\b",
    r"\btalk by\b",
    r"\bmessage by\b",
    r"\bmessage from\b",
    r"\bwhen you have a guru\b",
    r"\bhappy guru purnima!?\b",
    r"\bwindow to infinity\b",
    r"\blet love be love\b",
    r"\bempowering women\b",
    r"\bjourney through\b",
    r"\bcelebrations with gurudev\b",
    r"\bspeech\b",
    r"\baddress\b",
    r"\binterview\b",
    r"\bpress\b",
    r"\binvitation\b",
    r"\btrailer\b",
    r"\bteaser\b",
    r"\bpromo\b",
    r"\bworkshop\b",
    r"\bregister\b",
    r"\bwebinar\b",
    r"\bpodcast\b",
    r"\bdiscourse\b",
    r"\bq\s*&\s*a\b",
    r"\bconversation\b",
    r"\bdebate\b",
    r"\bhow to\b",
    r"\bsecrets? of\b",
    r"\bbenefits? of\b",
    r"\bmeaning of\b",
    r"\bstory of\b",
    r"\bexplained\b",
    r"\bconference\b",
    r"\bsummit\b",
    r"\baward\b",
    r"\bepisode\b",
    r"\bchapter \d+\b",
    r"\bday \d+ talk\b",
    r"\bglimpse\b",
    r"\bhappy birthday\b",
    r"\bbirthday wish\b",
    r"\bezhu tamizhane\b",
]

SECTION_CAPS = {
    "guru-puja": 10,
    "guru-prayers": 22,
    "chants": 34,
    "satsang-bhajans": 40,
    "guided-meditations": 32,
    "sky-music": 22,
}


def format_duration(sec: int) -> str:
    h = sec // 3600
    m = (sec % 3600) // 60
    s = sec % 60
    if h > 0:
        return f"{h}:{m:02d}:{s:02d}"
    return f"{m}:{s:02d}"


def clean_title(title: str) -> str:
    t = re.sub(r"@[A-Za-z0-9_.-]+", "", title)
    t = re.sub(r"\s*\|\s*(?=\||$)", "", t)
    t = re.sub(r"\s+", " ", t).strip()
    t = re.sub(r"[\s|·-]+$", "", t).strip()
    return t


def is_excluded(item) -> bool:
    t = item["title"].lower()
    for pat in STRICT_EXCLUDE_PATTERNS:
        if re.search(pat, t):
            return True
    # Must be mostly English/Latin readable title (allow mixed Hindi/Sanskrit subtitle if Latin letters present)
    latin_chars = len(re.findall(r"[A-Za-z]", item["title"]))
    if latin_chars < 6:
        return True
    return False


def priority_score(item) -> tuple:
    t = item["title"].lower()
    sec = item["section"]
    tier_rank = 0 if item.get("channelTier") == "primary" else 1
    boost = 0

    if sec == "guru-puja":
        if "bhanu" in t or "rishi" in t:
            boost -= 10
        if 360 <= item["durationSec"] <= 1800:
            boost -= 5
    elif sec == "guru-prayers":
        # Put the 4 core Guru prayers right at the top!
        if "guru stotram" in t:
            boost -= 30
        elif "guru paduka" in t:
            boost -= 28
        elif "guru ashtakam" in t:
            boost -= 26
        elif "guru gita" in t:
            boost -= 24
        elif "guru vandana" in t or "guru stuti" in t or "guru brahma" in t:
            boost -= 18
        elif "guru om" in t or "guru meri" in t or "guru charan" in t:
            boost -= 12
    elif sec == "chants":
        if "om namah shivay" in t:
            boost -= 25
        elif "calm your mind with om" in t or "om chant" in t or "shiva om" in t:
            boost -= 18
        elif any(k in t for k in ["gayatri", "mahamrityunjaya", "rudram", "kalabhairav", "lalitha", "devi kavach", "hanuman chalisa", "nirvana shatakam", "shivoham"]):
            boost -= 14
    elif sec == "satsang-bhajans":
        if "gurudev" in t:
            boost -= 15
        if any(k in t for k in ["alakh niranjan", "radhe govind", "achyutam", "achutam", "ram ram", "ram naam", "aadi me hu", "shivoham", "ajo anantaya", "krishna", "shiva", "devi"]):
            boost -= 10
        if 180 <= item["durationSec"] <= 1800:
            boost -= 5
    elif sec == "guided-meditations":
        if any(k in t for k in ["panchakosha", "inner silence", "journey within", "transforming emotions", "aura", "morning", "sleep", "gratitude", "harmony", "slow down", "hari om", "ram meditation"]):
            boost -= 15
        if 360 <= item["durationSec"] <= 1800:
            boost -= 8
    elif sec == "sky-music":
        if any(k in t for k in ["flute", "dissolve", "hollow", "healing harmony", "soothing", "relaxing", "calm your mind", "chandrakauns", "healing waves", "swan"]):
            boost -= 15
        if item["durationSec"] >= 600:
            boost -= 8

    return (boost, tier_rank, abs(item["durationSec"] - 900))


def main():
    with open(RAW_PATH, "r", encoding="utf-8") as f:
        raw = json.load(f)

    # Deduplicate by normalized title + channel and ID
    seen_ids = set()
    seen_norm = set()
    grouped = {s["id"]: [] for s in SECTIONS}

    for it in raw:
        vid = it["id"]
        if vid in seen_ids:
            continue
        if is_excluded(it):
            continue
        sec = it["section"]
        if sec not in grouped:
            continue

        # Normalize title for duplicate suppression
        norm = re.sub(r"[^a-z0-9]+", "", it["title"].lower())[:38]
        if norm in seen_norm:
            continue
        seen_ids.add(vid)
        seen_norm.add(norm)

        grouped[sec].append({
            "id": vid,
            "title": clean_title(it["title"]),
            "section": sec,
            "durationSec": int(it["durationSec"]),
            "duration": format_duration(int(it["durationSec"])),
            "channel": it["channel"],
            "channelId": it["channelId"],
            "channelTier": it.get("channelTier", "primary"),
            "thumbnail": it["thumbnail"],
            "officialAudioUrl": it.get("officialAudioUrl"),
        })

    final_items = []
    for sec_obj in SECTIONS:
        sid = sec_obj["id"]
        arr = grouped[sid]
        arr.sort(key=priority_score)
        picked = arr[:SECTION_CAPS[sid]]
        for item in picked:
            item.pop("channelTier", None)
            final_items.append(item)

    # Choose 4 iconic starter daily-list IDs (Guru Puja, Guru Stotram/Paduka, Om Namah Shivaya, Guided Meditation)
    def first_in(sid, kw=None):
        for it in final_items:
            if it["section"] == sid and (kw is None or kw in it["title"].lower()):
                return it["id"]
        for it in final_items:
            if it["section"] == sid:
                return it["id"]
        return None

    starter_daily = [
        x for x in [
            first_in("guru-puja", "bhanu"),
            first_in("guru-prayers", "guru stotram") or first_in("guru-prayers", "paduka"),
            first_in("chants", "om namah shivay"),
            first_in("guided-meditations", "panchakosha") or first_in("guided-meditations"),
        ] if x
    ]

    catalog = {
        "app": "Satsang",
        "version": 1,
        "updatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "count": len(final_items),
        "sections": SECTIONS,
        "officialChannels": OFFICIAL_CHANNELS,
        "starterDailyIds": starter_daily,
        "items": final_items,
    }

    os.makedirs(os.path.dirname(OUT_DATA), exist_ok=True)
    os.makedirs(os.path.dirname(OUT_WEB), exist_ok=True)
    for path in (OUT_DATA, OUT_WEB):
        with open(path, "w", encoding="utf-8") as f:
            json.dump(catalog, f, indent=2, ensure_ascii=False)

    print(f"Built catalog with {len(final_items)} verified official items!")
    for s in SECTIONS:
        c = sum(1 for it in final_items if it["section"] == s["id"])
        print(f"  {s['name']}: {c}")
    print("Starter daily list IDs:", starter_daily)


if __name__ == "__main__":
    main()
