import { allSets, isoDate, type Plan } from './plan';
import { state, update, type Solution } from './store';

const HOST = 'https://lichess.org';
const CLIENT_ID = 'schach-trainingsplan-pwa';
const PENDING = 'trainingsplan.login';
const BATCH = 20;

const redirectUri = () => location.origin + location.pathname;
const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const random = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

async function api(path: string, init: RequestInit = {}): Promise<Response> {
  const res = await fetch(HOST + path, { ...init, headers: { ...init.headers, Authorization: `Bearer ${state.auth?.token}` } });
  if (res.status === 401) {
    update(s => (s.auth = null));
    throw new Error('Die Lichess-Anmeldung ist abgelaufen. Bitte neu anmelden.');
  }
  if (res.status === 429) throw new Error('Lichess bremst gerade. Bitte in einer Minute noch einmal versuchen.');
  if (!res.ok) throw new Error(`Lichess antwortet mit Fehler ${res.status}.`);
  return res;
}

/** Anmeldung per OAuth mit PKCE. Dafür braucht es weder Registrierung noch Server. */
export async function login(): Promise<void> {
  const verifier = random();
  const check = random();
  sessionStorage.setItem(PENDING, JSON.stringify({ verifier, check }));
  const challenge = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  location.href = `${HOST}/oauth?${new URLSearchParams({
    response_type: 'code', client_id: CLIENT_ID, redirect_uri: redirectUri(), scope: 'puzzle:read puzzle:write',
    code_challenge_method: 'S256', code_challenge: challenge, state: check,
  })}`;
}

/** Rückkehr von Lichess verarbeiten. Liefert true, wenn eine Anmeldung abgeschlossen wurde. */
export async function finishLogin(): Promise<boolean> {
  const params = new URLSearchParams(location.search);
  if (!params.has('code') && !params.has('error')) return false;
  const pending = JSON.parse(sessionStorage.getItem(PENDING) ?? 'null');
  sessionStorage.removeItem(PENDING);
  history.replaceState(null, '', location.pathname + '#/einstellungen');
  if (params.has('error')) throw new Error('Die Anmeldung bei Lichess wurde abgebrochen.');
  if (!pending || pending.check !== params.get('state')) throw new Error('Die Anmeldung passt nicht zu diesem Browser. Bitte neu versuchen.');
  const res = await fetch(`${HOST}/api/token`, { method: 'POST', body: new URLSearchParams({
    grant_type: 'authorization_code', code: params.get('code')!, code_verifier: pending.verifier,
    redirect_uri: redirectUri(), client_id: CLIENT_ID,
  }) });
  if (!res.ok) throw new Error('Lichess hat die Anmeldung nicht bestätigt.');
  const token: string = (await res.json()).access_token;
  const account = await fetch(`${HOST}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
  const user: string = account.ok ? (await account.json()).username : 'Lichess';
  update(s => (s.auth = { token, user }));
  return true;
}

export async function logout(): Promise<void> {
  await api('/api/token', { method: 'DELETE' }).catch(() => {});
  update(s => (s.auth = null));
}

let running: Promise<void> | null = null;

/** Meldet offene Lösungen. Was nicht ankommt, bleibt in der Warteschlange. */
export function sync(): Promise<void> {
  return (running ??= flush().finally(() => (running = null)));
}

async function flush(): Promise<void> {
  while (state.auth && state.queue.length) {
    const batch: Solution[] = state.queue.slice(0, BATCH);
    await api('/api/puzzle/batch/mix?nb=0', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ solutions: batch }),
    });
    const sent = new Set(batch.map(b => b.id));
    update(s => (s.queue = s.queue.filter(q => !sent.has(q.id))));
  }
}

/** Holt Taktik-Ergebnisse aus der Puzzle-Aktivität, z. B. auf einem neuen Gerät. */
export async function restore(plan: Plan): Promise<number> {
  await sync();
  const since = state.start ? new Date(`${state.start}T00:00`).getTime() : Date.now() - 180 * 86_400_000;
  const text = await (await api(`/api/puzzle/activity?since=${since}`)).text();
  const setOf = new Map(allSets(plan).flatMap(s => (s.type === 'puzzles' ? s.puzzles.map(p => [p.id, s.id] as const) : [])));
  const rounds = text.split('\n').filter(Boolean).map(l => JSON.parse(l) as { date: number; win: boolean; puzzle: { id: string } });
  let added = 0;
  update(s => {
    let earliest = Infinity;
    for (const r of rounds) {
      const set = setOf.get(r.puzzle.id);
      if (!set) continue;
      earliest = Math.min(earliest, r.date);
      const own = (s.results[set] ??= {});
      if (own[r.puzzle.id]) continue;
      own[r.puzzle.id] = { win: r.win, at: r.date };
      added++;
    }
    if (!s.start && earliest < Infinity) s.start = isoDate(new Date(earliest));
  });
  return added;
}
