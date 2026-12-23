import { test, expect } from '@playwright/test';
import { distinctTitles, resolveRound, type Poll } from '../lib/store';

function poll(): Poll {
  return {
    code: 'TEST', status: 'voting', options: ['A', 'B', 'C'], eliminated: [],
    winner: null, names: {}, nominations: {}, rounds: [{ votes: {} }],
  };
}

test('duplicates and skips cannot open voting with a placeholder', () => {
  const p = poll();
  p.nominations = { a: { title: 'Dune' }, b: { title: 'dune' }, c: { title: null } };
  expect(distinctTitles(p)).toEqual(['Dune']);
});

test('ties reset ballots, elimination preserves history and the last book wins', () => {
  const p = poll();
  p.rounds[0].votes = { a: 'A', b: 'B', c: 'C' };
  resolveRound(p);
  expect(p.options).toEqual(['A', 'B', 'C']);
  expect(p.rounds[1].votes).toEqual({});
  p.rounds[1].votes = { a: 'A', b: 'B', c: 'B' };
  resolveRound(p);
  expect(p.eliminated).toEqual(['C']);
  p.rounds[2].votes = { a: 'A', b: 'B', c: 'B' };
  resolveRound(p);
  expect(p.status).toBe('finished');
  expect(p.winner).toBe('B');
  expect(p.rounds[0].votes.c).toBe('C');
});

// Opt in only against an isolated local app with six signed-in storage states.
test('simultaneous members keep every nomination and vote', async ({ playwright }) => {
  const folder = process.env.BOOKCLUB_POLL_TEST_SESSIONS;
  test.skip(!folder, 'Requires six isolated test sessions');
  const clients = await Promise.all(Array.from({ length: 6 }, (_, i) =>
    playwright.request.newContext({
      baseURL: 'http://127.0.0.1:3312',
      storageState: `${folder}/${i}.json`,
    })
  ));
  const [host, member] = clients;
  const root = '/api/polls';
  let path = '';
  try {
    expect((await (await host.get(root)).json()).activeCode).toBeNull();
    const created = await host.post(root);
    expect(created.ok()).toBeTruthy();
    path = root + '/' + (await created.json()).code;
    const state = async () => (await host.get(path)).json();
    const titles = ['Dune', 'Foundation', 'Dracula'];
    const advance = { data: { phase: 'nominating', round: 1 } };
    expect((await member.patch(path, advance)).status()).toBe(403);
    expect((await host.patch(path, advance)).status()).toBe(409);
    const nominations = await Promise.all(clients.map((client, i) =>
      client.post(path, { data: {
        phase: 'nominating', round: 1, action: 'nominate', title: titles[i % 3],
      } })
    ));
    for (const response of nominations) expect(response.ok()).toBeTruthy();
    const poll: Poll = await state();
    expect(Object.keys(poll.nominations)).toHaveLength(6);
    expect((await host.patch(path, advance)).ok()).toBeTruthy();
    for (let offset = 0; offset < 3; offset++) {
      const votes = await Promise.all(clients.map((client, i) =>
        client.post(path, { data: {
          phase: 'voting', round: 1, action: 'vote', option: titles[(i + offset) % 3],
        } })
      ));
      for (const response of votes) expect(response.ok()).toBeTruthy();
      const round = (await state()).rounds[0];
      for (const [id, nomination] of Object.entries(poll.nominations)) {
        expect(round.votes[id]).toBe(titles[(titles.indexOf(nomination.title!) + offset) % 3]);
      }
    }
    const finish = { data: { phase: 'voting', round: 1 } };
    expect((await host.patch(path, finish)).ok()).toBeTruthy();
    expect((await host.patch(path, finish)).status()).toBe(409);
    expect((await state()).rounds).toHaveLength(2);
  } finally {
    if (path) await host.delete(path);
    await Promise.all(clients.map(client => client.dispose()));
  }
});
