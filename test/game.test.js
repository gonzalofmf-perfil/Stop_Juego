import { once } from 'node:events';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { server } from '../server.js';
import { LETTERS, scoreCategory, startsWithLetter } from '../public/rules.js';

test('el abecedario y la puntuación distinguen la Ñ y agrupan plurales', () => {
  assert.equal(LETTERS.length, 27);
  assert.deepEqual(LETTERS.slice(13, 16), ['N', 'Ñ', 'O']);
  assert.equal(startsWithLetter('Águila', 'A'), true);
  assert.equal(startsWithLetter('Ñandú', 'N'), false);
  assert.equal(startsWithLetter('Ñandú', 'Ñ'), true);
  const words = ['Lápiz', 'lápices', 'ÁRBOL', 'árboles', 'ñandú', 'ñandúes', 'casa', 'casas', 'nandu'];
  assert.deepEqual(scoreCategory(words.map((word, index) => ({ word, valid: index !== 8 })))
    .map(row => row.points), [5, 5, 5, 5, 5, 5, 5, 5, 0]);
});

test('la sala sincroniza dos rondas, votos, clasificaciones, podio y revancha', { timeout: 20000 }, async t => {
  const streams = new AbortController();
  t.after(() => {
    streams.abort();
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;

  async function post(route, data, status = 200) {
    const response = await fetch(origin + '/api/' + route, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
  }

  async function subscribe({ code, token }) {
    const response = await fetch(origin + '/api/events?' + new URLSearchParams({ code, token }),
      { signal: streams.signal });
    assert.equal(response.status, 200);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    return async function waitFor(match) {
      while (true) {
        const end = buffer.indexOf('\n\n');
        if (end === -1) {
          const { value, done } = await reader.read();
          assert.equal(done, false, 'La conexión SSE debe seguir abierta');
          buffer += value;
          continue;
        }
        const event = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        if (!event.startsWith('data: ')) continue;
        const state = JSON.parse(event.slice(6));
        if (match(state)) return state;
      }
    };
  }

  const mainPage = await fetch(origin);
  assert.equal(mainPage.status, 200);
  assert.match(await mainPage.text(), /El juego de las palabras/);
  const ada = await post('create', { name: 'Ada' }, 201);
  assert.match(ada.code, /^\d{6}$/);
  const adaEvents = await subscribe(ada);
  const teo = await post('join', { code: ada.code, name: 'Teo' }, 201);
  const ana = await post('join', { code: ada.code, name: 'Ana' }, 201);
  const teoEvents = await subscribe(teo);
  const players = [ada, teo, ana];
  const lobby = await adaEvents(state => state.players.length === 3);

  async function act(player, state, type, extra = {}, status = 200) {
    const result = await post('action', {
      code: player.code, token: player.token, type, version: state.version, ...extra
    }, status);
    return result.state ?? result;
  }

  let state = await act(ada, lobby, 'start', { roundCount: 2, categories: ['Animal', 'Cosa'] });
  let previousLetter;
  for (const [index, spinner] of [ada, teo].entries()) {
    assert.equal(state.spinner, spinner.state.me);
    await act(ana, state, 'spin', {}, 400);
    state = await act(spinner, state, 'spin');
    const spinning = await teoEvents(event => event.phase === 'spinning' && event.round === index + 1);
    assert.deepEqual(spinning.spin, state.spin);
    state = await adaEvents(event => event.phase === 'answer' && event.round === index + 1);
    const letter = state.letter;
    assert.notEqual(letter, previousLetter);
    assert.equal(state.letters.includes(letter), false);
    previousLetter = letter;
    await act(ada, state, 'stop', { answers: ['', ''] }, 400);
    await act(teo, state, 'save', { answers: [letter + 'atos', letter + 'opa'] });
    await act(ana, state, 'save', { answers: [letter + 'óndor', '123'] });
    state = await act(ada, state, 'stop', { answers: [letter + 'ato', letter + 'inta'] });
    await act(ana, { version: state.version - 1 }, 'save', { answers: ['otro', 'otro'] }, 409);
    assert.deepEqual(state.review.rows.map(row => row.word), [letter + 'ato', letter + 'atos', letter + 'óndor']);
    for (const player of players) {
      state = await act(player, state, 'vote', { votes: player === ana ? [] : [ana.state.me] });
    }
    assert.equal(state.phase, 'verdict');
    assert.deepEqual(state.result.map(row => row.points), [5, 5, 0]);
    assert.match(state.result[2].reason, /mayoría/);
    state = await act(ada, state, 'next');
    for (const player of players) {
      state = await act(player, state, 'vote', { votes: player === teo ? [ada.state.me] : [] });
    }
    assert.deepEqual(state.result.map(row => row.points), [10, 10, 0]);
    state = await act(ada, state, 'next');
    assert.equal(state.phase, 'round');
    assert.deepEqual(state.players.map(player => player.points), [15, 15, 0]);
    state = await act(ada, state, 'next');
    assert.equal(state.phase, 'overall');
    assert.deepEqual(state.players.map(player => player.total), [15 * (index + 1), 15 * (index + 1), 0]);
    state = await act(ada, state, 'next');
  }
  assert.equal(state.phase, 'final');
  for (const player of players) state = await act(player, state, 'return');
  assert.equal(state.phase, 'lobby');
  state = await act(ada, state, 'start', { roundCount: 1, categories: ['Animal'] });
  assert.equal(state.phase, 'wheel');
  assert.deepEqual(state.letters, LETTERS);
  assert.deepEqual(state.players.map(player => player.total), [0, 0, 0]);
});
