#!/usr/bin/env python3
"""
Satsang Catalog Verifier (Zero API Key Required).

Verifies every item in data/catalog.json is:
  1. Online and embeddable (YouTube oEmbed HTTP 200)
  2. Playable in embed (YouTube /embed/<id> without ERROR/UNPLAYABLE/LOGIN_REQUIRED)
  3. Has a live HTTP 200 thumbnail on i.ytimg.com

Usage:
  python3 scripts/verify_catalog.py          # Verify all items and exit non-zero on failure
  python3 scripts/verify_catalog.py --prune  # Remove broken items and sync web/docs copies
"""
import argparse
import concurrent.futures
import json
import os
import re
import sys
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA_CATALOG = os.path.join(ROOT, "data", "catalog.json")
WEB_CATALOG = os.path.join(ROOT, "web", "data", "catalog.json")
DOCS_CATALOG = os.path.join(ROOT, "docs", "data", "catalog.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
    "Accept-Language": "en-US,en;q=0.9",
}


def verify_one(item):
    vid = item["id"]
    try:
        req = urllib.request.Request(
            f"https://www.youtube.com/oembed?url=https://www.youtube.com/watch?v={vid}&format=json",
            headers=HEADERS,
        )
        with urllib.request.urlopen(req, timeout=12) as resp:
            if resp.status != 200:
                return (vid, False, f"oEmbed HTTP {resp.status}")
            json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        return (vid, False, f"oEmbed failed: {exc}")

    try:
        req2 = urllib.request.Request(
            f"https://www.youtube.com/embed/{vid}",
            headers={**HEADERS, "Referer": "https://manish137.github.io/"},
        )
        with urllib.request.urlopen(req2, timeout=12) as resp2:
            ehtml = resp2.read().decode("utf-8", errors="ignore")
        for bad in ('"status":"ERROR"', '"status":"UNPLAYABLE"', '"status":"LOGIN_REQUIRED"', "Video unavailable"):
            if bad in ehtml or bad.replace('"', '\\"') in ehtml:
                return (vid, False, f"embed reports {bad}")
    except Exception as exc:
        return (vid, False, f"embed check failed: {exc}")

    try:
        treq = urllib.request.Request(item["thumbnail"], method="HEAD", headers=HEADERS)
        with urllib.request.urlopen(treq, timeout=8) as tresp:
            if tresp.status != 200:
                return (vid, False, f"thumbnail HTTP {tresp.status}")
    except Exception as exc:
        return (vid, False, f"thumbnail failed: {exc}")

    return (vid, True, "OK")


def main():
    parser = argparse.ArgumentParser(description="Verify all Satsang catalog links play cleanly.")
    parser.add_argument("--prune", action="store_true", help="Remove any broken links and sync catalog files")
    args = parser.parse_args()

    with open(DATA_CATALOG, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    items = catalog["items"]
    print(f"Verifying {len(items)} items in Satsang catalog...", flush=True)
    bad = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as ex:
        for vid, ok, reason in ex.map(verify_one, items):
            if not ok:
                bad.append((vid, reason))
                print(f"  [FAIL] {vid}: {reason}", flush=True)

    passed = len(items) - len(bad)
    print(f"Verification complete: {passed}/{len(items)} playable & embeddable.", flush=True)

    if bad and args.prune:
        bad_ids = {v for v, _ in bad}
        catalog["items"] = [it for it in items if it["id"] not in bad_ids]
        catalog["count"] = len(catalog["items"])
        catalog["updatedAt"] = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        for path in (DATA_CATALOG, WEB_CATALOG, DOCS_CATALOG):
            if os.path.isdir(os.path.dirname(path)):
                with open(path, "w", encoding="utf-8") as f:
                    json.dump(catalog, f, indent=2, ensure_ascii=False)
        print(f"Pruned {len(bad_ids)} broken items. {catalog['count']} items remain.", flush=True)
        return 0

    return 0 if not bad else 1


if __name__ == "__main__":
    sys.exit(main())
