// Durchlauf im Browser gegen den gebauten Stand:  npm run e2e  (vorher npm run build)
// Einzelne Tests:  npm run e2e -- Offline
// Lichess wird nachgebildet, es gehen keine Anfragen hinaus.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Chess } from 'chessops/chess';
import { chessgroundDests } from 'chessops/compat';
import { parseFen } from 'chessops/fen';
import { parseUci } from 'chessops/util';
import { chromium } from 'playwright';
import { preview } from 'vite';

const shots = process.env.SHOTS;
const plan = JSON.parse(readFileSync('public/plan.json', 'utf8'));
const sets = Object.fromEntries(plan.weeks.flatMap(w => w.sets).map(s => [s.id, s]));
const server = await preview({ preview: { port: 4179, strictPort: true }, logLevel: 'error' });
const URL_ = 'http://localhost:4179/';
const browser = await chromium.launch();

async function open({ viewport = { width: 1180, height: 820 }, state, ...opts } = {}) {
  const ctx = await browser.newContext({ viewport, ...opts });
  const lichess = { solved: [], activity: '', fail: false, calls: [] };
  await ctx.route('https://lichess.org/**', async route => {
    const req = route.request();
    const url = new URL(req.url());
    lichess.calls.push(`${req.method()} ${url.pathname}`);
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (url.pathname === '/oauth') {
      lichess.oauth = Object.fromEntries(url.searchParams);
      return route.fulfill({ status: 302, headers: { location: `${url.searchParams.get('redirect_uri')}?code=abc&state=${url.searchParams.get('state')}` } });
    }
    if (lichess.fail) return route.abort();
    const json = body => route.fulfill({ status: 200, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname === '/api/token') return json({ access_token: 'tok' });
    if (url.pathname === '/api/account') return json({ username: 'Testkonto' });
    if (url.pathname === '/api/puzzle/activity') return route.fulfill({ status: 200, headers: cors, body: lichess.activity });
    if (url.pathname.startsWith('/api/puzzle/batch/')) {
      lichess.solved.push(...req.postDataJSON().solutions);
      return json({ puzzles: [], rounds: [] });
    }
    return route.fulfill({ status: 404, headers: cors });
  });
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.errors = [];
  page.on('pageerror', e => page.errors.push(e.message));
  if (state) await page.addInitScript(s => localStorage['trainingsplan.v1'] ??= JSON.stringify(s), state);
  await page.goto(URL_);
  await page.waitForSelector('.week');
  return { ctx, page, lichess };
}

const saved = page => page.evaluate(() => JSON.parse(localStorage['trainingsplan.v1'] ?? '{}'));

async function move(page, uci) {
  const board = page.locator('.board cg-board');
  await page.waitForFunction(() => document.querySelector('.board .cg-wrap.manipulable'));
  const box = await board.boundingBox();
  const black = await page.locator('.board .cg-wrap.orientation-black').count();
  const at = sq => {
    let x = sq.charCodeAt(0) - 97, y = 8 - Number(sq[1]);
    if (black) [x, y] = [7 - x, 7 - y];
    return [box.x + (x + 0.5) * box.width / 8, box.y + (y + 0.5) * box.height / 8];
  };
  await page.mouse.click(...at(uci.slice(0, 2)));
  await page.mouse.click(...at(uci.slice(2, 4)));
  if (uci[4]) await page.getByRole('button', { name: { q: 'Dame', n: 'Springer', r: 'Turm', b: 'Läufer' }[uci[4]] }).click();
}

const position = (page, n, total) => page.getByText(`${n} / ${total}`, { exact: true }).waitFor();

async function solve(page, moves, from = 1) {
  for (let i = from; i < moves.length; i += 2) {
    // Zug des Gegners abwarten: Die Zugnummer im Verlauf entspricht der Zahl der gespielten Züge
    await page.waitForFunction(() => document.querySelector('.nav button:last-child').disabled);
    await page.waitForTimeout(i === 1 ? 900 : 750);
    await move(page, moves[i]);
  }
}

const shot = async (page, name) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

const tests = {
  async 'Set durchspielen: automatisch weiter, Fehler, Abschluss, Status bleibt'() {
    const { page } = await open();
    await shot(page, '1-start');
    assert.equal((await saved(page)).start ?? null, null);
    const set = sets['W01-Mo'];
    await page.locator('.resume').click();
    for (const [i, p] of set.puzzles.entries()) {
      await position(page, i + 1, 10);
      if (i === 1) { // falsch, dann Lösung zeigen: kein automatisches Weiter
        await page.getByRole('button', { name: 'Lösung zeigen' }).click();
        await page.getByText('Im Erstversuch nicht gelöst').waitFor({ timeout: 15000 });
        await shot(page, '2-fehler');
        await page.getByRole('button', { name: 'Weiter' }).click();
        continue;
      }
      await solve(page, p.moves);
      if (i === 3) { // Neuladen mitten im Set setzt beim nächsten offenen Eintrag fort
        await position(page, 5, 10);
        await page.reload();
      }
    }
    await page.getByRole('heading', { name: 'Set abgeschlossen' }).waitFor();
    await page.getByText('9 von 10').waitFor();
    await shot(page, '3-auswertung');
    await page.getByRole('link', { name: 'Zur Übersicht' }).click();
    assert.match(await page.locator('[data-set=W01-Mo]').innerText(), /heute[\s\S]*abgeschlossen[\s\S]*10\/10 · 9 von 10/);
    assert.match(await page.locator('.resume').innerText(), /Weiter: Woche 1, Strategie/);
    await shot(page, '4-uebersicht');
    assert.equal((await saved(page)).queue.length, 10);
    return page;
  },

  async 'Falscher Zug zählt als Fehler, danach weiter lösbar; Übung ändert nichts'() {
    const p = sets['W01-Mo'].puzzles[0];
    const { page } = await open();
    await page.goto(`${URL_}#/set/W01-Mo`);
    await page.waitForTimeout(1100);
    const wrong = wrongMove(p);
    await move(page, wrong);
    await page.getByText('Das ist es nicht').waitFor();
    await page.waitForTimeout(600);
    await solve(page, p.moves);
    await page.getByText('Im Erstversuch nicht gelöst').waitFor();
    assert.equal((await saved(page)).results['W01-Mo'][p.id].win, false);
    await page.goto(`${URL_}#/ueben/W01-Mo/${p.id}`);
    await page.getByText('zählt nicht').waitFor();
    await solve(page, p.moves);
    await position(page, 2, 10);
    const s = await saved(page);
    assert.equal(s.results['W01-Mo'][p.id].win, false);
    assert.equal(s.queue.length, 1);
    return page;
  },

  async 'Umwandlung mit Figurenauswahl'() {
    const all = Object.values(sets).filter(s => s.type === 'puzzles');
    const [set, p] = all.flatMap(s => s.puzzles.map(q => [s, q])).find(([, q]) => q.moves.some((m, i) => i % 2 && m[4]));
    const { page } = await open();
    await page.goto(`${URL_}#/ueben/${set.id}/${p.id}`);
    await solve(page, p.moves);
    await page.getByText('Gelöst!').waitFor();
    return page;
  },

  async 'Strategiepartie durchspielen'() {
    const set = sets['W01-Strategie'];
    const { page } = await open({ viewport: { width: 820, height: 1180 } });
    await page.goto(`${URL_}#/set/${set.id}`);
    await page.getByText('Nimm dir 15 Minuten').waitFor();
    await shot(page, '5-strategie');
    await page.getByRole('button', { name: /Weiter/ }).click();
    for (const tp of set.game.turningPoints) {
      await page.getByText(tp.question).waitFor();
      await solve(page, set.game.moves.slice(tp.ply, tp.ply + tp.count), 0);
      await page.getByText(tp.explanation).waitFor();
      await page.getByRole('button', { name: /Weiter/ }).click();
    }
    await page.getByRole('heading', { name: 'Plan für Weiß' }).waitFor();
    await page.getByRole('button', { name: 'Wendepunkt 1' }).click();
    assert.equal(await page.locator('.comment').innerText(), set.game.turningPoints[0].explanation);
    await shot(page, '6-aufloesung');
    await page.getByRole('button', { name: 'Abschließen' }).click();
    await page.getByText('3 von 3').waitFor();
    return page;
  },

  async 'Anmeldung, Melden mit und ohne Rating, Ausfall, Holen auf neuem Gerät'() {
    const [a, b, c] = sets['W01-Mo'].puzzles;
    const { page, lichess } = await open();
    await page.goto(`${URL_}#/einstellungen`);
    await page.getByRole('button', { name: 'Mit Lichess anmelden' }).click();
    await page.getByText('Testkonto').waitFor();
    assert.equal(lichess.oauth.scope, 'puzzle:read puzzle:write');
    assert.equal(page.url(), `${URL_}#/einstellungen`);
    await shot(page, '7-einstellungen');
    await page.goto(`${URL_}#/set/W01-Mo`);
    await solve(page, a.moves);
    await position(page, 2, 10);
    await page.getByLabel(/Rating werten/).check();
    lichess.fail = true;
    await solve(page, b.moves);
    await position(page, 3, 10);
    assert.deepEqual(lichess.solved, [{ id: a.id, win: true, rated: false }]);
    assert.equal((await saved(page)).queue.length, 1);
    lichess.fail = false;
    await solve(page, c.moves);
    await position(page, 4, 10);
    assert.deepEqual(lichess.solved.slice(1), [{ id: b.id, win: true, rated: true }, { id: c.id, win: true, rated: true }]);

    const other = await open({ state: { auth: { token: 'tok', user: 'Testkonto' } } });
    const day = Date.UTC(2026, 11, 28, 12);
    other.lichess.activity = [[a, true, day], [b, false, day + 1], [{ id: 'xxxxx' }, true, 5]]
      .map(([p, win, date]) => JSON.stringify({ date, win, puzzle: { id: p.id } })).join('\n') + '\n';
    await other.page.goto(`${URL_}#/einstellungen`);
    await other.page.getByRole('button', { name: 'Fortschritt von Lichess holen' }).click();
    await other.page.getByText('2 Ergebnisse übernommen').waitFor();
    const s = await saved(other.page);
    assert.equal(s.start, '2026-12-28');
    assert.equal(s.results['W01-Mo'][b.id].win, false);
    return page;
  },

  async 'Brettgröße: Standard, ziehen, merken, zurücksetzen; Tablet unverändert'() {
    const p = sets['W01-Mo'].puzzles[0];
    const { page } = await open({ viewport: { width: 1920, height: 1080 } });
    const width = async () => Math.round((await page.locator('.board').boundingBox()).width);
    await page.goto(`${URL_}#/ueben/W01-Mo`);
    await page.waitForSelector('.board');
    assert.equal(await width(), 600);
    await shot(page, '10-desktop');
    const drag = async d => {
      const b = await page.locator('.resize').boundingBox();
      await page.mouse.move(b.x + 14, b.y + 14);
      await page.mouse.down();
      await page.mouse.move(b.x + 14 + d, b.y + 14 + d, { steps: 5 });
      await page.mouse.up();
    };
    await drag(-150);
    assert.equal(await width(), 450);
    await solve(page, p.moves); // Klicks treffen auch nach der Größenänderung
    await position(page, 2, 10);
    await page.reload();
    await page.waitForSelector('.board');
    assert.equal(await width(), 450);
    await page.locator('.resize').dblclick();
    assert.equal(await width(), 600);
    const tablet = await open({ viewport: { width: 1180, height: 820 }, hasTouch: true, isMobile: true });
    await tablet.page.goto(`${URL_}#/ueben/W01-Mo`);
    await tablet.page.waitForSelector('.board');
    assert.ok((await tablet.page.locator('.board').boundingBox()).width > 750);
    assert.equal(await tablet.page.locator('.resize').isVisible(), false);
    return page;
  },

  async 'Extra-Set importieren, lösen, Fehler sammeln, nichts an Lichess melden'() {
    const file = process.env.EXTRA ?? 'tests/extra-beispiel.json';
    const extra = JSON.parse(readFileSync(file, 'utf8'));
    const main = extra.sets.find(s => s.id === extra.sets.at(-1).of[0]);
    const [first, second] = main.puzzles;
    const { page, lichess } = await open({ state: { auth: { token: 'tok', user: 'Testkonto' } } });
    await page.goto(`${URL_}#/einstellungen`);
    await page.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{}') });
    await page.getByText('kein gültiges Extra-Set').waitFor();
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByText('importiert. Du findest').waitFor();
    await page.reload();
    await page.getByRole('link', { name: '← Übersicht' }).click();
    await page.locator('.extra', { hasText: extra.title }).locator('summary').click();
    await shot(page, '11-extra');
    await page.locator(`[data-set="${main.id}"]`).click();
    await solve(page, first.moves, 0);
    await position(page, 2, main.puzzles.length);
    assert.equal(await page.getByLabel(/Rating werten/).count(), 0);
    await page.getByRole('button', { name: 'Lösung zeigen' }).click();
    await page.getByText('Im Erstversuch nicht gelöst').waitFor();
    const s = await saved(page);
    assert.deepEqual(Object.values(s.results[main.id]).map(r => r.win), [true, false]);
    assert.equal(s.queue.length, 0);
    assert.deepEqual(lichess.solved, []);
    await page.goto(`${URL_}#/set/${extra.sets.at(-1).id}`);
    await position(page, 1, 1);
    await solve(page, second.moves, 0);
    await page.getByRole('link', { name: 'Zur Übersicht' }).click();
    assert.match(await page.locator('.resume').innerText(), /Woche 1, Taktik · Mittel/);
    return page;
  },

  async 'Mitgelieferte Extra-Sets werden an Lichess gemeldet'() {
    const [quiet, end] = JSON.parse(readFileSync('public/extras.json', 'utf8'));
    const { page, lichess } = await open({ state: { auth: { token: 'tok', user: 'Testkonto' } } });
    assert.deepEqual(await page.locator('.extra summary strong').allInnerTexts(), ['Stille Züge', 'Endspiele']);
    await page.locator('.extra summary').first().click();
    await shot(page, '12-extras');
    for (const e of [quiet, end]) {
      await page.goto(`${URL_}#/set/${e.sets[0].id}`);
      await solve(page, e.sets[0].puzzles[0].moves);
      await position(page, 2, 10);
    }
    assert.deepEqual(lichess.solved.map(s => s.id), [quiet, end].map(e => e.sets[0].puzzles[0].id));
    return page;
  },

  async 'Offline nach dem ersten Besuch, Handy und dunkel'() {
    const { ctx, page } = await open({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    await page.waitForFunction(async () => (await (await caches.open('trainingsplan-v1')).keys()).length >= 4);
    await ctx.setOffline(true);
    await page.reload();
    await page.waitForSelector('.week');
    await shot(page, '8-handy');
    await page.goto(`${URL_}#/set/W02-Do`);
    await page.waitForTimeout(1000);
    await shot(page, '9-handy-aufgabe');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    return page;
  },
};

// Irgendein erlaubter, aber falscher Zug in der Ausgangsstellung der Aufgabe
function wrongMove(p) {
  const pos = Chess.fromSetup(parseFen(p.fen).unwrap()).unwrap();
  pos.play(parseUci(p.moves[0]));
  return [...chessgroundDests(pos)].flatMap(([o, ds]) => ds.map(d => o + d)).find(m => m !== p.moves[1] && !/[18]$/.test(m));
}

const selected = Object.entries(tests).filter(([name]) => name.includes(process.argv[2] ?? ''));
const results = await Promise.allSettled(selected.map(async ([name, fn]) => {
  const page = await fn();
  assert.deepEqual(page.errors, [], 'Fehler auf der Seite');
  return name;
}));
selected.forEach(([name], i) => {
  const r = results[i];
  console.log(r.status === 'fulfilled' ? '✓' : '✗', name, r.status === 'rejected' ? `\n   ${r.reason.stack?.slice(0, 900)}` : '');
});
await browser.close();
await server.close();
process.exit(results.some(r => r.status === 'rejected') ? 1 : 0);
