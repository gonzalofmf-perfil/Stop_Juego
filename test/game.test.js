import { once } from 'node:events';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { server } from '../server.js';
import { isPhone } from '../public/device.js';
import { LETTERS, scoreCategory, startsWithLetter } from '../public/rules.js';

const phone = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 14) Chrome/131.0 Mobile Safari/537.36' };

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

test('la sala sincroniza expulsiones, reconexiones, incorporaciones, dos rondas y revancha', { timeout: 20000 }, async t => {
  const streams = new AbortController();
  t.after(() => {
    streams.abort();
    server.closeAllConnections();
    return new Promise(resolve => server.close(resolve));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  assert.equal(isPhone(phone['User-Agent']), true);
  assert.equal(isPhone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), true);
  assert.equal(isPhone('Mozilla/5.0 (Windows NT 10.0; Win64; x64)'), false);
  assert.equal((await fetch(origin + '/health')).status, 200);
  const manifest = await fetch(origin + '/manifest.webmanifest').then(response => response.json());
  assert.equal(manifest.display, 'standalone');
  for (const { src, sizes } of manifest.icons) {
    const icon = await fetch(origin + src);
    assert.equal(icon.headers.get('content-type'), 'image/png');
    const png = Buffer.from(await icon.arrayBuffer());
    assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20), sizes);
  }
  const desktop = await fetch(origin + '/api/create', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Ada' })
  });
  assert.equal(desktop.status, 403);

  async function post(route, data, status = 200) {
    const response = await fetch(origin + '/api/' + route, {
      method: 'POST', headers: { ...phone, 'Content-Type': 'application/json' }, body: JSON.stringify(data)
    });
    const body = await response.json();
    assert.equal(response.status, status, JSON.stringify(body));
    return body;
  }

  async function subscribe({ code, token }, signal = streams.signal) {
    const response = await fetch(origin + '/api/events?' + new URLSearchParams({ code, token }),
      { headers: phone, signal: AbortSignal.any([signal, streams.signal]) });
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
  let teo = await post('join', { code: ada.code, name: 'Teo' }, 201);
  const ana = await post('join', { code: ada.code, name: 'Ana' }, 201);
  const eli = await post('join', { code: ada.code, name: 'Eli' }, 201);
  const lostConnection = new AbortController();
  let teoEvents = await subscribe(teo, lostConnection.signal);
  const lobby = await adaEvents(state => state.players.length === 4);
  const inspect = () => fetch(origin + '/api/room?' + new URLSearchParams({ code: ada.code }), { headers: phone }).then(response => response.json());

  async function act(player, state, type, extra = {}, status = 200) {
    const result = await post('action', {
      code: player.code, token: player.token, type, version: state.version, ...extra
    }, status);
    return result.state ?? result;
  }

  assert.equal((await inspect()).inProgress, false);
  await act(teo, lobby, 'kick', { playerId: eli.state.me }, 400);
  let state = await act(ada, lobby, 'kick', { playerId: eli.state.me });
  assert.equal(state.players.length, 3);
  assert.equal((await fetch(origin + '/api/events?' + new URLSearchParams({ code: eli.code, token: eli.token }), { headers: phone })).status, 403);
  state = await act(ada, state, 'start', { roundCount: 2, categories: ['Animal', 'Cosa'] });
  await act(ada, state, 'kick', { playerId: ana.state.me }, 400);
  await post('join', { code: ada.code, name: 'Luz' }, 409);
  const luz = await post('join', { code: ada.code, name: 'Luz', mode: 'new' }, 201);
  assert.equal(luz.state.phase, 'queued');
  const luzEvents = await subscribe(luz);
  assert.equal((await luzEvents(event => event.phase === 'queued')).round, 1);
  await act(luz, state, 'spin', {}, 400);
  let previousLetter;
  for (let index = 0; index < 2; index++) {
    const spinner = index === 0 ? ada : teo;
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
    if (index === 0) {
      const recovery = { code: ada.code, mode: 'returning', playerId: teo.state.me };
      assert.equal((await inspect()).inProgress, true);
      await post('join', recovery, 409);
      lostConnection.abort();
      for (let retry = 0; retry < 20; retry++) {
        const player = (await inspect()).players.find(player => player.id === teo.state.me);
        if (!player.connected) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      const previousToken = teo.token;
      teo = await post('join', recovery, 201);
      assert.notEqual(teo.token, previousToken);
      assert.deepEqual(teo.state.answers, [letter + 'atos', letter + 'opa']);
      await act({ ...teo, token: previousToken }, state, 'save', { answers: ['otro', 'otro'] }, 403);
      teoEvents = await subscribe(teo);
      await act(luz, state, 'save', { answers: [letter + 'ebra', letter + 'asco'] }, 400);
    } else {
      await post('join', { code: ada.code, name: 'Mar', mode: 'new' }, 409);
      await act(luz, state, 'save', { answers: [letter + 'ebra', letter + 'asco'] });
    }
    await act(ana, state, 'save', { answers: [letter + 'óndor', '123'] });
    state = await act(ada, state, 'stop', { answers: [letter + 'ato', letter + 'inta'] });
    await act(ana, { version: state.version - 1 }, 'save', { answers: ['otro', 'otro'] }, 409);
    const players = index === 0 ? [ada, teo, ana] : [ada, teo, ana, luz];
    assert.deepEqual(state.review.rows.map(row => row.word), [letter + 'ato', letter + 'atos', letter + 'óndor',
      ...(index ? [letter + 'ebra'] : [])]);
    for (const player of players) {
      state = await act(player, state, 'vote', { votes: player === ana ? [] : [ana.state.me] });
    }
    assert.equal(state.phase, 'verdict');
    assert.deepEqual(state.result.map(row => row.points), index ? [5, 5, 0, 10] : [5, 5, 0]);
    assert.match(state.result[2].reason, /mayoría/);
    state = await act(ada, state, 'next');
    for (const player of players) {
      state = await act(player, state, 'vote', { votes: player === teo ? [ada.state.me] : [] });
    }
    assert.deepEqual(state.result.map(row => row.points), index ? [10, 10, 0, 10] : [10, 10, 0]);
    state = await act(ada, state, 'next');
    assert.equal(state.phase, 'round');
    assert.deepEqual(state.players.map(player => player.points), index ? [15, 15, 0, 20] : [15, 15, 0]);
    state = await act(ada, state, 'next');
    assert.equal(state.phase, 'overall');
    assert.deepEqual(state.players.map(player => player.total), index ? [30, 30, 0, 20] : [15, 15, 0]);
    state = await act(ada, state, 'next');
    if (index === 0) {
      const admitted = await luzEvents(event => event.phase === 'wheel' && event.round === 2);
      assert.equal(admitted.players.find(player => player.id === luz.state.me).total, 0);
    }
  }
  assert.equal(state.phase, 'final');
  for (const player of [ada, teo, ana, luz]) state = await act(player, state, 'return');
  assert.equal(state.phase, 'lobby');
  state = await act(ada, state, 'start', { roundCount: 1, categories: ['Animal'] });
  assert.equal(state.phase, 'wheel');
  assert.deepEqual(state.letters, LETTERS);
  assert.deepEqual(state.players.map(player => player.total), [0, 0, 0, 0]);
});
