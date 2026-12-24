import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { findSet, isoDate, nextSet, progress, puzzlesOf, recommendedDate, type Plan, type PuzzleSet, type Results } from './plan';

const plan: Plan = JSON.parse(readFileSync('public/plan.json', 'utf8'));
const solve = (results: Results, id: string, fail: number[] = []) => {
  const set = findSet(plan, id) as PuzzleSet;
  results[id] = Object.fromEntries(set.puzzles.map((p, i) => [p.id, { win: !fail.includes(i), at: 1 }]));
};

describe('Plan', () => {
  it('Status: nicht begonnen, begonnen, abgeschlossen (auch mit Fehlern)', () => {
    const set = findSet(plan, 'W01-Mo') as PuzzleSet;
    expect(progress(plan, set, {}).status).toBe('open');
    expect(progress(plan, set, { 'W01-Mo': { [set.puzzles[0].id]: { win: false, at: 1 } } }).status).toBe('started');
    const r: Results = {};
    solve(r, 'W01-Mo', [2]);
    expect(progress(plan, set, r)).toEqual({ status: 'done', done: 10, total: 10, wins: 9, scored: 10 });
    expect(nextSet(plan, r)?.id).toBe('W01-Strategie');
  });

  it('Wiederholung enthält die Woche, Review nur die Fehler', () => {
    const review = findSet(plan, 'W04-Review')!;
    expect(puzzlesOf(plan, findSet(plan, 'W01-Wiederholung')!, {})).toHaveLength(30);
    const r: Results = {};
    solve(r, 'W02-Mi', [0, 5]);
    expect(puzzlesOf(plan, review, r)).toHaveLength(2);
    expect(progress(plan, review, {}).status).toBe('open');
    for (const w of [1, 2, 3, 4]) for (const d of ['Mo', 'Mi', 'Do']) solve(r, `W0${w}-${d}`);
    expect(progress(plan, review, r).status).toBe('done');
  });

  it('empfohlene Tage laufen über Monatsgrenzen und die Zeitumstellung', () => {
    expect(isoDate(recommendedDate('2026-12-28', 1, 6))).toBe('2027-01-03');
    expect(isoDate(recommendedDate('2027-03-22', 2, 0))).toBe('2027-03-29');
  });
});
