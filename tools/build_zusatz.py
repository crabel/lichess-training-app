"""Sucht Zusatzaufgaben zu den Wochenthemen → ../sets/Zusatz/puzzles.json   (npm run zusatz)

Frühere Themen kommen in Set 2 und 3 späterer Wochen wieder vor. Dafür reichen die Wochensets nicht.
Es gelten dieselben Regeln wie bei `generate` (Popularity ≥ 85, ≥ 500 Versuche, keine Einzüger, keine Doppelten).
"""
from __future__ import annotations

import csv
import hashlib
import heapq
import json
import sys

import chess

from build_lichess_extras import APP, ROOT, excluded_ids

sys.path.insert(0, str(ROOT / "tools"))
from lichess_training import BLOCKS, DATA_CSV, EXCLUDE_THEMES, TIERS, solver_moves_knight  # noqa: E402

COUNT = {"Mi": 3, "Do": 24}  # je Thema


def main() -> None:
    used = excluded_ids()
    extras = json.loads((APP / "public" / "extras.json").read_text(encoding="utf-8"))
    used |= {p["id"] for e in extras for s in e["sets"] for p in s.get("puzzles", [])}
    themes = [b for b in BLOCKS if b["any"]]
    tiers = [t for t in TIERS if t[1] in COUNT]
    low, high = min(t[2] for t in tiers), max(t[3] for t in tiers)
    heaps: dict[tuple[int, str], list] = {}
    with DATA_CSV.open(encoding="utf-8", newline="") as f:
        rows = csv.reader(f)
        c = {name: i for i, name in enumerate(next(rows))}
        for r in rows:
            rating = int(r[c["Rating"]])
            if not low <= rating <= high or int(r[c["Popularity"]]) < 85 or int(r[c["NbPlays"]]) < 500 or r[0] in used:
                continue
            tags = set(r[c["Themes"]].split())
            if tags & EXCLUDE_THEMES:
                continue
            tier, day = next((t[0], t[1]) for t in tiers if t[2] <= rating <= t[3])
            for b in themes:
                if not tags & b["any"]:
                    continue
                h = int(hashlib.sha256(f"zusatz:{b['week']}:{r[0]}".encode()).hexdigest()[:12], 16)
                item = (-h, r[0], {"id": r[0], "fen": r[c["FEN"]], "moves": r[c["Moves"]], "rating": rating,
                                   "themes": r[c["Themes"]], "tier": tier, "day": day, "theme": b["week"]})
                heap = heaps.setdefault((b["week"], day), [])
                (heapq.heappush if len(heap) < 400 else heapq.heappushpop)(heap, item)

    out = []
    for b in themes:
        for day, count in COUNT.items():
            picks = []
            for _, pid, p in sorted(heaps[b["week"], day], key=lambda x: -x[0]):
                if len(picks) == count:
                    break
                if pid in used or ("knight" in b and solver_moves_knight(p["fen"], p["moves"].split()) != b["knight"]):
                    continue
                used.add(pid)
                picks.append({**p, "nr": len(picks) + 1})
            if len(picks) < count:
                sys.exit(f"{b['name']} {day}: nur {len(picks)} von {count}")
            out += picks
    target = ROOT / "sets" / "Zusatz" / "puzzles.json"
    target.parent.mkdir(exist_ok=True)
    target.write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(out)} Zusatzaufgaben → {target}")


if __name__ == "__main__":
    main()
