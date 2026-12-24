import { h } from './dom';
import { importExtra, removeExtra } from './extras';
import { login, logout, restore, sync } from './lichess';
import { ratedToggle, type View } from './play';
import type { Extra, Plan } from './plan';
import { state, update } from './store';

export function settings(plan: Plan, message = ''): View {
  const el = h('main', { class: 'page settings' });
  const note = h('p', { class: 'status', role: 'status' }, message);
  const run = async (busy: string, job: () => Promise<string>) => {
    el.querySelectorAll('button').forEach(b => (b.disabled = true));
    note.textContent = busy;
    const text = await job().catch(e => (e instanceof TypeError ? 'Keine Verbindung zu Lichess.' : (e as Error).message));
    paint(text);
  };

  const setImported = (own: Extra[]) => (plan.extras = [...(plan.extras ?? []).filter(e => e.bundled), ...own]);

  const paint = (text: string) => {
    note.textContent = text;
    const waiting = state.queue.length;
    el.replaceChildren(
      h('div', { class: 'top' }, h('h1', {}, 'Einstellungen'), h('a', { class: 'button quiet', href: '#/' }, '← Übersicht')),
      note,
      h('h2', {}, 'Training'),
      h('label', { class: 'field' }, 'Trainingsbeginn', h('input', { type: 'date', value: state.start ?? '',
        onchange: (e: Event) => update(s => (s.start = (e.target as HTMLInputElement).value || null)) })),
      h('small', {}, 'Wird beim ersten Set automatisch gesetzt. Danach richten sich nur die empfohlenen Tage.'),
      h('label', { class: 'toggle' }, h('input', { type: 'checkbox', checked: state.autoNext,
        onchange: (e: Event) => update(s => (s.autoNext = (e.target as HTMLInputElement).checked)) }),
      'Nach richtiger Lösung automatisch weiter'),
      h('h2', {}, 'Lichess'),
      state.auth
        ? h('div', {},
          h('p', {}, 'Angemeldet als ', h('strong', {}, state.auth.user), '. Taktik-Ergebnisse erscheinen in der Puzzle-Aktivität.'),
          ratedToggle(),
          h('small', {}, 'Gilt für die nächsten Aufgaben. Ohne Haken wird das Ergebnis gespeichert, das Rating bleibt gleich.'),
          h('div', { class: 'actions' },
            waiting > 0 && h('button', { class: 'button', onclick: () => run('Wird gemeldet …', async () => { await sync(); return 'Alles gemeldet.'; }) },
              `${waiting} offene Ergebnisse melden`),
            h('button', { class: 'button', onclick: () => run('Wird geholt, das kann eine Minute dauern …', async () => {
              const n = await restore(plan);
              return n ? `${n} Ergebnisse übernommen.` : 'Keine neuen Ergebnisse gefunden.';
            }) }, 'Fortschritt von Lichess holen'),
            h('button', { class: 'button', onclick: () => run('Wird abgemeldet …', async () => { await logout(); return 'Abgemeldet.'; }) }, 'Abmelden')))
        : h('div', {},
          h('p', {}, 'Mit Anmeldung landen die Taktik-Ergebnisse in deiner Puzzle-Aktivität und lassen sich auf andere Geräte holen. Ohne Anmeldung bleibt alles in diesem Browser.'),
          waiting > 0 && h('p', { class: 'hint' }, `${waiting} bisherige Ergebnisse werden nach der Anmeldung gemeldet.`),
          h('button', { class: 'button primary', onclick: () => run('Weiter zu Lichess …', async () => { await login(); return ''; }) }, 'Mit Lichess anmelden')),
      h('p', { class: 'hint' }, 'Wiederholungen, Strategiepartien und eigene Extra-Sets werden nur in diesem Browser gespeichert.'),
      h('h2', {}, 'Eigene Extra-Sets'),
      h('p', {}, 'Zusätzliche Aufgaben aus einer Datei. Sie bleiben auf diesem Gerät und werden nicht an Lichess gemeldet.'),
      ...(plan.extras ?? []).filter(e => !e.bundled).map(e => h('div', { class: 'field' }, e.title,
        h('button', { class: 'button', onclick: () => {
          if (!confirm(`„${e.title}“ entfernen? Der Fortschritt bleibt erhalten, falls du die Datei wieder importierst.`)) return;
          setImported(removeExtra(e.id));
          paint(`„${e.title}“ entfernt.`);
        } }, 'Entfernen'))),
      h('label', { class: 'button file' }, 'Datei importieren', h('input', { type: 'file', onchange: (ev: Event) => {
        const file = (ev.target as HTMLInputElement).files?.[0];
        if (file) void run('Wird importiert …', async () => {
          const extra = importExtra(await file.text());
          setImported(extra.all);
          return `„${extra.added.title}“ importiert. Du findest es unten in der Übersicht.`;
        });
      } })),
    );
  };
  paint(message);
  return { el };
}
