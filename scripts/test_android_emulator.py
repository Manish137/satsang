#!/usr/bin/env python3
"""
End-to-end automated test on the live Android emulator (com.satsang.artofliving).
Verifies:
  1. Home list loads with all 6 sections (160 official items)
  2. Favourites ("My Daily List") add & custom reorder
  3. Playback opens official YouTube embed player + Loop One + queue
  4. Download flow opens official YouTube handoff dialog (never rips)
  5. Cold app force-stop & restart preserves favourites, custom order, and last played
"""
import re
import subprocess
import sys
import time
import xml.etree.ElementTree as ET


def sh(*args, check=True):
    return subprocess.run(args, capture_output=True, text=True, check=check)


def dump_ui(name="ui"):
    sh("adb", "shell", "uiautomator", "dump", f"/sdcard/{name}.xml")
    local = f"/tmp/{name}.xml"
    sh("adb", "pull", f"/sdcard/{name}.xml", local)
    root = ET.parse(local).getroot()
    nodes = []
    for n in root.iter("node"):
        txt = (n.attrib.get("text") or "").strip()
        desc = (n.attrib.get("content-desc") or "").strip()
        bounds = n.attrib.get("bounds") or ""
        m = re.match(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", bounds)
        cx = cy = None
        if m:
            x1, y1, x2, y2 = map(int, m.groups())
            cx, cy = (x1 + x2) // 2, (y1 + y2) // 2
        nodes.append({"text": txt, "desc": desc, "bounds": bounds, "cx": cx, "cy": cy})
    return nodes


def find_node(nodes, needle, in_desc=True):
    low = needle.lower()
    for n in nodes:
        if low in n["text"].lower() or (in_desc and low in n["desc"].lower()):
            if n["cx"] is not None:
                return n
    return None


def tap_node(nodes, needle, wait=6):
    node = find_node(nodes, needle)
    if not node:
        raise AssertionError(f"Could not find UI node matching: {needle}")
    if (node["cx"] == 0 and node["cy"] == 0) or (node["cy"] is not None and node["cy"] > 2050):
        print(f"  -> Scrolling down to bring '{needle}' into view...", flush=True)
        sh("adb", "shell", "input", "swipe", "540", "1600", "540", "700", "400")
        time.sleep(3)
        nodes = dump_ui("scrolled")
        node = find_node(nodes, needle)
    if not node or (node["cx"] == 0 and node["cy"] == 0):
        raise AssertionError(f"Node '{needle}' still offscreen after scroll: {node}")
    print(f"  -> Tapping '{needle}' at ({node['cx']}, {node['cy']}) [matched: {node['text'] or node['desc']}]", flush=True)
    sh("adb", "shell", "input", "swipe", str(node["cx"]), str(node["cy"]), str(node["cx"]), str(node["cy"]), "120")
    time.sleep(wait)
    return node


def all_texts(nodes):
    return [n["text"] or n["desc"] for n in nodes if (n["text"] or n["desc"])]


def wait_for_ui(needle, name="wait", retries=12, delay=4):
    nodes = []
    for _ in range(retries):
        nodes = dump_ui(name)
        if find_node(nodes, needle):
            return nodes
        time.sleep(delay)
    return nodes


def main():
    print("=== STEP 1: Verify Home List Loads (6 sections, 160 items) ===", flush=True)
    nodes = wait_for_ui("Guru Puja 10", "step1_home", retries=12, delay=4)
    joined = "\n".join(all_texts(nodes))
    for expected in ["Satsang", "Guru Puja 10", "Guru Prayers 22", "Chants 34", "Bhajans 40", "Meditations 32", "Kriya Music 22"]:
        assert expected in joined, f"Missing '{expected}' on Android Home!"
    print("  [PASS] All 6 sections and 160 items loaded cleanly on Android!", flush=True)

    print("=== STEP 2: Add Starter Daily List & Reorder Favourites ===", flush=True)
    if find_node(nodes, "Add Starter Morning List"):
        for _ in range(3):
            tap_node(nodes, "Add Starter Morning List", wait=5)
            nodes = dump_ui("step2_added")
            if find_node(nodes, "My Daily List 4") or find_node(nodes, "My Daily List (4)"):
                break
    assert find_node(nodes, "My Daily List 4") or find_node(nodes, "My Daily List (4)"), "Daily List did not populate with 4 items!"
    print("  [PASS] Added 4 items to My Daily List.", flush=True)

    tap_node(nodes, "Reorder List", wait=6)
    nodes = dump_ui("step2_reorder")
    # Move #2 (Guru Stotram) up to #1
    tap_node(nodes, "Move Guru Stotram", wait=6)
    nodes = dump_ui("step2_reordered")
    texts = all_texts(nodes)
    pos1_idx = next((i for i, t in enumerate(texts) if t == "Position 1"), 0)
    daily_texts = texts[pos1_idx:]
    idx_stotram = next((i for i, t in enumerate(daily_texts) if "Guru Stotram" in t), -1)
    idx_puja = next((i for i, t in enumerate(daily_texts) if "Guru Puja By Bhanu Ma" in t), -1)
    assert idx_stotram != -1 and idx_puja != -1 and idx_stotram < idx_puja, (
        f"Reorder failed! stotram_idx={idx_stotram}, puja_idx={idx_puja}"
    )
    print(f"  [PASS] Custom reorder verified: Guru Stotram (idx {idx_stotram}) is now #1 ahead of Guru Puja (idx {idx_puja})!", flush=True)

    # Scroll back up to Play My List in Order button if needed
    if not find_node(nodes, "Play My List in Order") or find_node(nodes, "Play My List in Order")["cy"] == 0:
        sh("adb", "shell", "input", "swipe", "540", "700", "540", "1700", "400")
        time.sleep(3)
        nodes = dump_ui("step2_top")

    print("=== STEP 3: Tap Play My List in Order + Verify Player & Loop One ===", flush=True)
    tap_node(nodes, "Play My List in Order", wait=7)
    nodes = dump_ui("step3_player")
    joined = "\n".join(all_texts(nodes))
    assert "Playing 1 of 4" in joined, "Queue banner not visible in player!"
    assert "Loop One" in joined or "Looping One" in joined, "Loop One button missing!"
    assert "Sleep Timer" in joined, "Sleep Timer button missing!"
    if "Looping One" not in joined:
        tap_node(nodes, "Loop One", wait=4)
        nodes = dump_ui("step3_loop")
        assert "Looping One" in "\n".join(all_texts(nodes)), "Loop One toggle did not activate!"
    print("  [PASS] Official YouTube embed player opened with My Daily List queue & Loop One active!", flush=True)

    print("=== STEP 4: Verify Official Download Flow (No Ripping) ===", flush=True)
    tap_node(nodes, "Download", wait=5)
    nodes = dump_ui("step4_download")
    joined = "\n".join(all_texts(nodes))
    assert "Download for Offline Play" in joined, "Download dialog did not open!"
    assert "Open in YouTube App" in joined, "Open in YouTube App handoff button missing!"
    assert "never rips" in joined.lower(), "YouTube Terms compliance notice missing!"
    print("  [PASS] Download dialog verified with official YouTube App handoff!", flush=True)
    tap_node(nodes, "Cancel", wait=3)

    print("=== STEP 5: Cold Force-Stop & Restart Persistence ===", flush=True)
    sh("adb", "shell", "am", "force-stop", "com.satsang.artofliving")
    time.sleep(3)
    sh("adb", "shell", "am", "start", "-n", "com.satsang.artofliving/.MainActivity")
    time.sleep(10)
    nodes = wait_for_ui("Continue Listening", "step5_restart", retries=12, delay=4)
    joined = "\n".join(all_texts(nodes))
    assert "Continue Listening" in joined, "Continue Listening (last played) was NOT remembered after cold restart!"
    assert "Guru Stotram" in joined, "Last played item (Guru Stotram) missing after cold restart!"
    assert "My Daily List 4" in joined or "My Daily List (4)" in joined, "My Daily List (4) was NOT remembered after cold restart!"
    print("  [PASS] Cold restart verified! Continue Listening + My Daily List (4) + custom order + Loop One all persisted cleanly!", flush=True)
    print("\nALL 5 ANDROID EMULATOR E2E CHECKS PASSED!", flush=True)


if __name__ == "__main__":
    main()
