import { Chessground } from '@lichess-org/chessground';
import type { Api } from '@lichess-org/chessground/api';
import type { Color, SquareName } from 'chessops/types';
import '@lichess-org/chessground/assets/chessground.base.css';
import '@lichess-org/chessground/assets/chessground.brown.css';
import '@lichess-org/chessground/assets/chessground.cburnett.css';
import { h } from './dom';
import type { Frame, Line } from './line';
import { resizeHandle } from './resize';

const PIECES = [['q', 'queen', 'Dame'], ['n', 'knight', 'Springer'], ['r', 'rook', 'Turm'], ['b', 'bishop', 'Läufer']];

/** Brett mit Blätterleiste. Ziehen geht nur in der jeweils letzten Stellung. */
export class Board {
  readonly el: HTMLElement;
  readonly nav: HTMLElement;
  index: number;
  onView: (index: number) => void = () => {};
  private readonly cg: Api;
  private readonly wrap = h('div', { class: 'cg-wrap' });
  private readonly label = h('span', { class: 'move' });
  private readonly back = h('button', { class: 'button', 'aria-label': 'Zug zurück', onclick: () => this.view(this.index - 1) }, '◀');
  private readonly forward = h('button', { class: 'button', 'aria-label': 'Zug vor', onclick: () => this.view(this.index + 1) }, '▶');
  private onMove: ((uci: string) => void) | null = null;
  private readonly onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft') this.view(this.index - 1);
    if (e.key === 'ArrowRight') this.view(this.index + 1);
  };

  constructor(private line: Line, orientation: Color) {
    this.index = line.frames.length - 1;
    this.el = h('div', { class: 'board' }, this.wrap);
    this.el.append(resizeHandle(this.el));
    this.nav = h('div', { class: 'nav' }, this.back, this.label, this.forward);
    this.cg = Chessground(this.wrap, {
      orientation, animation: { duration: 220 }, premovable: { enabled: false }, drawable: { enabled: true },
      movable: { free: false, events: { after: (o, d) => this.moved(o as SquareName, d as SquareName) } },
    });
    document.addEventListener('keydown', this.onKey);
    this.view(this.index);
  }

  /** Nimmt Züge entgegen (null = gesperrt). */
  allowMoves(onMove: ((uci: string) => void) | null): void {
    this.onMove = onMove;
    this.view(this.index);
  }

  /** Direkt nach einem Zug sperren: Ein falscher Zug bleibt kurz sichtbar, ein richtiger wird übernommen. */
  allowMovesAfter(ok: boolean): void {
    this.onMove = null;
    if (ok) this.latest();
    else this.cg.set({ movable: { color: undefined } });
  }

  latest(): void { this.view(this.line.frames.length - 1); }

  view(index: number): void {
    const last = this.line.frames.length - 1;
    if (index < 0 || index > last) return;
    this.index = index;
    this.el.querySelector('.promotion')?.remove();
    const f: Frame = this.line.frames[index];
    const active = this.onMove && index === last;
    this.cg.set({
      fen: f.fen, lastMove: f.lastMove ?? [], turnColor: f.turn, check: f.check ? f.turn : false,
      movable: { color: active ? f.turn : undefined, dests: active ? this.line.dests() : new Map() },
    });
    this.label.textContent = f.label;
    this.back.disabled = index === 0;
    this.forward.disabled = index === last;
    this.onView(index);
  }

  destroy(): void {
    document.removeEventListener('keydown', this.onKey);
    this.cg.destroy();
  }

  private moved(orig: SquareName, dest: SquareName): void {
    if (!this.line.isPromotion(orig, dest)) return this.onMove?.(orig + dest);
    const color = this.line.turn;
    this.cg.set({ movable: { color: undefined } });
    this.el.append(h('div', { class: 'promotion cg-wrap', role: 'dialog', 'aria-label': 'Umwandlung' },
      ...PIECES.map(([char, role, name]) => h('button', {
        'aria-label': name,
        onclick: () => {
          this.el.querySelector('.promotion')?.remove();
          this.onMove?.(orig + dest + char);
        },
      }, pieceIcon(role, color)))));
  }
}

function pieceIcon(role: string, color: Color): HTMLElement {
  const el = document.createElement('piece');
  el.className = `${role} ${color}`;
  return el;
}
