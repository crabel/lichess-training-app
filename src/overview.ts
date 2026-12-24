import { h } from './dom';
import { isoDate, nextSet, progress, recommendedDate, weekOf, type Plan, type TrainingSet } from './plan';
import { state } from './store';

const fmt = new Intl.DateTimeFormat('de-AT', { weekday: 'short', day: 'numeric', month: 'numeric' });
const STATUS = { open: 'nicht begonnen', started: 'begonnen', done: 'abgeschlossen' } as const;

export const setHref = (set: TrainingSet) => `#/set/${set.id}`;

function setRow(plan: Plan, week: number | null, set: TrainingSet, next?: TrainingSet): HTMLElement {
  const p = progress(plan, set, state.results);
  const date = state.start && week ? recommendedDate(state.start, week, set.day) : null;
  const today = date && isoDate(date) === isoDate(new Date());
  const count = p.total ? `${p.done}/${p.total}` : '';
  const quota = p.scored ? `${p.wins} von ${p.scored} richtig` : '';
  return h('a', { class: `set ${p.status}${set === next ? ' next' : ''}`, href: setHref(set), 'data-set': set.id },
    h('span', { class: 'date' }, today ? 'heute' : date ? fmt.format(date) : week ? `Tag ${set.day + 1}` : ''),
    h('span', { class: 'name' }, h('strong', {}, set.title), h('small', {}, set.info)),
    h('span', { class: 'state' }, h('span', { class: 'badge' }, STATUS[p.status]),
      h('small', {}, [count, quota].filter(Boolean).join(' · '))),
  );
}

export function overview(plan: Plan): HTMLElement {
  const next = nextSet(plan, state.results);
  const current = next && weekOf(plan, next);
  return h('main', { class: 'overview' },
    h('header', { class: 'top' }, h('h1', {}, plan.title), h('a', { class: 'button quiet', href: '#/einstellungen' }, 'Einstellungen')),
    next && h('a', { class: 'button primary resume', href: setHref(next) },
      `${state.start ? 'Weiter' : 'Training starten'}: Woche ${current!.week}, ${next.title}`),
    h('p', { class: 'hint' }, state.start
      ? 'Die Tage sind Empfehlungen. Alle Sets sind jederzeit offen.'
      : 'Mit dem ersten Set beginnt der Plan, dann erscheinen die empfohlenen Tage. Alle Sets sind jederzeit offen.'),
    ...plan.weeks.map(w => {
      const done = w.sets.filter(s => progress(plan, s, state.results).status === 'done').length;
      return h('details', { class: 'week', open: w === current || (!current && w === plan.weeks[0]) },
        h('summary', {}, h('span', {}, `Woche ${w.week}`), h('strong', {}, w.title),
          h('small', {}, `${done}/${w.sets.length}`)),
        ...w.sets.map(s => setRow(plan, w.week, s, next)));
    }),
    ...(plan.extras ?? []).map(e => {
      const done = e.sets.filter(s => progress(plan, s, state.results).status === 'done').length;
      return h('details', { class: 'week extra', open: !!done || e.sets.some(s => progress(plan, s, state.results).done > 0) },
        h('summary', {}, h('span', {}, 'Extra'), h('strong', {}, e.title), h('small', {}, `${done}/${e.sets.length}`)),
        e.note && h('p', { class: 'hint note' }, e.note),
        ...e.sets.map(s => setRow(plan, null, s)));
    }),
  );
}
