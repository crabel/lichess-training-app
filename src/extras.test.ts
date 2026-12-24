import { expect, it } from 'vitest';
import { parseExtra } from './extras';
import { Line } from './line';

const puzzle = { id: 'X-a-1-01', fen: '6k1/5ppp/8/8/8/8/8/KQR5 w - - 0 1', moves: ['c1c8'], direct: true };
const file = (p: object = {}, extra: object = {}) => JSON.stringify({ format: 'trainingsplan-extra', id: 'X-a', title: 'Test',
  sets: [{ id: 'X-a-1', type: 'puzzles', day: 0, title: 'Stufe 1', info: '', puzzles: [{ ...puzzle, ...p }] }], ...extra });

it('nimmt gültige Dateien an und lehnt alles andere ab', () => {
  expect(parseExtra(file()).note).toBe('');
  for (const bad of ['', '{}', '[1]', file({ moves: ['c1c9'] }), file({ moves: ['c1b2'] }), file({ fen: 'x' }), file({ rest: ['a1a8'] }),
    file({ alts: ['a1h8'] }), file({}, { id: 'W01-Mo' }), file({}, { format: 'x' }), file({}, { sets: [] })])
    expect(() => parseExtra(bad)).toThrow('kein gültiges');
});

it('gleich guter erster Zug löst die Aufgabe, die Fortsetzung ist danach blätterbar', () => {
  const alt = new Line('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', ['a1a7', 'e8d8', 'e1e2'], ['a1a6']);
  expect(alt.attempt('a1a5')).toBe(false);
  expect(alt.attempt('a1a6')).toBe(true);
  expect(alt.finished && alt.deviated).toBe(true);
  const line = new Line('4k3/8/8/8/8/8/8/R3K3 w - - 0 1', ['a1a7']);
  line.attempt('a1a7');
  line.append(['e8d8']);
  expect(line.frames).toHaveLength(3);
});
