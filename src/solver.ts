import type { Color } from 'chessops/types';
import { Board } from './board';
import { h } from './dom';
import { Line } from './line';

export interface Exercise {
  fen: string;
  moves: string[];
  /** Aufgaben der Puzzle-Datenbank beginnen mit dem Zug des Gegners. */
  opponentFirst: boolean;
  alts?: string[];
  rest?: string[];
  question?: string;
}
interface Events {
  /** Erstversuch entschieden (beim ersten Fehler sofort) */
  onResult: (win: boolean) => void;
  /** Zugfolge zu Ende */
  onFinish: (win: boolean) => void;
}

const COLOR = { white: 'Weiß', black: 'Schwarz' };

/** Eine Aufgabe lösen: falsche Züge werden zurückgenommen, der Gegner antwortet automatisch. */
export class Solver {
  readonly board: Board;
  readonly status = h('p', { class: 'status', role: 'status' });
  readonly giveUp = h('button', { class: 'button', onclick: () => this.reveal() }, 'Lösung zeigen');
  private readonly line: Line;
  private readonly side: Color;
  private failed = false;
  private timer = 0;

  constructor(private readonly exercise: Exercise, private readonly events: Events) {
    this.line = new Line(exercise.fen, exercise.moves, exercise.alts);
    const first = this.line.turn;
    this.side = exercise.opponentFirst ? (first === 'white' ? 'black' : 'white') : first;
    this.board = new Board(this.line, this.side);
    this.say(`${COLOR[this.side]} am Zug. ${exercise.question || 'Finde den besten Zug.'}`);
    if (exercise.opponentFirst) this.later(600, () => this.reply());
    else this.board.allowMoves(uci => this.attempt(uci));
  }

  destroy(): void {
    clearTimeout(this.timer);
    this.board.destroy();
  }

  private say(text: string, kind = ''): void {
    this.status.textContent = text;
    this.status.className = `status ${kind}`;
  }

  private later(ms: number, fn: () => void): void {
    clearTimeout(this.timer);
    this.timer = window.setTimeout(fn, ms);
  }

  private reply(): void {
    this.line.advance();
    this.board.latest();
    if (this.line.finished) this.finish();
    else this.board.allowMoves(uci => this.attempt(uci));
  }

  private attempt(uci: string): void {
    const ok = this.line.attempt(uci);
    this.board.allowMovesAfter(ok);
    if (!ok) {
      this.fail();
      this.say('Das ist es nicht. Such weiter oder lass dir die Lösung zeigen.', 'bad');
      this.later(450, () => this.board.allowMoves(u => this.attempt(u)));
    } else if (this.line.finished) this.finish();
    else {
      this.say('Richtig, weiter.', 'good');
      this.later(450, () => this.reply());
    }
  }

  private fail(): void {
    if (this.failed) return;
    this.failed = true;
    this.events.onResult(false);
  }

  private reveal(): void {
    this.fail();
    this.giveUp.disabled = true;
    this.board.allowMoves(null);
    this.say('Lösung', 'bad');
    const step = () => {
      if (this.line.finished) return this.finish();
      this.line.advance();
      this.board.latest();
      this.later(800, step);
    };
    this.later(300, step);
  }

  private finish(): void {
    this.board.allowMoves(null);
    this.board.latest();
    if (this.exercise.rest && !this.line.deviated) {
      this.line.append(this.exercise.rest);
      this.board.view(this.board.index); // Stellung bleibt, die Fortsetzung ist jetzt blätterbar
    }
    this.giveUp.disabled = true;
    if (!this.failed) this.events.onResult(true);
    this.say(this.failed ? 'Im Erstversuch nicht gelöst. Spiel die Lösung mit ◀ ▶ noch einmal durch.' : 'Gelöst!', this.failed ? 'bad' : 'good');
    this.events.onFinish(!this.failed);
  }
}
