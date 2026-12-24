import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Line } from './line';
import { allSets, type Extra, type Plan } from './plan';

const plan: Plan = JSON.parse(readFileSync('public/plan.json', 'utf8'));
const extras: Extra[] = JSON.parse(readFileSync('public/extras.json', 'utf8'));

it('alle Aufgaben und Partien des Plans sind durchspielbar', () => {
  for (const set of [...allSets(plan), ...extras.flatMap(e => e.sets)]) {
    const lines = set.type === 'puzzles' ? set.puzzles.map(p => new Line(p.fen, p.moves))
      : set.type === 'strategy' ? [new Line(set.game.fen, set.game.moves)] : [];
    for (const line of lines) {
      while (!line.finished) line.advance();
      expect(line.frames.length).toBeGreaterThan(2);
    }
  }
});

it('falscher Zug ändert nichts, richtiger Zug geht weiter', () => {
  const p = allSets(plan).find(s => s.type === 'puzzles')!.puzzles[0];
  const line = new Line(p.fen, p.moves);
  line.advance();
  const wrong = [...line.dests()].flatMap(([o, ds]) => ds.map(d => o + d)).find(m => m !== p.moves[1])!;
  expect(line.attempt(wrong)).toBe(false);
  expect(line.frames).toHaveLength(2);
  expect(line.attempt(p.moves[1])).toBe(true);
});

it('anderes Matt zählt, Rochade in beiden Schreibweisen', () => {
  const mate = new Line('6k1/5ppp/8/8/8/8/8/KQR5 w - - 0 1', ['c1c8']);
  expect(mate.attempt('b1b8')).toBe(true);
  expect(mate.finished).toBe(true);
  for (const uci of ['e1g1', 'e1h1'])
    expect(new Line('4k3/8/8/8/8/8/8/4K2R w K - 0 1', ['e1g1']).attempt(uci)).toBe(true);
});

it('Umwandlung wird erkannt, Unterverwandlung unterschieden', () => {
  const line = new Line('8/P6k/8/8/8/8/8/K7 w - - 0 1', ['a7a8n']);
  expect(line.isPromotion('a7', 'a8')).toBe(true);
  expect(line.attempt('a7a8q')).toBe(false);
  expect(line.attempt('a7a8n')).toBe(true);
});

it('keine Aufgabe kommt in Plan und Extra-Sets doppelt vor', () => {
  const ids = [...allSets(plan), ...extras.flatMap(e => e.sets)].flatMap(s => (s.type === 'puzzles' ? s.puzzles.map(p => p.id) : []));
  expect(new Set(ids).size).toBe(ids.length);
});
