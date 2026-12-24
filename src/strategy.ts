import { Board } from './board';
import { h, linkify } from './dom';
import { Line } from './line';
import { setTitle, type View } from './play';
import { strategySteps, type Plan, type StrategySet } from './plan';
import { Solver } from './solver';
import { beginTraining, record, state } from './store';

const names = (step: string) => step === 'start' ? 'Ausgangsstellung' : step === 'solution' ? 'Auflösung' : `Wendepunkt ${step.slice(2)}`;
const block = (title: string, text: string) => text && h('div', {}, h('h2', {}, title), h('p', {}, text));
const list = (title: string, items: string[]) => items.length > 0 &&
  h('div', {}, h('h2', {}, title), h('ul', {}, ...items.map(i => h('li', {}, ...linkify(i)))));

/** Musterpartie in drei Teilen: Ausgangsstellung beurteilen, Wendepunkte finden, Auflösung. */
export function playStrategy(plan: Plan, set: StrategySet, practice: boolean): View {
  const { game } = set;
  const steps = strategySteps(set);
  const el = h('main', { class: 'play' });
  let destroy = () => {};

  const lineTo = (ply: number) => {
    const line = new Line(game.fen, game.moves.slice(0, ply));
    while (!line.finished) line.advance();
    return line;
  };
  const done = (step: string, win: boolean) => {
    if (!practice) record(set.id, step, { win, at: Date.now() }, false);
  };

  const show = (index: number) => {
    destroy();
    const step = steps[index];
    const next = h('button', { class: 'button primary', onclick: () => {
      if (!step.startsWith('wp')) done(step, true);
      if (index + 1 < steps.length) show(index + 1);
      else location.hash = `#/fertig/${set.id}`;
    } }, index + 1 < steps.length ? `Weiter: ${names(steps[index + 1])}` : 'Abschließen');

    let board: Board;
    let body: HTMLElement;
    if (step.startsWith('wp')) {
      const tp = game.turningPoints[Number(step.slice(2)) - 1];
      const explanation = h('p', {});
      next.hidden = true;
      const solver = new Solver(
        { fen: lineTo(tp.ply).current.fen, moves: game.moves.slice(tp.ply, tp.ply + tp.count), opponentFirst: false },
        { onResult: win => done(step, win), onFinish: () => { explanation.textContent = tp.explanation; next.hidden = false; } });
      board = solver.board;
      destroy = () => solver.destroy();
      body = h('div', {}, h('p', {}, tp.question), h('p', { class: 'hint' }, 'Gesucht ist der Partiezug. Formuliere zuerst den Plan in einem Satz.'),
        solver.status, solver.board.nav, explanation, h('div', { class: 'actions' }, solver.giveUp, next));
    } else if (step === 'start') {
      const line = lineTo(game.start);
      board = new Board(line, game.side);
      destroy = () => board.destroy();
      body = h('div', {}, board.nav,
        h('p', {}, `Die Struktur ist entstanden, ${line.turn === 'white' ? 'Weiß' : 'Schwarz'} ist am Zug.`),
        h('p', {}, 'Nimm dir 15 Minuten, schriftlich und ohne Engine:'),
        h('ol', {}, h('li', {}, 'Wer steht besser und warum? Achte auf Schwächen, Bauernhebel, gute und schlechte Figuren.'),
          h('li', {}, 'Ein Plan für Weiß.'), h('li', {}, 'Ein Plan für Schwarz.')),
        h('div', { class: 'actions' }, next));
    } else {
      board = new Board(lineTo(game.moves.length), game.side);
      destroy = () => board.destroy();
      const comment = h('p', { class: 'comment' });
      board.onView = i => {
        const tp = game.turningPoints.find(t => t.ply + 1 === i);
        comment.textContent = tp?.explanation ?? (i === game.start ? 'Hier beginnt die Struktur.' : '');
      };
      board.view(game.start);
      body = h('div', {}, board.nav, comment, h('div', { class: 'jumps' },
        h('button', { class: 'button', onclick: () => board.view(game.start) }, 'Struktur'),
        ...game.turningPoints.map((t, i) => h('button', { class: 'button', onclick: () => board.view(t.ply + 1) }, `Wendepunkt ${i + 1}`))),
        h('div', { class: 'actions' }, next),
        block('Lehre', game.lesson), block('Plan für Weiß', game.planWhite), block('Plan für Schwarz', game.planBlack),
        block('Warum?', game.why), block('Andere Pläne', game.alternatives),
        list('Literatur', game.books), list('Videos', game.videos), game.source && h('small', {}, `Quelle: ${game.source}`));
    }
    el.replaceChildren(board.el, h('section', { class: 'panel' },
      h('div', { class: 'top' }, h('a', { class: 'button quiet', href: '#/' }, '← Übersicht'), h('span', {}, `${index + 1} / ${steps.length}`)),
      h('h1', {}, setTitle(plan, set)), h('p', {}, h('strong', {}, game.title), ` · ${set.info}`),
      h('h2', {}, names(step)), body));
    window.scrollTo(0, 0);
  };

  if (!practice) beginTraining();
  show(practice ? 0 : Math.max(0, steps.findIndex(s => !state.results[set.id]?.[s])));
  return { el, destroy: () => destroy() };
}
