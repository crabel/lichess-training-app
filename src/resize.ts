import { h } from './dom';
import { state, update } from './store';

const MIN = 280;
const apply = (px: number | null) => px
  ? document.documentElement.style.setProperty('--size', `${px}px`)
  : document.documentElement.style.removeProperty('--size');

/** Griff an der Brettecke (nur mit Maus sichtbar). Ziehen ändert die Größe, Doppelklick stellt den Standard her. */
export function resizeHandle(board: HTMLElement): HTMLElement {
  apply(state.boardSize);
  const save = (px: number | null) => { apply(px); update(s => (s.boardSize = px)); };
  // Die tatsächliche Breite kann durch das Fenster kleiner sein als die gewünschte
  const width = () => Math.round(board.getBoundingClientRect().width);
  let from: { x: number; y: number; width: number } | null = null;
  const handle = h('div', {
    class: 'resize', title: 'Brettgröße ziehen, Doppelklick für Standard',
    onpointerdown: (e: PointerEvent) => {
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      from = { x: e.clientX, y: e.clientY, width: width() };
    },
    onpointermove: (e: PointerEvent) => {
      if (from) apply(Math.max(MIN, Math.round(from.width + (e.clientX - from.x + e.clientY - from.y) / 2)));
    },
    onpointerup: (e: PointerEvent) => {
      if (from && (e.clientX !== from.x || e.clientY !== from.y)) save(width());
      from = null;
    },
    onpointercancel: () => { from = null; apply(state.boardSize); },
    ondblclick: () => save(null),
  });
  return handle;
}
