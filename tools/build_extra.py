"""Wandelt eine PGN-Aufgabensammlung in ein Extra-Set für die App um (Import unter Einstellungen).

  ../.venv/bin/python tools/build_extra.py SAMMLUNG.pgn ZIEL.json --id test --title "Taktiktest" [--note "..."]

Erwartet je Aufgabe White = Gruppe (z. B. "Stufe 1") und Black = Name (z. B. "Bsp 1"). Einträge ohne FEN zählen
als Trenner. Stockfish prüft, welche Züge gleich gut sind:
- erster Zug: gleich gute Züge gelten ebenfalls als richtig (alts)
- danach muss nur so weit gelöst werden, wie die Züge eindeutig sind, der Rest ist Anschauung (rest)
Mit --first-move zählt nur der erste Zug, wie in Tests, bei denen nur dieser geprüft wird.
"""
from __future__ import annotations

import argparse
import json
import os
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import chess
import chess.engine
import chess.pgn

TOLERANCE = 40  # Centipawns, bis zu denen ein Zug als gleich gut gilt
BAD_NAGS = {chess.pgn.NAG_MISTAKE, chess.pgn.NAG_BLUNDER, chess.pgn.NAG_DUBIOUS_MOVE}


def text_of(comment: str) -> str:
    return " ".join(re.sub(r"\[[%#][^\]]*\]", " ", comment).split())


def equal_moves(engine: chess.engine.SimpleEngine, node: chess.pgn.GameNode, seconds: float) -> list[str]:
    """Züge, die so gut sind wie der Lösungszug. Bei Matt: Matt in höchstens gleich vielen Zügen."""
    board, solution = node.board(), node.variation(0).move
    limit = chess.engine.Limit(time=seconds)
    infos = engine.analyse(board, limit, multipv=min(5, board.legal_moves.count()))
    scores = {i["pv"][0]: i["score"].pov(board.turn) for i in infos if i.get("pv")}
    if solution not in scores:
        scores[solution] = engine.analyse(board, limit, root_moves=[solution])["score"].pov(board.turn)
    best = scores[solution]
    rejected = {v.move for v in node.variations[1:] if v.nags & BAD_NAGS}

    def as_good(score: chess.engine.Score) -> bool:
        if best.is_mate() and best.mate() > 0:
            return score.is_mate() and 0 < score.mate() <= best.mate()
        return score.score(mate_score=100_000) >= best.score(mate_score=100_000) - TOLERANCE

    return [m.uci() for m, s in scores.items() if m != solution and m not in rejected and as_good(s)]


def convert(game: chess.pgn.Game, prefix: str, seconds: float, first_move: bool) -> dict:
    moves = [m.uci() for m in game.mainline_moves()]
    nodes = [game, *game.mainline()]
    with chess.engine.SimpleEngine.popen_uci(os.environ.get("STOCKFISH", "/usr/games/stockfish")) as engine:
        engine.configure({"Threads": 1, "Hash": 64})
        alts = equal_moves(engine, game, seconds)
        required = 1
        for ply in range(2, 0 if first_move else len(moves), 2):
            if equal_moves(engine, nodes[ply], seconds):
                break
            required = ply + 1
    number = re.sub(r"\D", "", game.headers["Black"]).zfill(2)
    out = {"id": f"{prefix}-{number}", "fen": game.board().fen(), "moves": moves[:required], "direct": True}
    if alts:
        out["alts"] = alts
    if moves[required:]:
        out["rest"] = moves[required:]
    if question := text_of(game.comment):
        out["question"] = question
    return out


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("pgn", type=Path)
    ap.add_argument("out", type=Path)
    ap.add_argument("--id", required=True)
    ap.add_argument("--title", required=True)
    ap.add_argument("--note", default="")
    ap.add_argument("--seconds", type=float, default=1.0, help="Rechenzeit je Stellung")
    ap.add_argument("--first-move", action="store_true", help="nur der erste Zug entscheidet")
    ap.add_argument("--wrong", default="", help='im Test falsch, als eigenes Set voran: "2:7,11; 3:8" (Gruppe:Nummern)')
    a = ap.parse_args()

    groups: dict[str, list[chess.pgn.Game]] = {}
    with a.pgn.open(encoding="utf-8-sig") as f:
        while (g := chess.pgn.read_game(f)) is not None:
            if "FEN" in g.headers and g.variations:
                groups.setdefault(g.headers["White"], []).append(g)

    jobs = [(name, f"X-{a.id}-{i}", g) for i, (name, games) in enumerate(groups.items(), 1) for g in games]
    with ThreadPoolExecutor(max(1, (os.cpu_count() or 2) - 2)) as pool:
        puzzles = list(pool.map(lambda j: convert(j[2], j[1], a.seconds, a.first_move), jobs))

    sets = []
    for i, name in enumerate(groups, 1):
        own = [p for (n, _, _), p in zip(jobs, puzzles) if n == name]
        sets.append({"id": f"X-{a.id}-{i}", "type": "puzzles", "day": 0, "title": name,
                     "info": f"{len(own)} Aufgaben", "puzzles": own})
    sets.append({"id": f"X-{a.id}-fehler", "type": "review", "day": 0, "title": "Fehler in der App",
                 "info": "im Erstversuch falsch gelöst", "of": [s["id"] for s in sets]})
    ids = [p["id"] for p in puzzles]
    if a.wrong:
        by_id = {p["id"]: p for p in puzzles}
        wanted = [f"X-{a.id}-{group.strip()}-{int(nr):02d}" for part in a.wrong.split(";")
                  for group, numbers in [part.split(":")] for nr in numbers.split(",")]
        if missing := [w for w in wanted if w not in by_id]:
            raise SystemExit(f"Nicht gefunden: {missing}")
        sets.insert(0, {"id": f"X-{a.id}-test", "type": "puzzles", "day": 0, "title": "Fehler aus dem Test",
                        "info": f"{len(wanted)} Aufgaben", "puzzles": [by_id[w] for w in wanted]})
    assert len(ids) == len(set(ids)), "Aufgabennummern sind nicht eindeutig"
    a.out.parent.mkdir(parents=True, exist_ok=True)
    a.out.write_text(json.dumps({"format": "trainingsplan-extra", "id": f"X-{a.id}", "title": a.title,
                                 "note": a.note, "sets": sets}, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{len(puzzles)} Aufgaben in {len(groups)} Gruppen, {sum('alts' in p for p in puzzles)} mit gleich guten "
          f"ersten Zügen, {sum('rest' in p for p in puzzles)} mit Fortsetzung zum Ansehen → {a.out}")


if __name__ == "__main__":
    main()
