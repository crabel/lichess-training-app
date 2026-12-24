import { Chess, normalizeMove } from 'chessops/chess';
import { chessgroundDests, chessgroundMove } from 'chessops/compat';
import { makeFen, parseFen } from 'chessops/fen';
import { makeSanAndPlay } from 'chessops/san';
import type { Color, Move, SquareName } from 'chessops/types';
import { moveEquals, parseUci } from 'chessops/util';

export interface Frame { fen: string; turn: Color; check: boolean; lastMove?: SquareName[]; label: string }

/** Eine Zugfolge ab einer Stellung, mit allen bisher erreichten Stellungen zum Zurückblättern. */
export class Line {
  readonly frames: Frame[];
  private pos: Chess;
  private index = 0;
  /** Mit einem anderen, ebenfalls richtigen Zug gelöst */
  deviated = false;

  constructor(fen: string, private moves: string[], private readonly alts: string[] = []) {
    this.pos = Chess.fromSetup(parseFen(fen).unwrap()).unwrap();
    this.frames = [this.frame('Ausgangsstellung')];
  }

  get finished(): boolean { return this.index >= this.moves.length; }
  get turn(): Color { return this.pos.turn; }
  get current(): Frame { return this.frames[this.frames.length - 1]; }
  dests(): Map<SquareName, SquareName[]> { return chessgroundDests(this.pos); }

  /** Spielt den nächsten Zug der vorgegebenen Folge. */
  advance(): Frame {
    const move = parseUci(this.moves[this.index]);
    if (!move || !this.pos.isLegal(move)) throw new Error(`Ungültiger Zug ${this.moves[this.index]}`);
    return this.play(move);
  }

  /** Hängt nach der Lösung eine Fortsetzung zum Blättern an. */
  append(rest: string[]): void {
    this.moves = [...this.moves, ...rest];
    while (!this.finished) this.advance();
  }

  /** Zug des Lösenden. Wie bei Lichess gilt auch jedes andere Matt als richtig, dazu gleich gute erste Züge. */
  attempt(uci: string): boolean {
    const move = parseUci(uci);
    const expected = parseUci(this.moves[this.index] ?? '');
    if (!move || !expected || !this.pos.isLegal(move)) return false;
    if (moveEquals(normalizeMove(this.pos, move), normalizeMove(this.pos, expected))) {
      this.play(move);
      return true;
    }
    const alternative = this.index === 0 && this.alts.some(a => moveEquals(normalizeMove(this.pos, move), normalizeMove(this.pos, parseUci(a)!)));
    const after = this.pos.clone();
    after.play(move);
    if (!alternative && !after.isCheckmate()) return false;
    this.play(move);
    this.deviated = true;
    this.index = this.moves.length;
    return true;
  }

  isPromotion(orig: SquareName, dest: SquareName): boolean {
    const move = parseUci(orig + dest);
    return !!move && 'from' in move && this.pos.board.pawn.has(move.from) && /[18]$/.test(dest);
  }

  private play(move: Move): Frame {
    const nr = `${this.pos.fullmoves}${this.pos.turn === 'white' ? '.' : '…'}`;
    const lastMove = chessgroundMove(move);
    const frame = this.frame(`${nr} ${makeSanAndPlay(this.pos, move)}`, lastMove);
    this.index++;
    this.frames.push(frame);
    return frame;
  }

  private frame(label: string, lastMove?: SquareName[]): Frame {
    return { fen: makeFen(this.pos.toSetup()), turn: this.pos.turn, check: this.pos.isCheck(), lastMove, label };
  }
}
