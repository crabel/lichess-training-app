import './style.css';
import { h } from './dom';
import { overview } from './overview';
import type { Plan } from './plan';

const app = document.getElementById('app')!;
let plan: Plan;

function render(): void {
  app.replaceChildren(overview(plan));
  window.scrollTo(0, 0);
}

async function start(): Promise<void> {
  try {
    const res = await fetch('./plan.json');
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    plan = await res.json();
  } catch (e) {
    app.replaceChildren(h('p', { class: 'error' }, `Der Trainingsplan konnte nicht geladen werden (${e}).`));
    return;
  }
  window.addEventListener('hashchange', render);
  render();
}
void start();
