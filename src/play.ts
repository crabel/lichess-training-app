import { h } from './dom';
import { extraOf, lichessSets, progress, puzzlesOf, weekOf, type Plan, type Puzzle, type TrainingSet } from './plan';
import { Solver } from './solver';
import { beginTraining, record, state, update } from './store';

export interface View { el: HTMLElement; destroy?: () => void }

export const setTitle = (plan: Plan, set: TrainingSet) => {
  const w = weekOf(plan, set);
  if (!w) return `${extraOf(plan, set)?.title}: ${set.title}`;
  return set.type === 'strategy' ? `Woche ${w.week} · ${set.title}` : `Woche ${w.week} · ${w.title}: ${set.title}`;
};

const toOverview = () => h('a', { class: 'button quiet', href: '#/' }, '← Übersicht');

/** Aufgaben eines Sets nacheinander. Mit practice wird nichts gespeichert oder gemeldet. */
export function playPuzzles(plan: Plan, set: TrainingSet, practice: boolean, from: string | undefined, onReport: () => void): View {
  const puzzles = puzzlesOf(plan, set, state.results);
  const el = h('main', { class: 'play' });
  // Nur Aufgaben aus der Lichess-Datenbank können gemeldet werden
  const reported = lichessSets(plan).some(s => s === set);
  const session: Record<string, boolean> = {};
  let solver: Solver | null = null;
  let timer = 0;

  const resultOf = (p: Puzzle) => (practice ? session[p.id] : state.results[set.id]?.[p.id]?.win);
  const leave = () => (location.hash = `#/fertig/${set.id}`);

  const advance = (index: number) => {
    clearTimeout(timer);
    // Im normalen Durchlauf nur Offenes, beim Üben der Reihe nach
    const next = practice ? index + 1 : puzzles.findIndex(p => resultOf(p) === undefined);
    if (next < 0 || next >= puzzles.length) leave();
    else show(next);
  };

  const show = (index: number) => {
    solver?.destroy();
    const puzzle = puzzles[index];
    const dots = h('ol', { class: 'dots', 'aria-label': 'Fortschritt' });
    const paint = () => dots.replaceChildren(...puzzles.map((p, i) => {
      const r = resultOf(p);
      return h('li', { class: `${r === undefined ? '' : r ? 'good' : 'bad'}${i === index ? ' now' : ''}`, 'aria-label': `Aufgabe ${i + 1}` });
    }));
    const next = h('button', { class: 'button primary', hidden: true, onclick: () => advance(index) }, 'Weiter');
    const after = h('div', { class: 'after' });

    solver = new Solver({ ...puzzle, opponentFirst: !puzzle.direct }, {
      onResult: win => {
        if (practice) session[puzzle.id] = win;
        else if (record(set.id, puzzle.id, { win, at: Date.now() }, reported) && reported) onReport();
        paint();
        next.hidden = false;
      },
      onFinish: win => {
        after.replaceChildren(h('a', {
          href: `https://lichess.org/analysis/${puzzle.fen.replace(/ /g, '_')}`, target: '_blank', rel: 'noopener',
        }, 'Stellung auf Lichess analysieren'), puzzle.rating ? h('small', {}, ` Schwierigkeit ${puzzle.rating}`) : '');
        if (win && state.autoNext) timer = window.setTimeout(() => advance(index), 1200);
        else next.focus();
      },
    });
    paint();
    el.replaceChildren(
      solver.board.el,
      h('section', { class: 'panel' },
        h('div', { class: 'top' }, toOverview(), h('span', {}, `${index + 1} / ${puzzles.length}`)),
        h('h1', {}, setTitle(plan, set)),
        practice && h('p', { class: 'hint' }, 'Übung: zählt nicht für die Auswertung.'),
        dots, solver.status, solver.board.nav,
        h('div', { class: 'actions' }, solver.giveUp, next), after,
        !practice && reported && state.auth && ratedToggle()),
    );
  };

  if (!practice) beginTraining();
  const first = practice ? Math.max(0, puzzles.findIndex(p => p.id === from)) : puzzles.findIndex(p => resultOf(p) === undefined);
  show(first);
  return { el, destroy: () => { clearTimeout(timer); solver?.destroy(); } };
}

export const ratedToggle = () =>
  h('label', { class: 'toggle' },
    h('input', { type: 'checkbox', checked: state.rated, onchange: (e: Event) => update(s => (s.rated = (e.target as HTMLInputElement).checked)) }),
    'Ergebnisse für das Lichess-Puzzle-Rating werten');

/** Auswertung am Ende eines Sets und beim Öffnen eines abgeschlossenen Sets */
export function summary(plan: Plan, set: TrainingSet): View {
  const p = progress(plan, set, state.results);
  const own = state.results[set.id] ?? {};
  const puzzles = puzzlesOf(plan, set, state.results);
  const label = { open: 'Noch nicht begonnen', started: 'Begonnen', done: 'Set abgeschlossen' }[p.status];
  return { el: h('main', { class: 'page' },
    h('h1', {}, label),
    h('p', {}, setTitle(plan, set)),
    p.scored > 0 && h('p', { class: 'score' }, h('strong', {}, `${p.wins} von ${p.scored}`), ' im Erstversuch richtig'),
    h('div', { class: 'actions' },
      h('a', { class: 'button primary', href: '#/' }, 'Zur Übersicht'),
      p.status !== 'done' && p.total > 0 && h('a', { class: 'button', href: `#/set/${set.id}` }, 'Fortsetzen'),
      p.status === 'done' && p.total > 0 && h('a', { class: 'button', href: `#/ueben/${set.id}` }, set.type === 'strategy' ? 'Partie noch einmal ansehen' : 'Noch einmal üben')),
    puzzles.length > 0 && h('ol', { class: 'tasks' }, ...puzzles.map((q, i) => {
      const r = own[q.id];
      return h('li', {}, h('a', { href: `#/ueben/${set.id}/${q.id}`, class: r ? (r.win ? 'good' : 'bad') : '' },
        h('span', {}, `Aufgabe ${i + 1}`), h('small', {}, q.rating ? String(q.rating) : ''),
        h('span', {}, r ? (r.win ? '✓ richtig' : '✗ falsch') : 'offen')));
    }))) };
}

export const emptySet = (plan: Plan, set: TrainingSet): View => ({
  el: h('main', { class: 'page' }, h('h1', {}, 'Noch nichts zu wiederholen'), h('p', {}, setTitle(plan, set)),
    h('p', {}, 'Hier erscheinen die Aufgaben, die im Erstversuch falsch waren.'),
    h('a', { class: 'button primary', href: '#/' }, 'Zur Übersicht')),
});
