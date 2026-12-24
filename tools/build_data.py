"""Baut public/plan.json aus den Wochensets und Strategiepartien des Hauptprojekts.

Aufruf im Ordner app/:  npm run data
Übernommen wird nur, was die App braucht (keine Studienlinks, keine Personendaten).
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import chess
import chess.pgn

APP = Path(__file__).resolve().parent.parent
ROOT = APP.parent
sys.path.insert(0, str(ROOT / "tools"))
from lichess_training import BLOCK_BY_WEEK, STRUCTURES, load_set, load_strategy  # noqa: E402

# Tag (ab 0) innerhalb der Trainingswoche, entspricht Mo/Mi/Do im Trainingsplan
TACTICS = [("Mo", 0, "Einstieg", "2000–2199"), ("Mi", 2, "Tiefe", "2200–2399"), ("Do", 3, "Maximum", "2400–2599")]
REVIEW_WEEKS = {4, 8, 12}


def check_line(fen: str, moves: list[str]) -> None:
    board = chess.Board(fen)
    for uci in moves:
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise ValueError(f"illegaler Zug {uci} in {fen}")
        board.push(move)


def tactics_sets(week: int) -> list[dict]:
    puzzles = load_set(week)
    if not puzzles:
        sys.exit(f"Woche {week}: puzzles.json fehlt.")
    out = []
    for day, offset, title, rating in TACTICS:
        chosen = sorted((p for p in puzzles if p["day"] == day), key=lambda p: p["nr"])
        if not chosen:
            sys.exit(f"Woche {week}: keine Aufgaben für {day}.")
        items = []
        for p in chosen:
            moves = p["moves"].split()
            check_line(p["fen"], moves)
            items.append({"id": p["id"], "fen": p["fen"], "moves": moves, "rating": p["rating"]})
        out.append({"id": f"W{week:02d}-{day}", "type": "puzzles", "day": offset,
                    "title": title, "info": rating, "puzzles": items})
    return out


def strategy_set(cfg: dict, game: chess.pgn.Game) -> dict:
    week = cfg["week"]
    moves = [m.uci() for m in game.mainline_moves()]
    info = json.loads((ROOT / "strategie" / "strukturen.json").read_text(encoding="utf-8")).get(cfg["struct"], {})
    return {
        "id": f"W{week:02d}-Strategie", "type": "strategy", "day": 1,
        "title": "Strategie", "info": STRUCTURES[cfg["struct"]],
        "game": {
            "title": cfg["title"], "side": cfg["side"], "result": game.headers.get("Result", "*"),
            "fen": game.board().fen(), "moves": moves, "start": cfg["start_ply"],
            "turningPoints": [{"ply": w["ply"], "count": w.get("zuege", 1), "question": w["frage"],
                               "explanation": w["erklaerung"]} for w in cfg.get("wendepunkte", [])],
            "lesson": cfg.get("lehre", ""), "planWhite": cfg.get("plan_weiss", ""),
            "planBlack": cfg.get("plan_schwarz", ""), "why": cfg.get("warum", ""),
            "alternatives": cfg.get("alternativen", ""), "source": cfg.get("quelle", ""),
            "books": info.get("literatur", []), "videos": cfg.get("video") or info.get("video", []),
        },
    }


def last_set(week: int) -> dict:
    days = [t[0] for t in TACTICS]
    if week in REVIEW_WEEKS:
        weeks = range(week - 3, week + 1)
        return {"id": f"W{week:02d}-Review", "type": "review", "day": 6, "title": "Review",
                "info": f"Fehler aus Woche {weeks[0]}–{week}",
                "of": [f"W{w:02d}-{d}" for w in weeks for d in days]}
    return {"id": f"W{week:02d}-Wiederholung", "type": "repeat", "day": 6, "title": "Wiederholung",
            "info": "alle Aufgaben der Woche", "of": [f"W{week:02d}-{d}" for d in days]}


def main() -> None:
    strategy = {cfg["week"]: strategy_set(cfg, game) for cfg, game in load_strategy()}
    weeks = []
    for week, block in sorted(BLOCK_BY_WEEK.items()):
        sets = tactics_sets(week) + [strategy[week], last_set(week)]
        weeks.append({"week": week, "title": block["name"], "sets": sorted(sets, key=lambda s: s["day"])})
    ids = [p["id"] for w in weeks for s in w["sets"] for p in s.get("puzzles", [])]
    if len(ids) != len(set(ids)):
        sys.exit("Doppelte Aufgaben im Plan.")
    out = APP / "public" / "plan.json"
    out.write_text(json.dumps({"title": "Trainingsplan", "weeks": weeks}, ensure_ascii=False,
                              separators=(",", ":")), encoding="utf-8")
    print(f"{len(weeks)} Wochen, {len(ids)} Aufgaben, {len(strategy)} Partien → {out} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
