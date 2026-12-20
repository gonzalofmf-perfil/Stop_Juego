import { createServer } from 'node:http';
import { randomInt, randomUUID } from 'node:crypto';
import { createSocket } from 'node:dgram';
import { readFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import { resolve } from 'node:path';
import { LETTERS, DEFAULT_CATEGORIES, SPIN_MS, startsWithLetter, scoreCategory } from './public/rules.js';

const rooms = new Map();
const IDLE_MS = 12 * 60 * 60 * 1000;
const MAX_PLAYERS = 24;
const assets = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/rules.js': ['rules.js', 'text/javascript; charset=utf-8']
};
const staticFiles = new Map(await Promise.all(Object.entries(assets).map(async ([route, [file, type]]) =>
  [route, { type, bytes: await readFile(new URL('./public/' + file, import.meta.url)) }]
)));

class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function assert(condition, message, status) {
  if (!condition) throw new GameError(message, status);
}

function addPlayer(room, name) {
  const clean = typeof name === 'string' ? name.trim().replace(/\s+/gu, ' ') : '';
  assert(clean && clean.length <= 24, 'Escribe un nombre de hasta 24 caracteres.');
  assert(room.players.length < MAX_PLAYERS, 'La sala está llena.');
  assert(!room.players.some(player => player.name.toLocaleLowerCase('es') === clean.toLocaleLowerCase('es')),
    'Ese nombre ya está en la sala.');
  const player = { id: randomUUID(), token: randomUUID(), name: clean, total: 0, points: 0 };
  room.players.push(player);
  return player;
}

function state(room, player) {
  const players = room.players.map(({ id, name, total, points }) => ({ id, name, total, points }));
  const answers = room.answers?.get(player.id) ?? [];
  const review = room.phase === 'review' ? {
    rows: room.players.map(({ id, name }) => ({ id, name, word: room.answers.get(id)[room.category] })),
    votes: [...(room.votes.get(player.id) ?? [])],
    submitted: room.votes.has(player.id),
    ready: room.votes.size
  } : null;
  return {
    code: room.code, phase: room.phase, version: room.version, revision: room.revision,
    serverTime: Date.now(), players,
    me: player.id, host: room.host, round: room.round, roundCount: room.roundCount,
    categories: room.categories, category: room.category, letters: room.letters,
    letter: room.letter, spinner: room.spinner, spin: room.spin,
    answers, review, result: room.phase === 'verdict' ? room.result : null,
    stoppedBy: room.stoppedBy,
    returned: room.returned ? [...room.returned] : []
  };
}

function sendState(response, room, player) {
  response.write('data: ' + JSON.stringify(state(room, player)) + '\n\n');
}

function publish(room) {
  room.updated = Date.now();
  room.revision++;
  for (const [response, player] of room.streams) {
    if (response.destroyed || response.writableLength > 256 * 1024) response.destroy();
    else sendState(response, room, player);
  }
}

function phase(room, next) {
  room.phase = next;
  room.version++;
}

function nextRound(room) {
  room.round++;
  room.category = 0;
  room.letter = null;
  room.spinner = room.players[(room.round - 1) % room.players.length].id;
  room.spin = null;
  room.stoppedBy = null;
  room.result = null;
  room.answers = new Map(room.players.map(player => [player.id, Array(room.categories.length).fill('')]));
  room.players.forEach(player => { player.points = 0; });
  phase(room, 'wheel');
}

function cleanAnswers(answers, length) {
  assert(Array.isArray(answers) && answers.length === length &&
    answers.every(word => typeof word === 'string' && word.length <= 80), 'Las respuestas no tienen el formato esperado.');
  return answers.map(word => word.trim());
}

function action(room, player, body) {
  const { type, version } = body;
  assert(version === room.version, 'La partida ya ha avanzado.', 409);

  if (type === 'leave') {
    assert(room.phase === 'lobby' || room.phase === 'final', 'La partida sigue en curso.');
    room.players = room.players.filter(member => member.id !== player.id);
    room.returned?.delete(player.id);
    for (const [response, member] of room.streams) {
      if (member.id === player.id) {
        room.streams.delete(response);
        response.end();
      }
    }
    if (!room.players.length) rooms.delete(room.code);
    else {
      if (player.id === room.host) {
        room.host = (room.players.find(member => room.returned?.has(member.id)) ?? room.players[0]).id;
      }
      if (room.phase === 'final' && room.returned.size === room.players.length) phase(room, 'lobby');
    }
    return;
  }

  if (type === 'return') {
    assert(room.phase === 'final', 'La partida sigue en curso.');
    room.returned.add(player.id);
    if (room.returned.size === room.players.length) phase(room, 'lobby');
    return;
  }

  if (type === 'start') {
    assert(room.phase === 'lobby' || (room.phase === 'final' && room.returned.has(player.id)), 'La partida ya está en curso.');
    assert(player.id === room.host, 'Solo quien creó la sala puede empezar.');
    const members = room.phase === 'final'
      ? room.players.filter(member => room.returned.has(member.id)) : room.players;
    assert(members.length >= 2, 'Se necesitan al menos dos jugadores.');
    const categories = Array.isArray(body.categories) ? body.categories.map(value =>
      typeof value === 'string' ? value.trim() : '') : [];
    assert(categories.length >= 1 && categories.length <= 12 &&
      categories.every(value => value && value.length <= 32) &&
      new Set(categories.map(value => value.toLocaleLowerCase('es'))).size === categories.length,
    'Elige entre 1 y 12 categorías distintas de hasta 32 caracteres.');
    assert(Number.isInteger(body.roundCount) && body.roundCount >= 1 && body.roundCount <= LETTERS.length,
      'Elige entre 1 y 27 rondas.');
    if (room.phase === 'final') {
      for (const [response, member] of room.streams) {
        if (!room.returned.has(member.id)) {
          room.streams.delete(response);
          response.end();
        }
      }
      room.players = members;
    }
    room.categories = categories;
    room.roundCount = body.roundCount;
    room.round = 0;
    room.letters = [...LETTERS];
    room.returned = null;
    room.players.forEach(member => { member.total = 0; });
    nextRound(room);
    return;
  }

  if (type === 'spin') {
    assert(room.phase === 'wheel' && room.spinner === player.id, 'Es el turno de otro jugador.');
    const index = randomInt(room.letters.length);
    room.spin = { index, start: Date.now() + 450, duration: SPIN_MS };
    phase(room, 'spinning');
    setTimeout(() => {
      room.letter = room.letters[index];
      room.letters.splice(index, 1);
      phase(room, 'answer');
      publish(room);
    }, SPIN_MS + 450 + 750).unref();
    return;
  }

  if (type === 'save' || type === 'stop') {
    assert(room.phase === 'answer', 'El tiempo para escribir ha terminado.', 409);
    const answers = cleanAnswers(body.answers, room.categories.length);
    if (type === 'stop') assert(answers.every(Boolean), 'Rellena todas las categorías para pulsar STOP.');
    room.answers.set(player.id, answers);
    if (type === 'stop') {
      room.stoppedBy = player.name;
      room.votes = new Map();
      phase(room, 'review');
    }
    return;
  }

  if (type === 'vote') {
    assert(room.phase === 'review' && !room.votes.has(player.id), 'Ya has enviado tu voto.');
    assert(Array.isArray(body.votes) && body.votes.length <= room.players.length &&
      body.votes.every(id => room.players.some(member => member.id === id)), 'Hay votos que no se reconocen.');
    room.votes.set(player.id, new Set(body.votes));
    if (room.votes.size === room.players.length) {
      const rows = room.players.map(({ id, name }) => {
        const word = room.answers.get(id)[room.category];
        const against = [...room.votes.values()].filter(votes => votes.has(id)).length;
        const reason = !word ? 'Sin respuesta'
          : !startsWithLetter(word, room.letter) ? 'No empieza por ' + room.letter
          : against > room.players.length / 2 ? 'Rechazada por mayoría' : '';
        return { id, name, word, valid: !reason, reason };
      });
      room.result = scoreCategory(rows);
      room.result.forEach(row => {
        room.players.find(member => member.id === row.id).points += row.points;
      });
      phase(room, 'verdict');
    }
    return;
  }

  assert(type === 'next' && player.id === room.host, 'Solo quien creó la sala puede continuar.');
  if (room.phase === 'verdict') {
    room.category++;
    if (room.category < room.categories.length) {
      room.votes = new Map();
      phase(room, 'review');
    } else {
      room.players.forEach(member => { member.total += member.points; });
      phase(room, 'round');
    }
  } else if (room.phase === 'round') {
    phase(room, 'overall');
  } else if (room.phase === 'overall' && room.round < room.roundCount) {
    nextRound(room);
  } else if (room.phase === 'overall') {
    room.returned = new Set();
    phase(room, 'final');
  } else {
    throw new GameError('No puedes avanzar desde esta pantalla.');
  }
}

async function readJson(request) {
  let data = '';
  request.setEncoding('utf8');
  for await (const chunk of request.iterator({ destroyOnReturn: false })) {
    data += chunk;
    if (data.length > 32768) {
      // Drain the request so the client can receive the 413 response.
      request.resume();
      throw new GameError('La solicitud es demasiado grande.', 413);
    }
  }
  try {
    const body = JSON.parse(data);
    if (body && typeof body === 'object' && !Array.isArray(body)) return body;
  } catch {
    // The response below covers malformed JSON.
  }
  throw new GameError('La solicitud no tiene el formato esperado.');
}

function json(response, status, value) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify(value));
}

function getRoom(code) {
  const room = rooms.get(code);
  assert(room, 'No encontramos esa sala. Revisa el código.', 404);
  return room;
}

async function localAddress() {
  const addresses = Object.values(networkInterfaces()).flat()
    .filter(address => address.family === 'IPv4' && !address.internal && !address.address.startsWith('169.254.'));
  if (addresses.length < 2) return addresses[0]?.address ?? null;

  return new Promise(resolve => {
    const socket = createSocket('udp4');
    function finish(address) {
      socket.close();
      resolve(addresses.find(entry => entry.address === address)?.address ?? null);
    }
    socket.once('error', () => finish(null));
    // Let the OS choose the default interface without sending a packet.
    socket.connect(9, '192.0.2.1', () => finish(socket.address().address));
  });
}

export const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Referrer-Policy', 'no-referrer');
  try {
    const url = new URL(request.url, 'http://localhost');
    const route = url.pathname;
    const file = staticFiles.get(route);
    if ((request.method === 'GET' || request.method === 'HEAD') && file) {
      response.writeHead(200, {
        'Content-Type': file.type, 'Cache-Control': 'no-cache',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'"
      });
      return response.end(request.method === 'HEAD' ? undefined : file.bytes);
    }
    if (request.method === 'GET' && route === '/api/local-address') {
      const peer = request.socket.remoteAddress;
      assert((peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1') &&
        /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(?::\d+)?$/i.test(request.headers.host ?? ''),
      'La dirección Wi-Fi solo se puede consultar desde el propio ordenador.', 403);
      return json(response, 200, { address: await localAddress() });
    }
    if (request.method === 'GET' && route === '/api/events') {
      const room = getRoom(url.searchParams.get('code'));
      const player = room.players.find(member => member.token === url.searchParams.get('token'));
      assert(player, 'Tu sesión ya no pertenece a esta sala.', 403);
      response.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no'
      });
      room.streams.set(response, player);
      sendState(response, room, player);
      const heartbeat = setInterval(() => response.write(': ping\n\n'), 15000);
      response.on('close', () => {
        room.streams.delete(response);
        clearInterval(heartbeat);
      });
      return;
    }
    if (request.method === 'POST' && ['/api/create', '/api/join', '/api/action'].includes(route)) {
      assert(request.headers['content-type']?.split(';')[0] === 'application/json', 'Se requiere JSON.', 415);
      const body = await readJson(request);
      if (route === '/api/create' || route === '/api/join') {
        let room;
        if (route === '/api/create') {
          assert(rooms.size < 1000, 'Hay demasiadas salas activas. Inténtalo más tarde.', 503);
          let code;
          do { code = String(randomInt(100000, 1000000)); } while (rooms.has(code));
          room = {
            code, phase: 'lobby', version: 0, revision: 0, players: [], streams: new Map(),
            round: 0, roundCount: 5, categories: DEFAULT_CATEGORIES, letters: [...LETTERS]
          };
        } else {
          room = getRoom(body.code);
          assert(room.phase === 'lobby', 'La partida ya está en curso. Espera a que termine.');
        }
        const player = addPlayer(room, body.name);
        if (route === '/api/create') {
          room.host = player.id;
          rooms.set(room.code, room);
        }
        publish(room);
        return json(response, 201, { code: room.code, token: player.token, state: state(room, player) });
      }
      const room = getRoom(body.code);
      const player = room.players.find(member => member.token === body.token);
      assert(player, 'Tu sesión ya no pertenece a esta sala.', 403);
      action(room, player, body);
      if (body.type !== 'save') publish(room);
      else room.updated = Date.now();
      return json(response, 200, body.type === 'leave' ? {} : { state: state(room, player) });
    }
    json(response, 404, { error: 'Ruta no encontrada.' });
  } catch (error) {
    if (error instanceof GameError) json(response, error.status, { error: error.message });
    else {
      console.error(error);
      json(response, 500, { error: 'Ha ocurrido un error. Inténtalo de nuevo.' });
    }
  }
});

setInterval(() => {
  for (const [code, room] of rooms) {
    if (Date.now() - room.updated > IDLE_MS && !room.streams.size) rooms.delete(code);
  }
}, 60000).unref();

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const port = Number(process.env.PORT ?? 3000);
  server.once('error', error => {
    if (error.code === 'EADDRINUSE') {
      console.error(`El puerto ${port} está ocupado. Si STOP ya está abierto, entra en http://localhost:${port}.`);
      const alternative = port === 3001 ? 3002 : 3001;
      console.error(`Para usar otro puerto en PowerShell, ejecuta $env:PORT = "${alternative}"; npm start`);
    } else {
      console.error('No se pudo iniciar STOP.', error.message);
    }
    process.exitCode = 1;
  });
  server.listen(port, '0.0.0.0', async () => {
    const activePort = server.address().port;
    console.log('Abre STOP en http://localhost:' + activePort);
    const address = await localAddress();
    if (address) console.log(`Desde otro dispositivo en la misma red: http://${address}:${activePort}`);
  });
}
