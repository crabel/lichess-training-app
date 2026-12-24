"""Wählt die mitgelieferten Extra-Sets aus der Lichess-Puzzle-Datenbank → public/extras.json

Aufruf im Ordner app/:  npm run extras
Deterministisch (hash-basiert), ohne Aufgaben des Wochenplans und bereits gelöste Aufgaben.
"""
from __future__ import annotations

import csv
import hashlib
import json
import sys
from pathlib import Path

import chess

APP = Path(__file__).resolve().parent.parent
ROOT = APP.parent
STAGES = [(1700, 1849), (1850, 1999), (2000, 2099), (2100, 2200)]
PER_STAGE = 10


def first_move(row: dict) -> tuple[chess.Board, chess.Move]:
    moves = row["Moves"].split()
    board = chess.Board(row["FEN"])
    board.push_uci(moves[0])
    return board, chess.Move.from_uci(moves[1])


def quiet(board: chess.Board, move: chess.Move) -> bool:
    return not (board.gives_check(move) or board.is_capture(move) or move.promotion)


def is_king(board: chess.Board, move: chess.Move) -> bool:
    return board.piece_type_at(move.from_square) == chess.KING


# Gruppe → (Vorfilter über Themen, Prüfung am Brett, Anzahl je Stufe)
SETS = [
    {"id": "X-stille-zuege", "title": "Stille Züge", "note": "Der erste Zug ist weder Schach noch Schlagen. Suche den ruhigen Zug mit der stärksten Drohung.",
     "groups": [(lambda t: "quietMove" in t and "endgame" not in t, lambda b, m: quiet(b, m) and not b.is_check(), 10)]},
    {"id": "X-endspiele", "title": "Endspiele", "note": "Königswege, Freibauern und Leichtfiguren. Prüfe alle Königszüge einzeln.",
     "groups": [
         (lambda t: "endgame" in t, lambda b, m: is_king(b, m) and quiet(b, m) and not b.is_check(), 4),
         (lambda t: "endgame" in t and t & {"promotion", "advancedPawn"}, lambda b, m: not is_king(b, m), 4),
         (lambda t: bool(t & {"bishopEndgame", "knightEndgame"}), lambda b, m: not is_king(b, m) and quiet(b, m), 2)]},
]


def excluded_ids() -> set[str]:
    ids = {p["id"] for f in (ROOT / "sets").glob("W*/*.json") for p in json.loads(f.read_text(encoding="utf-8"))}
    activity = ROOT / "data" / "eigene_puzzle_activity.json"
    if activity.exists():
        ids |= {a["puzzle"]["id"] for a in json.loads(activity.read_text(encoding="utf-8"))}
    return ids


def main() -> None:
    used = excluded_ids()
    pools: dict[tuple[int, int, int], list[tuple[str, dict]]] = {}
    with (ROOT / "data" / "lichess_db_puzzle.csv").open(encoding="utf-8", newline="") as f:
        reader = csv.reader(f)
        cols = next(reader)
        c = {name: i for i, name in enumerate(cols)}
        for r in reader:
            rating = int(r[c["Rating"]])
            if not STAGES[0][0] <= rating <= STAGES[-1][1] or int(r[c["Popularity"]]) < 90 or int(r[c["NbPlays"]]) < 1000:
                continue
            themes = set(r[c["Themes"]].split())
            if "oneMove" in themes or r[0] in used:
                continue
            stage = next(i for i, (lo, hi) in enumerate(STAGES) if lo <= rating <= hi)
            for si, s in enumerate(SETS):
                for gi, (wanted, _, _) in enumerate(s["groups"]):
                    if wanted(themes):
                        pools.setdefault((si, stage, gi), []).append((hashlib.sha256(r[0].encode()).hexdigest(), dict(zip(cols, r))))

    extras = []
    for si, s in enumerate(SETS):
        sets = []
        for stage, (lo, hi) in enumerate(STAGES):
            chosen = []
            for gi, (_, fits, count) in enumerate(s["groups"]):
                got = 0
                for _, row in sorted(pools.get((si, stage, gi), []), key=lambda x: x[0]):
                    if got == count:
                        break
                    if row["PuzzleId"] in used or not fits(*first_move(row)):
                        continue
                    used.add(row["PuzzleId"])
                    chosen.append(row)
                    got += 1
                if got < count:
                    sys.exit(f"{s['title']} {lo}–{hi}, Gruppe {gi}: nur {got} von {count}")
            chosen.sort(key=lambda r: int(r["Rating"]))
            sets.append({"id": f"{s['id']}-{stage + 1}", "type": "puzzles", "day": 0, "title": f"Stufe {stage + 1}", "info": f"{lo}–{hi}",
                         "puzzles": [{"id": r["PuzzleId"], "fen": r["FEN"], "moves": r["Moves"].split(), "rating": int(r["Rating"])} for r in chosen]})
        sets.append({"id": f"{s['id']}-fehler", "type": "review", "day": 0, "title": "Fehler", "info": "im Erstversuch falsch gelöst",
                     "of": [x["id"] for x in sets]})
        extras.append({"format": "trainingsplan-extra", "bundled": True, "id": s["id"], "title": s["title"], "note": s["note"], "sets": sets})
    out = APP / "public" / "extras.json"
    out.write_text(json.dumps(extras, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(", ".join(f"{e['title']}: {sum(len(x.get('puzzles', [])) for x in e['sets'])}" for e in extras), "→", out)


if __name__ == "__main__":
    main()
