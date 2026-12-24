import './style.css';
import { h } from './dom';
import { allExtras } from './extras';
import { finishLogin, sync } from './lichess';
import { overview } from './overview';
import { emptySet, playPuzzles, summary, type View } from './play';
import { findSet, progress, type Plan } from './plan';
import { settings } from './settings';
import { state } from './store';
import { playStrategy } from './strategy';

const app = document.getElementById('app')!;
let plan: Plan;
let view: View | null = null;
let message = '';

const report = () => void sync().catch(() => {}); // bleibt in der Warteschlange

function route(): View {
  const [page, id, item] = location.hash.replace(/^#\//, '').split('/');
  if (page === 'einstellungen') {
    const text = message;
    message = '';
    return settings(plan, text);
  }
  const set = id ? findSet(plan, id) : undefined;
  if (set) {
    const p = progress(plan, set, state.results);
    if (page === 'fertig') return summary(plan, set);
    if (page === 'set' && p.status === 'done') return summary(plan, set);
    if (page === 'set' || page === 'ueben') {
      if (!p.total) return emptySet(plan, set);
      if (set.type === 'strategy') return playStrategy(plan, set, page === 'ueben');
      return playPuzzles(plan, set, page === 'ueben', item, report);
    }
  }
  return { el: overview(plan) };
}

function render(): void {
  view?.destroy?.();
  view = route();
  app.replaceChildren(view.el);
  window.scrollTo(0, 0);
}

async function start(): Promise<void> {
  try {
    const res = await fetch('./plan.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    plan = { ...(await res.json()), extras: await allExtras() };
  } catch (e) {
    app.replaceChildren(h('p', { class: 'error' }, `Der Trainingsplan konnte nicht geladen werden (${e}).`));
    return;
  }
  try {
    if (await finishLogin()) message = 'Angemeldet.';
  } catch (e) {
    message = (e as Error).message;
  }
  window.addEventListener('hashchange', render);
  window.addEventListener('online', report);
  render();
  report();
}
void start();

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready).then(reg => {
    // Beim ersten Besuch ist alles schon geladen, bevor der Service Worker läuft: jetzt nachtragen
    const loaded = performance.getEntriesByType('resource').map(r => r.name)
      .filter(u => u.startsWith(location.origin) && !u.includes('?'));
    reg.active?.postMessage({ type: 'precache', urls: [location.origin + location.pathname, ...new Set(loaded)] });
  });
  void navigator.storage?.persist?.(); // Fortschritt soll nicht automatisch aufgeräumt werden
}
