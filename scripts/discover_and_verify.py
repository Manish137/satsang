#!/usr/bin/env python3
"""
Discover and verify 100+ official Art of Living / Gurudev Sri Sri Ravi Shankar
YouTube uploads across the 6 Satsang sections.

Verification per item (zero API key required):
  1. Official Art of Living / Gurudev / AOL Music / AOL faculty channel allowlist
  2. YouTube oEmbed HTTP 200 (confirms video is public, online, and embeddable)
  3. YouTube /embed/<id> live check (confirms no ERROR/UNPLAYABLE/LOGIN_REQUIRED
     and extracts exact duration in seconds)
  4. Thumbnail HTTP 200 check on i.ytimg.com/vi/<id>/hqdefault.jpg
"""
import concurrent.futures
import json
import os
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}

OFFICIAL_CHANNELS = {
    "UCvtVGPJsz1AST42hcgPMMqA": {
        "name": "The Art of Living",
        "handle": "@artofliving-official",
        "tier": "primary",
    },
    "UC4qz5w2M-Xmju7WC9ynqRtw": {
        "name": "Gurudev Sri Sri Ravi Shankar",
        "handle": "@gurudev",
        "tier": "primary",
    },
    "UCbB-ZFJDnWCndDepuoa9_HQ": {
        "name": "Meditations By Gurudev",
        "handle": "@MeditationsByGurudev",
        "tier": "primary",
    },
    "UCEPBMXjF3_tRtYsLrIxcvEQ": {
        "name": "The Art of Living Music",
        "handle": "@TheArtofLivingMusic",
        "tier": "primary",
    },
    "UCSaDoNtBHgipVbOvSaML8tw": {
        "name": "Rishi Nityapragya",
        "handle": "@RishiNityapragya",
        "tier": "official_faculty",
    },
    "UCEQ43IqEqj_5LAWwmYUEvTQ": {
        "name": "Bhanumathi Narasimhan",
        "handle": "@bhanumathinarasimhan",
        "tier": "official_faculty",
    },
    "UCiZncMshDjwkPr3c7C8Uh9Q": {
        "name": "Vikram Hazra",
        "handle": "@VikramHazra",
        "tier": "official_artist",
    },
    "UCwW_Hz4g5b2jyIJ2wQLXXvw": {
        "name": "Chitra Roy",
        "handle": "@ChitraRoy",
        "tier": "official_artist",
    },
}

# Match oEmbed author_name (lowercased) or author_url handle to canonical official channel ID
OFFICIAL_AUTHOR_MAP = {
    "the art of living": "UCvtVGPJsz1AST42hcgPMMqA",
    "gurudev sri sri ravi shankar": "UC4qz5w2M-Xmju7WC9ynqRtw",
    "sri sri ravi shankar": "UC4qz5w2M-Xmju7WC9ynqRtw",
    "meditations by gurudev": "UCbB-ZFJDnWCndDepuoa9_HQ",
    "the art of living music": "UCEPBMXjF3_tRtYsLrIxcvEQ",
    "art of living music": "UCEPBMXjF3_tRtYsLrIxcvEQ",
    "theartoflivingmusic": "UCEPBMXjF3_tRtYsLrIxcvEQ",
    "rishi nityapragya": "UCSaDoNtBHgipVbOvSaML8tw",
    "bhanumathi narasimhan": "UCEQ43IqEqj_5LAWwmYUEvTQ",
    "vikram hazra": "UCiZncMshDjwkPr3c7C8Uh9Q",
    "chitra roy": "UCwW_Hz4g5b2jyIJ2wQLXXvw",
}

OFFICIAL_HANDLE_MAP = {
    "@artofliving-official": "UCvtVGPJsz1AST42hcgPMMqA",
    "@artofliving": "UCvtVGPJsz1AST42hcgPMMqA",
    "@gurudev": "UC4qz5w2M-Xmju7WC9ynqRtw",
    "@meditationsbygurudev": "UCbB-ZFJDnWCndDepuoa9_HQ",
    "@theartoflivingmusic": "UCEPBMXjF3_tRtYsLrIxcvEQ",
    "@rishinityapragya": "UCSaDoNtBHgipVbOvSaML8tw",
    "@bhanumathinarasimhan": "UCEQ43IqEqj_5LAWwmYUEvTQ",
    "@vikramhazra": "UCiZncMshDjwkPr3c7C8Uh9Q",
    "@chitraroy": "UCwW_Hz4g5b2jyIJ2wQLXXvw",
}

CHANNEL_SEARCH_QUERIES = [
    # Guru Puja
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru puja"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru puja"),
    ("UCEQ43IqEqj_5LAWwmYUEvTQ", "guru puja"),
    ("UCSaDoNtBHgipVbOvSaML8tw", "guru puja"),
    ("UC4qz5w2M-Xmju7WC9ynqRtw", "guru puja"),
    # Guru Prayers
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru stotram"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru paduka"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru ashtakam"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru gita"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "guru bhajan"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru stotram"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru paduka"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru ashtakam"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru gita"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "guru"),
    ("UCEQ43IqEqj_5LAWwmYUEvTQ", "guru"),
    ("UCSaDoNtBHgipVbOvSaML8tw", "guru"),
    # Om Namah Shivaya & Chants
    ("UCvtVGPJsz1AST42hcgPMMqA", "om namah shivaya"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "chant"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "mantra"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "stotram"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "om namah shivaya"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "chant"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "ashtakam"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "mantra"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "stotram"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "chant"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "om"),
    ("UCEQ43IqEqj_5LAWwmYUEvTQ", "chant"),
    ("UCEQ43IqEqj_5LAWwmYUEvTQ", "stotram"),
    ("UCEQ43IqEqj_5LAWwmYUEvTQ", "sahasranamam"),
    # Satsang Bhajans
    ("UCvtVGPJsz1AST42hcgPMMqA", "bhajan"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "satsang"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "bhajan"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "krishna"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "shiva"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "devi"),
    ("UCSaDoNtBHgipVbOvSaML8tw", "bhajan"),
    ("UCSaDoNtBHgipVbOvSaML8tw", "satsang"),
    ("UCiZncMshDjwkPr3c7C8Uh9Q", "bhajan"),
    ("UCwW_Hz4g5b2jyIJ2wQLXXvw", "bhajan"),
    ("UC4qz5w2M-Xmju7WC9ynqRtw", "bhajan"),
    # Guided Meditations
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "guided meditation"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "meditation"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "sleep"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "morning"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "panchakosha"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "guided meditation"),
    # Sudarshan Kriya-Friendly Music / Instrumental / Flute / Relaxing
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "instrumental"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "flute"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "meditation music"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "relaxing"),
    ("UCEPBMXjF3_tRtYsLrIxcvEQ", "sitar"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "instrumental"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "flute"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "relaxing music"),
    ("UCvtVGPJsz1AST42hcgPMMqA", "meditation music"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "music"),
    ("UCbB-ZFJDnWCndDepuoa9_HQ", "flute"),
    ("UCiZncMshDjwkPr3c7C8Uh9Q", "instrumental"),
]

GLOBAL_SEARCH_QUERIES = [
    "The Art of Living Guru Puja",
    "The Art of Living Guru Stotram",
    "The Art of Living Guru Paduka Stotram",
    "The Art of Living Guru Ashtakam",
    "The Art of Living Guru Gita",
    "The Art of Living Music instrumental flute",
    "The Art of Living Music meditation music",
    "The Art of Living Om Namah Shivaya Gurudev",
    "Bhanumathi Narasimhan Guru Stotram Paduka",
    "Rishi Nityapragya Guru Puja",
]

SEED_IDS = [
    "SbUy3mXNrzI", "VyS-bTVmDho", "WbuQxqVhr-8", "cTyGbmXn78w", "lBQRqUpklP8",
    "6bGlFwNfRGg", "E8Q4zspMVE4", "NEPzjZt2EGU", "TQVbZIfe7Dg", "_1Ob08vLQBg",
    "86kEEszLdeQ", "DjTuAAkeVoI", "ElKyejmQG_k", "WXiChZZrSyk", "_2LhUDNhk0A",
    "o_cMw8q_A70", "TDFSdmk3VBM", "1IaVemJ9B8o", "5x64niD94rE", "O2fzXZruGD0",
    "viJDXGvS_Yw", "YTK2B3IgsKs", "9kyJuH37s4E", "vO6c442TPEE", "M9YQQmXvdrc",
    "HpVf0f36KVQ", "gwQ7uPPWKx4", "UA0Cg2eO3G4", "KlQm4KK-z_s", "4Rtaw8gbpiM",
    "hkc4kG8HJ8M", "ziYudkvd4Ko", "UUgIXWWxLLY", "s2-bcZKXXXk", "oEYz7L7_Unk",
    "aGnIDkJtyM8", "yO9C-9IIbZU",
]


def fetch_text(url, extra_headers=None, timeout=12):
    hdrs = dict(HEADERS)
    if extra_headers:
        hdrs.update(extra_headers)
    req = urllib.request.Request(url, headers=hdrs)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", "ignore")


def parse_duration_text(txt):
    """Parse '12:34' or '1:05:22' into seconds."""
    if not txt:
        return None
    parts = [p for p in txt.strip().split(":") if p.isdigit()]
    if len(parts) == 2:
        return int(parts[0]) * 60 + int(parts[1])
    if len(parts) == 3:
        return int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
    return None


def extract_renderers(html):
    """Extract {videoId: {title, durationSec}} directly from ytInitialData."""
    out = {}
    # Find ytInitialData JSON
    m = re.search(r"var ytInitialData\s*=\s*(\{)", html)
    if not m:
        m = re.search(r"ytInitialData\s*=\s*(\{)", html)
    if m:
        try:
            data, _ = json.JSONDecoder().raw_decode(html[m.start(1):])
            stack = [data]
            while stack:
                node = stack.pop()
                if isinstance(node, dict):
                    if "videoRenderer" in node and isinstance(node["videoRenderer"], dict):
                        vr = node["videoRenderer"]
                        vid = vr.get("videoId")
                        if vid and len(vid) == 11:
                            title_runs = vr.get("title", {}).get("runs") or []
                            title = "".join(r.get("text", "") for r in title_runs) or vr.get("title", {}).get("simpleText", "")
                            dur_txt = vr.get("lengthText", {}).get("simpleText", "")
                            dur = parse_duration_text(dur_txt)
                            if vid not in out:
                                out[vid] = {"title": title.strip(), "durationSec": dur}
                    for v in node.values():
                        if isinstance(v, (dict, list)):
                            stack.append(v)
                elif isinstance(node, list):
                    for v in node:
                        if isinstance(v, (dict, list)):
                            stack.append(v)
        except Exception:
            pass
    # Fallback regex for any IDs missed
    for vid in re.findall(r'"videoId":"([a-zA-Z0-9_-]{11})"', html)[:25]:
        if vid not in out:
            out[vid] = {"title": "", "durationSec": None}
    return out


def discover_channel_videos(cid):
    try:
        html = fetch_text(f"https://www.youtube.com/channel/{cid}/videos")
        return extract_renderers(html)
    except Exception:
        return {}


def discover_channel_search(cid, query):
    q = urllib.parse.quote_plus(query)
    try:
        html = fetch_text(f"https://www.youtube.com/channel/{cid}/search?query={q}")
        return extract_renderers(html)
    except Exception:
        return {}


def discover_global_search(query):
    q = urllib.parse.quote_plus(query)
    try:
        html = fetch_text(f"https://www.youtube.com/results?search_query={q}")
        return extract_renderers(html)
    except Exception:
        return {}


def resolve_official_channel(author_name, author_url):
    an = (author_name or "").strip().lower()
    if an in OFFICIAL_AUTHOR_MAP:
        return OFFICIAL_AUTHOR_MAP[an]
    au = (author_url or "").strip().lower()
    for handle, cid in OFFICIAL_HANDLE_MAP.items():
        if handle in au:
            return cid
    for cid in OFFICIAL_CHANNELS:
        if cid.lower() in au:
            return cid
    return None


def classify_section(title, channel_id):
    t = title.lower()

    # Reject non-audio/non-devotional content (talks, promos, shorts, Q&A, news)
    reject_phrases = [
        "#shorts", "shorts", "promo", "teaser", "trailer", "register now",
        "press conference", "interview", "podcast", "q&a", "news", "breaking",
        "episode", "speech", "address", "world culture festival invitation",
        "announcement", "recipe", "cooking", "health tip", "yoga asana",
        "how to ", "why do ", "why should ", "what is ", "secret of ",
        "wisdom talk", "knowledge talk", "discourse", "satsang talk",
        "behind the scenes", "making of", "documentary", "vlog", "reel",
        "happy new year", "independence day", "republic day", "vote",
        "question and answer", "ask gurudev", "gurudev answers", "message on",
        "message for", "significance of", "benefits of", "importance of",
        "story of", "meaning of", "explained",
    ]
    if any(w in t for w in reject_phrases):
        # Allow if clearly a guided meditation or chant/bhajan despite words like "how to"
        if not any(ok in t for ok in ["guided meditation", "guru puja", "stotram", "ashtakam", "bhajan", "chant", "mantra", "instrumental", "flute"]):
            return None

    # 1. Guru Puja
    if any(k in t for k in ["guru puja", "gurupuja", "guru pooja", "gurupooja"]):
        return "guru-puja"

    # 2. Guru Prayers (Guru Stotram, Guru Paduka Stotram, Guru Ashtakam, Guru Gita, Guru Vandana, Guru Gayatri, Guru chants/prayers)
    if any(k in t for k in [
        "guru stotram", "gurustotram", "guru paduka", "gurupaduka",
        "guru ashtakam", "guruashtakam", "guru gita", "gurugita",
        "guru vandana", "guru gayatri", "guru brahma", "guru mantra",
        "guru kavach", "shri guru", "sri guru", "guru charan", "guru om",
        "guru meri puja", "guru meri pooja", "guru govind", "guru bin",
        "sachidanand guru", "guru kripa", "guru mahima", "namo guru",
        "guru stuti", "guru bhajan", "sadguru", "satguru", "jai guru",
        "jay guru", "gurudev bhajan", "guru purnima", "mere guru", "pyare guru",
        "tuma bin", "gurudev",
    ]):
        # Avoid classifying plain Gurudev guided meditations as Guru Prayers!
        if "guided meditation" in t or "meditation" in t and "bhajan" not in t and "stotram" not in t and "ashtakam" not in t and "paduka" not in t and "gita" not in t:
            pass
        elif any(k in t for k in [
            "guru stotram", "gurustotram", "guru paduka", "gurupaduka",
            "guru ashtakam", "guruashtakam", "guru gita", "gurugita",
            "guru vandana", "guru gayatri", "guru brahma", "guru mantra",
            "guru kavach", "guru om", "guru meri", "sachidanand guru",
            "guru charan", "guru kripa", "guru bhajan", "sadguru", "satguru",
            "jai guru", "jay guru", "guru stuti", "guru mahima", "sri guru", "shri guru",
            "guru purnima", "guru govind",
        ]):
            return "guru-prayers"

    # 3. Sudarshan Kriya-Friendly Music (calm instrumental, flute, sitar, santoor, tanpura, soothing meditation music)
    if any(k in t for k in [
        "instrumental", "flute", "bansuri", "sitar", "santoor", "veena", "tanpura",
        "meditation music", "relaxing music", "soothing music", "calming music",
        "ambient", "healing music", "peaceful music", "raga", "raag",
        "dissolve", "bamboo flute", "yoga music", "music for meditation",
        "music for relaxation", "sleep music", "deep sleep music", "stress relief music",
        "calm music", "background music", "tranquil", "piano", "violin", "harp",
        "sarod", "soothing", "relaxation music", "peaceful instrumental",
        "serene", "pure music", "nature sounds", "healing sounds",
    ]) and "guided meditation" not in t and "bhajan" not in t:
        return "sky-music"

    # 4. Guided Meditations
    if channel_id == "UCbB-ZFJDnWCndDepuoa9_HQ":
        if any(k in t for k in ["chant", "mantra", "om namah", "gayatri", "mahamrityunjaya", "stotram", "ashtakam", "chalisa"]) and "meditation" not in t:
            return "chants"
        if any(k in t for k in ["music", "flute", "instrumental"]) and "guided" not in t and "meditation with" not in t:
            return "sky-music"
        if any(k in t for k in [
            "meditation", "guided", "relax", "sleep", "peace", "aura",
            "panchakosha", "chakra", "breath", "silence", "calm", "stress",
            "anxiety", "healing", "gratitude", "morning", "evening", "full moon",
            "slow down", "bliss", "joy", "energy", "focus", "harmon", "let go",
            "inner", "rejuvenat", "destress", "de-stress", "rest", "tranquil",
            "mindful", "hollow", "empty", "stillness", "ram meditation", "om meditation",
        ]):
            return "guided-meditations"
    if any(k in t for k in [
        "guided meditation", "meditation with gurudev", "meditation by gurudev",
        "panchakosha", "aura meditation", "chakra meditation", "yoga nidra",
        "hollow and empty", "transforming emotions", "breath of relaxation",
        "noon meditation", "morning meditation", "sleep meditation",
    ]):
        return "guided-meditations"

    # 5. Om Namah Shivaya & Chants
    if any(k in t for k in [
        "om namah shivay", "om namah shivaya", "chant", "mantra", "stotram",
        "ashtakam", "sahasranam", "chalisa", "gayatri", "mahamrityunjaya",
        "rudram", "rudra", "kavach", "tandava", "kalabhairav", "lalitha",
        "shiva om", "so hum", "soham", "shanti mantra", "aum", "omkar",
        "atharvashirsha", "stuti", "aarti", "arti", "nirvana shatakam",
        "shatakam", "mahishasura", "suktam", "panchakshara", "lingashtakam",
        "bilvashtakam", "vedic", "sloka", "shloka", "om mani", "om chanting",
        "calm your mind with om", "108 times", "108 chants", "powerful mantra",
        "sacred chant", "navagraha", "aditya hridayam", "vishnu sahasranam",
        "durga saptashati", "narayana suktam", "purusha suktam",
    ]):
        return "chants"

    # 6. Satsang Bhajans
    if any(k in t for k in [
        "bhajan", "satsang", "radhe", "krishna", "govind", "govinda", "gopala",
        "gopal", "hari", "narayan", "narayana", "shiva", "shambo", "shambho",
        "bhole", "mahadev", "devi", "durga", "amba", "ambe", "mata", "kali",
        "ram ", "ram|", "rama", "sita", "hanuman", "ganesha", "ganesh", "ganapati",
        "vitthal", "panduranga", "alakh niranjan", "achutam", "achyutam",
        "keshavam", "madhava", "mukunda", "bhakti", "devotional", "kirtan",
        "jai ", "jaya ", "bhanu", "rishi nityapragya", "vikram hazra",
        "chitra roy", "art of living music", "shivoham", "shankar", "radha",
        "murlidhar", "madhusudana", "he govind", "raghupati", "jai jagadambe",
        "aadi me hu", "har pal anand", "mera aapki kripa",
    ]):
        return "satsang-bhajans"

    if channel_id in ("UCEPBMXjF3_tRtYsLrIxcvEQ", "UCiZncMshDjwkPr3c7C8Uh9Q", "UCwW_Hz4g5b2jyIJ2wQLXXvw"):
        return "satsang-bhajans"

    return None


def verify_item(args):
    vid, hint = args
    # 1. oEmbed check (confirms public, online, embeddable, AND official author!)
    try:
        oe_txt = fetch_text(
            f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json",
            timeout=10,
        )
        oe = json.loads(oe_txt)
    except Exception:
        return None

    author_name = oe.get("author_name", "")
    author_url = oe.get("author_url", "")
    cid = resolve_official_channel(author_name, author_url)
    if not cid:
        return None

    title = (oe.get("title") or hint.get("title") or "").strip()
    if not title:
        return None

    section = classify_section(title, cid)
    if not section:
        return None

    # 2. /embed/<vid> playability & duration check
    dur = hint.get("durationSec")
    try:
        ehtml = fetch_text(
            f"https://www.youtube.com/embed/{vid}",
            extra_headers={"Referer": "https://manish137.github.io/"},
            timeout=10,
        )
        for bad in ('"status":"ERROR"', '"status":"UNPLAYABLE"', '"status":"LOGIN_REQUIRED"', "Video unavailable"):
            if bad in ehtml or bad.replace('"', '\\"') in ehtml:
                return None
        m_dur = re.search(r'videoDurationSeconds\\?":\s*\\?"?(\d+)', ehtml)
        if m_dur:
            dur = int(m_dur.group(1))
    except Exception:
        return None

    if not dur or dur < 75 or dur > 7200:
        return None

    # 3. Thumbnail HTTP 200 check
    thumb = f"https://i.ytimg.com/vi/{vid}/hqdefault.jpg"
    try:
        treq = urllib.request.Request(thumb, method="HEAD", headers=HEADERS)
        with urllib.request.urlopen(treq, timeout=8) as tresp:
            if tresp.status != 200:
                return None
    except Exception:
        return None

    ch = OFFICIAL_CHANNELS[cid]
    return {
        "id": vid,
        "title": title,
        "section": section,
        "durationSec": dur,
        "channel": ch["name"],
        "channelId": cid,
        "channelTier": ch["tier"],
        "thumbnail": thumb,
        "officialAudioUrl": None,
    }


def main():
    print("Step 1: Discovering videos from official Art of Living channels...", flush=True)
    candidates = {}

    def merge(d):
        for vid, info in d.items():
            if vid not in candidates:
                candidates[vid] = info
            else:
                if not candidates[vid].get("title") and info.get("title"):
                    candidates[vid]["title"] = info["title"]
                if not candidates[vid].get("durationSec") and info.get("durationSec"):
                    candidates[vid]["durationSec"] = info["durationSec"]

    for vid in SEED_IDS:
        candidates[vid] = {"title": "", "durationSec": None}

    with concurrent.futures.ThreadPoolExecutor(max_workers=8) as ex:
        futs = []
        for cid in OFFICIAL_CHANNELS:
            futs.append(ex.submit(discover_channel_videos, cid))
        for cid, q in CHANNEL_SEARCH_QUERIES:
            futs.append(ex.submit(discover_channel_search, cid, q))
        for q in GLOBAL_SEARCH_QUERIES:
            futs.append(ex.submit(discover_global_search, q))
        for f in concurrent.futures.as_completed(futs):
            merge(f.result())

    print(f"Discovered {len(candidates)} unique candidates. Verifying via oEmbed + /embed/ + thumbnail...", flush=True)

    verified = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for res in ex.map(verify_item, list(candidates.items())):
            if res is not None:
                verified.append(res)

    print(f"Verified {len(verified)} official, playable, embeddable items!", flush=True)
    counts = {}
    for item in verified:
        counts[item["section"]] = counts.get(item["section"], 0) + 1
    print("Section counts:", json.dumps(counts, indent=2), flush=True)

    os.makedirs("/home/antigravity/satsang/data", exist_ok=True)
    out_path = "/home/antigravity/satsang/data/discovered_raw.json"
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(verified, f, indent=2, ensure_ascii=False)
    print(f"Saved to {out_path}", flush=True)


if __name__ == "__main__":
    main()
