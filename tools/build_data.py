"""Baut public/plan.json aus den Wochensets und Strategiepartien des Hauptprojekts.

Aufruf im Ordner app/:  npm run data
Übernommen wird nur, was die App braucht (keine Studienlinks, keine Personendaten).
"""
from __future__ import annotations

import hashlib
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
TACTICS = [("Mo", 0, "Mittel"), ("Mi", 2, "Schwer"), ("Do", 3, "Sehr schwer")]
# Ab dieser Woche sind die Themen gemischt. Woche 1 bleibt, wie sie war (schon begonnen).
MIX_FROM = 2
REVIEW_WEEKS = {4, 8, 12}


def check_line(fen: str, moves: list[str]) -> None:
    board = chess.Board(fen)
    for uci in moves:
        move = chess.Move.from_uci(uci)
        if move not in board.legal_moves:
            raise ValueError(f"illegaler Zug {uci} in {fen}")
        board.push(move)


def mixed_puzzles() -> dict[int, list[dict]]:
    """Verteilt die Aufgaben der Themenwochen so, dass jedes Set höchstens eine Aufgabe je Thema enthält."""
    weeks = sorted(BLOCK_BY_WEEK)
    out: dict[int, list[dict]] = {}
    for week in weeks:
        if not load_set(week):
            sys.exit(f"Woche {week}: puzzles.json fehlt.")
        if week < MIX_FROM:
            out[week] = load_set(week)
    targets = [w for w in weeks if w >= MIX_FROM]
    for day, *_ in TACTICS:
        for t, source in enumerate(targets):
            # Reihenfolge unabhängig von der Schwierigkeit, aber bei jedem Lauf gleich
            own = sorted((p for p in load_set(source) if p["day"] == day),
                         key=lambda p: hashlib.sha256(p["id"].encode()).hexdigest())
            for i, p in enumerate(own):
                out.setdefault(targets[(i + t) % len(targets)], []).append(p)
    return out


def tactics_sets(week: int, puzzles: list[dict]) -> list[dict]:
    out = []
    for day, offset, level in TACTICS:
        chosen = sorted((p for p in puzzles if p["day"] == day), key=lambda p: p["rating"])
        if not chosen:
            sys.exit(f"Woche {week}: keine Aufgaben für {day}.")
        items = []
        for p in chosen:
            moves = p["moves"].split()
            check_line(p["fen"], moves)
            items.append({"id": p["id"], "fen": p["fen"], "moves": moves})
        out.append({"id": f"W{week:02d}-{day}", "type": "puzzles", "day": offset,
                    "title": f"Taktik · {level}", "info": f"{len(items)} Aufgaben", "puzzles": items})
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
    puzzles = mixed_puzzles()
    weeks = []
    for week in sorted(BLOCK_BY_WEEK):
        sets = tactics_sets(week, puzzles[week]) + [strategy[week], last_set(week)]
        weeks.append({"week": week, "sets": sorted(sets, key=lambda s: s["day"])})
    ids = [p["id"] for w in weeks for s in w["sets"] for p in s.get("puzzles", [])]
    if len(ids) != len(set(ids)):
        sys.exit("Doppelte Aufgaben im Plan.")
    out = APP / "public" / "plan.json"
    out.write_text(json.dumps({"title": "Trainingsplan", "weeks": weeks}, ensure_ascii=False,
                              separators=(",", ":")), encoding="utf-8")
    print(f"{len(weeks)} Wochen, {len(ids)} Aufgaben, {len(strategy)} Partien → {out} ({out.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
