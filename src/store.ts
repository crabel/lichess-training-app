import { isoDate, type Result, type Results } from './plan';

export interface Solution { id: string; win: boolean; rated: boolean }
export interface State {
  /** Trainingsbeginn (JJJJ-MM-TT), wird beim Öffnen des ersten Sets gesetzt. */
  start: string | null;
  rated: boolean;
  autoNext: boolean;
  /** Selbst gewählte Brettbreite am Desktop in Pixel, null = Standard */
  boardSize: number | null;
  /** Erstversuche: Set → Aufgabe → Ergebnis */
  results: Results;
  /** Noch nicht an Lichess gemeldete Lösungen */
  queue: Solution[];
  auth: { token: string; user: string } | null;
}

const KEY = 'trainingsplan.v1';
const initial = (): State => ({ start: null, rated: false, autoNext: true, boardSize: null, results: {}, queue: [], auth: null });

const load = (): State => {
  try {
    return { ...initial(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') };
  } catch {
    return initial();
  }
};

export let state: State = load();

export function update(change: (s: State) => void): void {
  state = load(); // Stand eines anderen Tabs nicht überschreiben
  change(state);
  localStorage.setItem(KEY, JSON.stringify(state));
}

window.addEventListener('storage', e => {
  if (e.key === KEY) state = load();
});

export function beginTraining(): void {
  if (!state.start) update(s => (s.start = isoDate(new Date())));
}

/** Speichert nur den Erstversuch. Liefert false, wenn es schon ein Ergebnis gibt. */
export function record(setId: string, itemId: string, result: Result, report: boolean): boolean {
  let isNew = false;
  update(s => {
    const own = (s.results[setId] ??= {});
    if (own[itemId]) return;
    own[itemId] = result;
    isNew = true;
    if (report) s.queue.push({ id: itemId, win: result.win, rated: s.rated });
  });
  return isNew;
}
