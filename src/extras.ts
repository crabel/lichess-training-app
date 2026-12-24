import { Line } from './line';
import type { Extra, Puzzle } from './plan';

const KEY = 'trainingsplan.extras';

function loadExtras(): Extra[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '[]');
  } catch {
    return [];
  }
}

/** Mitgelieferte Sets zuerst. Ohne sie läuft die App trotzdem. */
export async function allExtras(): Promise<Extra[]> {
  const res = await fetch('./extras.json').catch(() => null);
  const bundled: Extra[] = res?.ok ? await res.json() : [];
  return [...bundled, ...loadExtras()];
}

const save = (extras: Extra[]) => {
  localStorage.setItem(KEY, JSON.stringify(extras));
  return extras;
};

const isText = (v: unknown): v is string => typeof v === 'string';
// Eigener Vorsatz: kann nie mit Sets des Wochenplans zusammenfallen. Landet auch in der Adresse.
const isId = (v: unknown): v is string => isText(v) && /^X-[\w-]{1,60}$/.test(v);
const isMoves = (v: unknown): v is string[] => Array.isArray(v) && v.every(isText);

function checkPuzzle(p: Puzzle): void {
  if (!isId(p.id) || !isText(p.fen) || !isMoves(p.moves) || !p.moves.length) throw new Error();
  if ((p.alts && !isMoves(p.alts)) || (p.rest && !isMoves(p.rest))) throw new Error();
  const line = new Line(p.fen, p.moves, p.alts);
  line.append(p.rest ?? []); // wirft bei ungültigen Zügen
  for (const alt of p.alts ?? []) new Line(p.fen, [alt]).advance();
}

/** Prüft eine Datei vollständig, bevor etwas übernommen wird. */
export function parseExtra(text: string): Extra {
  try {
    const e = JSON.parse(text) as Extra;
    if (e.format !== 'trainingsplan-extra' || !isId(e.id) || !isText(e.title) || !Array.isArray(e.sets) || !e.sets.length) throw new Error();
    const ids = new Set<string>();
    for (const s of e.sets) {
      if (!isId(s.id) || ids.has(s.id) || !isText(s.title) || !isText(s.info)) throw new Error();
      ids.add(s.id);
      if (s.type === 'puzzles') s.puzzles.forEach(checkPuzzle);
      else if (s.type !== 'review' || !isMoves(s.of)) throw new Error();
    }
    return { ...e, bundled: false, note: isText(e.note) ? e.note : '' };
  } catch {
    throw new Error('Diese Datei ist kein gültiges Extra-Set.');
  }
}

/** Gleiche Kennung ersetzt die alte Fassung, der Fortschritt bleibt. */
export function importExtra(text: string): { added: Extra; all: Extra[] } {
  const added = parseExtra(text);
  return { added, all: save([...loadExtras().filter(e => e.id !== added.id), added]) };
}

export const removeExtra = (id: string): Extra[] => save(loadExtras().filter(e => e.id !== id));
