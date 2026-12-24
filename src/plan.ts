export interface Puzzle {
  id: string; fen: string; moves: string[]; rating?: number;
  /** Beginnt direkt mit dem Zug des Lösenden (Extra-Sets) */
  direct?: boolean;
  /** Gleich gute erste Züge */
  alts?: string[];
  /** Fortsetzung zum Ansehen, muss nicht gefunden werden */
  rest?: string[];
  question?: string;
}
export interface TurningPoint { ply: number; count: number; question: string; explanation: string }
export interface Game {
  title: string; side: 'white' | 'black'; result: string; fen: string; moves: string[]; start: number;
  turningPoints: TurningPoint[]; lesson: string; planWhite: string; planBlack: string; why: string;
  alternatives: string; source: string; books: string[]; videos: string[];
}
interface Base { id: string; day: number; title: string; info: string }
export interface PuzzleSet extends Base { type: 'puzzles'; puzzles: Puzzle[] }
export interface StrategySet extends Base { type: 'strategy'; game: Game }
/** Wiederholung (alle Aufgaben) bzw. Review (nur Fehler) anderer Sets. */
export interface DerivedSet extends Base { type: 'repeat' | 'review'; of: string[] }
export type TrainingSet = PuzzleSet | StrategySet | DerivedSet;
export interface Week { week: number; title: string; sets: TrainingSet[] }
/** Sammlung außerhalb des Wochenplans: mitgeliefert (Lichess-Aufgaben) oder selbst importiert, z. B. ein Test */
export interface Extra { format: 'trainingsplan-extra'; bundled?: boolean; id: string; title: string; note: string; sets: TrainingSet[] }
export interface Plan { title: string; weeks: Week[]; extras?: Extra[] }

export interface Result { win: boolean; at: number }
export type Results = Record<string, Record<string, Result>>;
export type Status = 'open' | 'started' | 'done';

export const allSets = (plan: Plan): TrainingSet[] => plan.weeks.flatMap(w => w.sets);
const withExtras = (plan: Plan) => [...allSets(plan), ...(plan.extras ?? []).flatMap(e => e.sets)];
export const findSet = (plan: Plan, id: string) => withExtras(plan).find(s => s.id === id);
export const weekOf = (plan: Plan, set: TrainingSet) => plan.weeks.find(w => w.sets.includes(set));
/** Sets mit Aufgaben aus der Lichess-Datenbank. Nur deren Ergebnisse kennt Lichess. */
export const lichessSets = (plan: Plan): PuzzleSet[] =>
  [...allSets(plan), ...(plan.extras ?? []).filter(e => e.bundled).flatMap(e => e.sets)].filter((s): s is PuzzleSet => s.type === 'puzzles');
export const extraOf = (plan: Plan, set: TrainingSet) => plan.extras?.find(e => e.sets.includes(set));

const sources = (plan: Plan, set: DerivedSet): PuzzleSet[] =>
  withExtras(plan).filter((s): s is PuzzleSet => s.type === 'puzzles' && set.of.includes(s.id));

/** Die Aufgaben eines Sets. Beim Review hängen sie von den bisherigen Fehlern ab. */
export function puzzlesOf(plan: Plan, set: TrainingSet, results: Results): Puzzle[] {
  if (set.type === 'puzzles') return set.puzzles;
  if (set.type === 'strategy') return [];
  return sources(plan, set).flatMap(s =>
    set.type === 'repeat' ? s.puzzles : s.puzzles.filter(p => results[s.id]?.[p.id]?.win === false),
  );
}

export const strategySteps = (set: StrategySet): string[] =>
  ['start', ...set.game.turningPoints.map((_, i) => `wp${i + 1}`), 'solution'];

export const itemsOf = (plan: Plan, set: TrainingSet, results: Results): string[] =>
  set.type === 'strategy' ? strategySteps(set) : puzzlesOf(plan, set, results).map(p => p.id);

export interface Progress { status: Status; done: number; total: number; wins: number; scored: number }

export function progress(plan: Plan, set: TrainingSet, results: Results): Progress {
  const items = itemsOf(plan, set, results);
  const own = results[set.id] ?? {};
  const done = items.filter(i => own[i]);
  // Bei Strategiepartien zählen nur die Wendepunkte als richtig oder falsch
  const scored = done.filter(i => set.type !== 'strategy' || i.startsWith('wp'));
  let status: Status = done.length === 0 ? 'open' : done.length < items.length ? 'started' : 'done';
  // Review ohne Fehler ist erledigt, sobald alle zugrunde liegenden Sets gelöst sind
  if (set.type === 'review' && !items.length && sources(plan, set).every(s => progress(plan, s, results).status === 'done'))
    status = 'done';
  return { status, done: done.length, total: items.length, wins: scored.filter(i => own[i].win).length, scored: scored.length };
}

export const nextSet = (plan: Plan, results: Results): TrainingSet | undefined =>
  allSets(plan).find(s => {
    const p = progress(plan, s, results);
    return p.status !== 'done' && p.total > 0;
  });

/** Lokales Datum als JJJJ-MM-TT, unabhängig von der Zeitzone. */
export const isoDate = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function recommendedDate(start: string, week: number, day: number): Date {
  const [y, m, d] = start.split('-').map(Number);
  return new Date(y, m - 1, d + (week - 1) * 7 + day);
}
