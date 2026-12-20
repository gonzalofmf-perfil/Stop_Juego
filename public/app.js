import { LETTERS, SPIN_MS } from './rules.js';

const app = document.querySelector('#app');
const toast = document.querySelector('#toast');
const params = new URLSearchParams(location.search);
const inviteCode = /^\d{6}$/.test(params.get('sala') ?? '') ? params.get('sala') : '';
let screen = inviteCode ? 'join' : 'home';
let game = null;
let session;
let events;
let presenceTimer;
let toastTimer;
let animation;
let letters = [...LETTERS];
let soloSpin = null;
let soloLetter = '';
let draft = [];
let pending = null;
let saving = false;
let acting = false;
let selected = new Set();
let lobbySettings = null;
let disconnected = false;
let joiningRoom = null;
let joinMode = '';

const icons = {
  wheel: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M12 3v7m0 4v7M3 12h7m4 0h7M5.6 5.6l5 5m2.8 2.8 5 5m0-12.8-5 5m-2.8 2.8-5 5"/>',
  people: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.9M16 3.2a4 4 0 0 1 0 7.6"/><circle cx="9" cy="7" r="4"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  back: '<path d="M20 12H5m6-6-6 6 6 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  hash: '<path d="M10 3 6 21M18 3l-4 18M4 9h17M3 15h17"/>',
  share: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/>',
  trophy: '<path d="M8 21h8m-4-4v4M7 4h10v7a5 5 0 0 1-10 0V4Zm0 2H3v2a4 4 0 0 0 4 4m10-6h4v2a4 4 0 0 1-4 4"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const host = () => game.me === game.host;
const nameOf = id => game.players.find(player => player.id === id)?.name ?? '';
const tag = value => '<span class="kicker"><i></i>' + escape(value) + '</span>';
const back = target => '<button class="back" data-go="' + target + '">' + icon('back') + ' Volver</button>';
const heading = (label, title, copy = '') => '<div class="section-heading">' + tag(label) +
  '<h1>' + escape(title) + '</h1>' + (copy ? '<p>' + escape(copy) + '</p>' : '') + '</div>';
const button = (label, action, style = 'primary', disabled = false) =>
  '<button class="button ' + style + '" data-action="' + action + '"' + (disabled ? ' disabled' : '') + '>' + escape(label) +
  (style === 'primary' ? icon('arrow') : '') + '</button>';
const next = (label = 'Siguiente') => host() ? button(label, 'next')
  : '<p class="waiting">Esperando a que ' + escape(nameOf(game.host)) + ' continúe.</p>';

function home() {
  return `<section class="hero">
    <div class="hero-content">
      ${tag('EL CLÁSICO DE LETRAS')}
      <h1>STOP<span>!</span></h1>
      <p>Una letra, varias categorías y una carrera por rellenarlas. ¿Quién dirá STOP primero?</p>
    </div>
    <div class="hero-art" aria-hidden="true">
      <span class="orbit orbit-one"></span><span class="orbit orbit-two"></span><span class="orbit orbit-three"></span>
      <span class="spark spark-one">✦</span><span class="spark spark-two">✦</span>
      <span class="tile tile-a">A</span><span class="tile tile-n">Ñ</span><span class="tile tile-z">Z</span>
    </div>
  </section>
  <section class="mode-section" aria-label="Modos de juego">
    <h2>¿Cómo quieres jugar?</h2>
    <div class="mode-grid">
      ${mode('solo', 'wheel', 'Solo ruleta', 'Gira el abecedario y saca letras sin repetir.', 'lime')}
      ${mode('multi', 'people', 'Jugar desde el móvil', 'Crea una sala o únete con el código de tus amigos.', 'violet')}
    </div>
  </section>
  <footer class="home-footer"><span><i></i> ABECEDARIO ESPAÑOL</span><span>27 LETRAS · DE LA A A LA Z</span></footer>`;
}

function mode(target, glyph, title, copy, color) {
  return `<button class="mode-card ${color}" data-go="${target}">
    <span class="mode-icon">${icon(glyph)}</span>
    <span class="mode-copy"><strong>${title}</strong><small>${copy}</small></span>
    <span class="mode-arrow">${icon('arrow')}</span>
  </button>`;
}

function multi() {
  return back('home') + heading('MULTIJUGADOR', 'Jugar desde el móvil', 'Cada persona juega desde su propio dispositivo.') +
    '<div class="mode-grid">' + mode('create', 'plus', 'Crear una partida', 'Abre una sala y comparte su código.', 'lime') +
    mode('join', 'hash', 'Unirse a una partida', 'Entra con el código de seis cifras de tus amigos.', 'violet') + '</div>';
}

function nameForm(id, label) {
  return `<form id="${id}" class="panel form-panel">
    <label for="name">Tu nombre</label>
    <input id="name" name="name" maxlength="24" autocomplete="nickname" placeholder="Escribe tu nombre" required>
    <button class="button primary" type="submit">${label} ${icon('arrow')}</button>
  </form>`;
}

function joining() {
  if (!joiningRoom) {
    return back('multi') + heading('MULTIJUGADOR', 'Unirse a una partida') +
      `<form id="find-room" class="panel form-panel">
        <label for="code">Código de la sala</label>
        <input id="code" name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="000000" value="${inviteCode}" required>
        <button class="button primary" type="submit">Continuar ${icon('arrow')}</button>
      </form>`;
  }
  const label = 'SALA ' + joiningRoom.code;
  if (!joiningRoom.inProgress) return back('join') + heading(label, 'Unirse a una partida') + nameForm('join-name', 'Entrar en la sala');
  if (joinMode === 'returning') {
    const available = joiningRoom.players.some(player => !player.connected);
    return back('join-options') + heading(label, 'Retomar mi partida',
      'Selecciona el nombre con el que estabas jugando. Si sigue conectado, cierra la pestaña anterior y actualiza la lista.') +
      `<form id="rejoin" class="panel form-panel">
        <label for="player">Tu nombre en esta partida</label>
        <select id="player" name="playerId" required>
          <option value="">Elige tu nombre</option>
          ${joiningRoom.players.map(player => '<option value="' + escape(player.id) + '"' +
            (player.connected ? ' disabled' : '') + '>' + escape(player.name) + (player.connected ? ' · conectado' : '') + '</option>').join('')}
        </select>
        <button class="button primary" type="submit" ${available ? '' : 'disabled'}>Retomar partida ${icon('arrow')}</button>
        <button class="button secondary" type="button" data-action="refresh-players">Actualizar jugadores</button>
      </form>`;
  }
  if (joinMode === 'new') {
    return back('join-options') + heading(label, 'Soy nuevo', joiningRoom.canJoinNext
      ? 'Podrás jugar a partir de la siguiente ronda.' : 'Esta es la última ronda. Podrás unirte en la próxima partida.') +
      (joiningRoom.canJoinNext ? nameForm('join-name', 'Entrar en la sala') : '');
  }
  return back('join') + heading(label, '¿Ya estabas jugando?', 'La partida ya ha empezado.') +
    '<div class="mode-grid">' + mode('join-returning', 'people', 'Ya estaba jugando', 'Recupera tu lugar con el nombre que usaste.', 'lime') +
    mode('join-new', 'plus', 'Soy nuevo', 'Entra con tu nombre y espera a la siguiente ronda.', 'violet') + '</div>';
}

function wheel(solo) {
  const spin = solo ? soloSpin : game.spin;
  const available = solo ? letters : game.letters;
  const canSpin = solo || game.me === game.spinner;
  const title = solo ? 'Solo ruleta' : 'Ronda ' + game.round + ' de ' + game.roundCount;
  const result = solo ? soloLetter : '';
  return (solo ? back('home') : '') + heading(solo ? 'RULETA' : 'TURNO DE RULETA', title,
    solo ? '' : canSpin ? 'Te toca girar la ruleta.' : 'Le toca girar a ' + nameOf(game.spinner) + '.') +
    `<div class="panel wheel-panel">
      <div class="wheel-wrap"><span class="wheel-pointer" aria-hidden="true"></span>
        <canvas id="wheel" width="800" height="800" role="img" aria-label="Ruleta con las letras disponibles"></canvas>
      </div>
      <div class="wheel-controls">
        <output id="wheel-result" class="wheel-result" aria-live="polite">${escape(result || (available.length ? '' : 'Han salido todas las letras.'))}</output>
        <p class="subtle">${available.length} de ${LETTERS.length} letras disponibles</p>
        ${canSpin ? button(spin ? 'Girando…' : 'Girar ruleta', solo ? 'solo-spin' : 'spin', 'primary', !!spin || !available.length)
          : '<p class="waiting">' + (spin ? 'Girando…' : 'Esperando el giro.') + '</p>'}
        ${solo ? button('Reiniciar letras', 'solo-reset', 'secondary', !!spin || available.length === LETTERS.length) : ''}
      </div>
      <div class="letter-bank" aria-label="Letras de la ruleta">${LETTERS.map(letter =>
        '<span class="' + (available.includes(letter) ? '' : 'used') + '">' + letter + '</span>').join('')}</div>
    </div>`;
}

function lobby() {
  const waitingForReturn = game.phase === 'final';
  const members = waitingForReturn ? game.players.filter(player => game.returned.includes(player.id)) : game.players;
  const settings = lobbySettings ?? { rounds: game.roundCount, categories: game.categories.join('\n') };
  return heading('MULTIJUGADOR', 'Sala de espera', 'Comparte el código con quienes vayan a jugar.') +
    `<div class="lobby-grid">
      <div class="panel lobby-panel">
        <h2>Código de la sala</h2><div class="room-code">${game.code}</div>
        <button class="button secondary" data-action="invite">${icon('share')} Copiar enlace</button>
        <h2 class="players-title">Jugadores <span>${members.length}</span></h2>
        <ul class="players">${members.map(player => '<li><span class="avatar">' + escape([...player.name][0].toLocaleUpperCase('es')) +
          '</span><strong>' + escape(player.name) + '</strong><small>' +
          (player.id === game.host ? 'Anfitrión' : player.id === game.me ? 'Tú' : '') + '</small>' +
          (host() && game.phase === 'lobby' && player.id !== game.me ?
            '<button type="button" class="button secondary remove-player" data-kick="' + player.id +
              '" aria-label="Quitar a ' + escape(player.name) + ' de la sala">Quitar</button>' : '') + '</li>').join('')}</ul>
        ${waitingForReturn ? '<p class="waiting">Esperando a que los demás vuelvan de la clasificación.</p>' : ''}
      </div>
      ${host() ? `<form id="settings" class="panel form-panel">
        <h2>Configurar partida</h2>
        <label for="round-count">Número de rondas</label>
        <input id="round-count" name="rounds" type="number" min="1" max="27" required value="${escape(settings.rounds)}">
        <label for="categories">Categorías <small>Una por línea</small></label>
        <textarea id="categories" name="categories" rows="5" required>${escape(settings.categories)}</textarea>
        <button class="button primary" type="submit" ${members.length < 2 ? 'disabled' : ''}>Empezar partida ${icon('arrow')}</button>
        ${members.length < 2 ? '<p class="subtle">Se necesitan al menos dos jugadores.</p>' : ''}
      </form>` : '<div class="panel lobby-panel"><h2>La partida empezará pronto</h2><p class="waiting">El anfitrión elige las rondas y las categorías.</p></div>'}
    </div>`;
}

function answering() {
  return heading('RONDA ' + game.round + ' DE ' + game.roundCount, '¡A escribir!', 'Rellena todas las categorías para pulsar STOP.') +
    `<div class="panel answers-panel"><table class="answer-table">
      <thead><tr><th scope="col">Letra</th>${game.categories.map(category => '<th scope="col">' + escape(category) + '</th>').join('')}</tr></thead>
      <tbody><tr><td class="fixed-letter" data-label="Letra">${game.letter}</td>${game.categories.map((category, index) =>
        '<td data-label="' + escape(category) + '"><input type="text" data-word="' + index + '" aria-label="' + escape(category) +
        '" maxlength="80" autocomplete="off" value="' + escape(draft[index]) + '" placeholder="Escribe aquí"></td>').join('')}</tr></tbody>
      </table></div>
      <div class="stop-wrap"><button class="stop" type="button" data-action="stop" ${draft.every(word => word.trim()) ? '' : 'disabled'}>STOP</button></div>`;
}

function review() {
  const { rows, submitted, ready } = game.review;
  return heading('CATEGORÍA ' + (game.category + 1) + ' DE ' + game.categories.length + ' · LETRA ' + game.letter,
    game.categories[game.category], 'Marca las palabras que consideres inválidas y pulsa Siguiente para enviar tu voto.') +
    `<div class="panel review-panel"><ul class="review-list">${rows.map(row =>
      `<li><label class="vote-row ${selected.has(row.id) ? 'selected' : ''}">
        <span><small>${escape(row.name)}</small><strong>${escape(row.word || 'Sin respuesta')}</strong></span>
        <input type="checkbox" data-vote="${row.id}" aria-label="Marcar respuesta de ${escape(row.name)} como inválida"
          ${selected.has(row.id) ? 'checked' : ''} ${!row.word || submitted ? 'disabled' : ''}>
      </label></li>`).join('')}</ul>
      <div class="panel-actions">${submitted
        ? '<p class="waiting">Votos enviados: ' + ready + ' de ' + game.players.length + '.</p>'
        : button('Siguiente', 'vote')}</div></div>`;
}

function verdict() {
  return heading('REVISIÓN · LETRA ' + game.letter, game.categories[game.category], 'Resultado de la votación.') +
    `<div class="panel review-panel"><ul class="review-list">${game.result.map(row =>
      `<li class="result-row"><span><small>${escape(row.name)}</small><strong>${escape(row.word || 'Sin respuesta')}</strong>
        ${row.reason ? '<small class="invalid">Palabra no válida · ' + escape(row.reason) + '</small>' : ''}</span>
        <span class="points ${row.valid ? '' : 'invalid'}">${row.points} pts</span></li>`).join('')}</ul>
      <div class="panel-actions">${next(game.category + 1 === game.categories.length ? 'Ver puntos de la ronda' : 'Siguiente categoría')}</div></div>`;
}

function ranking(players, key) {
  return '<ol class="ranking">' + players.map((player, index) => {
    const position = players.findIndex(member => member[key] === player[key]) + 1;
    return '<li><span class="rank-number">' + position + '</span><strong>' + escape(player.name) +
      '</strong><span class="points">' + player[key] + ' pts</span></li>';
  }).join('') + '</ol>';
}

function scores() {
  const key = game.phase === 'round' ? 'points' : 'total';
  const players = [...game.players].sort((a, b) => b[key] - a[key]);
  if (game.phase === 'final') {
    const positions = players.slice(0, 3);
    const podium = positions.map((player, index) => {
      const position = positions.findIndex(member => member.total === player.total) + 1;
      return '<div class="podium-place place-' + (index + 1) + '"><strong>' + escape(player.name) +
        '</strong><span>' + player.total + ' pts</span><div>' + position + 'º</div></div>';
    }).join('');
    return heading('FIN DE PARTIDA', 'Clasificación final', 'La partida ha terminado.') +
      '<div class="panel score-panel"><div class="podium" aria-label="Podio">' + podium + '</div>' +
      ranking(players, key) + '<div class="panel-actions">' + button('Volver a la sala', 'return') + '</div></div>';
  }
  const round = game.phase === 'round';
  return heading(round ? 'PUNTOS DE LA RONDA' : 'PUNTOS ACUMULADOS',
    round ? 'Ronda ' + game.round + ': Letra ' + game.letter : 'Clasificación general') +
    '<div class="panel score-panel">' + ranking(players, key) +
    '<div class="panel-actions">' + next(round ? 'Ver clasificación general' :
      game.round === game.roundCount ? 'Ver podio' : 'Siguiente ronda') + '</div></div>';
}

function gameView() {
  switch (game.phase) {
    case 'queued': return heading('SALA ' + game.code, 'Esperando a la siguiente ronda',
      'Ya estás en la sala. Empezarás a jugar en la ronda ' + (game.round + 1) + ' de ' + game.roundCount + '.') +
      button('Salir de la sala', 'leave', 'secondary');
    case 'lobby': return lobby();
    case 'wheel':
    case 'spinning': return wheel(false);
    case 'answer': return answering();
    case 'review': return review();
    case 'verdict': return verdict();
    case 'final': return game.returned.includes(game.me) ? lobby() : scores();
    default: return scores();
  }
}

function render() {
  cancelAnimationFrame(animation);
  const views = { home, multi, create: () => back('multi') + heading('MULTIJUGADOR', 'Crear una partida') +
    nameForm('create-entry', 'Crear sala'), join: joining, solo: () => wheel(true) };
  const connection = game ? '<div class="connection"><span>Sala ' + game.code +
    '</span><span id="connection-status">' + (disconnected ? 'Reconectando…' : 'En directo') + '</span></div>' : '';
  app.innerHTML = connection + (game ? gameView() : views[screen]());
  const canvas = document.querySelector('#wheel');
  if (canvas) animateWheel(canvas);
}

function animateWheel(canvas) {
  const context = canvas.getContext('2d');
  const available = game ? game.letters : letters;
  const spin = game ? game.spin : soloSpin;
  const size = canvas.width;
  const center = size / 2;
  const radius = center - 13;
  const tau = Math.PI * 2;
  const slice = tau / Math.max(available.length, 1);
  const colors = ['#bfff5f', '#b69cff', '#ffbd76', '#f7a9cf', '#91e0ec', '#e7eaaf'];
  const image = document.createElement('canvas');
  image.width = image.height = size;
  const art = image.getContext('2d');
  art.translate(center, center);
  if (!available.length) {
    art.beginPath();
    art.arc(0, 0, radius, 0, tau);
    art.fillStyle = '#282334';
    art.fill();
    art.fillStyle = '#f2ecff';
    art.font = 'bold 120px system-ui';
    art.textAlign = 'center';
    art.textBaseline = 'middle';
    art.fillText(soloLetter, 0, 0);
  }
  available.forEach((letter, index) => {
    const angle = -Math.PI / 2 + index * slice;
    art.beginPath();
    art.moveTo(0, 0);
    art.arc(0, 0, radius, angle - slice / 2, angle + slice / 2);
    art.closePath();
    art.fillStyle = colors[index % colors.length];
    art.fill();
    art.strokeStyle = '#18131e';
    art.lineWidth = 2;
    art.stroke();
    art.save();
    art.rotate(angle + Math.PI / 2);
    art.fillStyle = '#211829';
    art.font = '900 ' + Math.min(88, 34 + slice * 60) + 'px system-ui';
    art.textAlign = 'center';
    art.textBaseline = 'middle';
    art.fillText(letter, 0, -radius * .82);
    art.restore();
  });
  if (available.length) {
    art.beginPath();
    art.arc(0, 0, 66, 0, tau);
    art.fillStyle = '#18131e';
    art.fill();
    art.strokeStyle = '#fff';
    art.lineWidth = 5;
    art.stroke();
    art.fillStyle = '#bfff5f';
    art.font = '900 45px system-ui';
    art.textAlign = 'center';
    art.textBaseline = 'middle';
    art.fillText('S!', 0, 2);
  }
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw() {
    const progress = spin ? Math.min(1, Math.max(0, (Date.now() - spin.start) / spin.duration)) : 0;
    const eased = 1 - (1 - progress) ** 4;
    const angle = spin ? tau * 6 - spin.index * slice : 0;
    context.clearRect(0, 0, size, size);
    context.save();
    context.translate(center, center);
    context.rotate(angle * (reducedMotion ? Number(progress === 1) : eased));
    context.drawImage(image, -center, -center);
    context.restore();
    if (spin && progress < 1) animation = requestAnimationFrame(draw);
    else if (spin) {
      const result = document.querySelector('#wheel-result');
      if (result) result.textContent = available[spin.index];
      if (!game) {
        animation = requestAnimationFrame(function finish() {
          if (Date.now() < spin.start + spin.duration + 650) {
            animation = requestAnimationFrame(finish);
            return;
          }
          soloLetter = letters.splice(spin.index, 1)[0];
          soloSpin = null;
          render();
        });
      }
    }
  }
  draw();
}

function notify(message) {
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4200);
}

async function post(endpoint, data) {
  const response = await fetch('/api/' + endpoint, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const body = await response.json();
  if (!response.ok) throw Object.assign(new Error(body.error), { status: response.status });
  return body;
}

async function findRoom(code) {
  const response = await fetch('/api/room?' + new URLSearchParams({ code }));
  const room = await response.json();
  if (!response.ok) throw new Error(room.error);
  return room;
}

function enter(payload) {
  session = { code: payload.code, token: payload.token };
  sessionStorage.setItem('stop-session', JSON.stringify(session));
  apply(payload.state);
  connect();
}

async function invitationUrl(code) {
  const url = new URL(location.pathname, location.origin);
  if (['localhost', '127.0.0.1', '0.0.0.0', '[::1]'].includes(url.hostname)) {
    const response = await fetch('/api/local-address');
    const address = response.ok ? (await response.json()).address : null;
    if (!address) throw new Error('No se pudo encontrar la IP del ordenador. Abre STOP desde su IP de la Wi-Fi para compartir el enlace.');
    url.hostname = address;
  }
  url.searchParams.set('sala', code);
  return url.href;
}

function apply(updated) {
  if (!session || updated.code !== session.code || (game && updated.revision <= game.revision)) return;
  const previous = game;
  if (updated.spin && updated.phase === 'spinning') {
    updated.spin.start += Date.now() - updated.serverTime;
  }
  game = updated;
  if (game.phase === 'answer' && previous?.version !== game.version) draft = [...game.answers];
  if (game.phase === 'review' && (previous?.version !== game.version || game.review.submitted)) {
    selected = new Set(game.review.votes);
  }
  if (game.phase === 'answer' && previous?.version === game.version) return;
  if (game.phase === 'spinning' && previous?.version === game.version) return;
  const focus = document.activeElement?.id;
  const positions = focus === 'categories' ?
    [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
  render();
  if (focus === 'categories' || focus === 'round-count') {
    const input = document.getElementById(focus);
    input?.focus();
    if (positions) input?.setSelectionRange(...positions);
  }
}

function connect() {
  events?.close();
  clearInterval(presenceTimer);
  const stream = new EventSource('/api/events?' + new URLSearchParams(session));
  events = stream;
  presenceTimer = setInterval(pingPresence, 10000);
  stream.onmessage = ({ data }) => {
    disconnected = false;
    apply(JSON.parse(data));
    const status = document.querySelector('#connection-status');
    if (status) status.textContent = 'En directo';
  };
  stream.addEventListener('removed', ({ data }) => {
    if (events !== stream) return;
    leave('home');
    notify(JSON.parse(data));
  });
  stream.onerror = () => {
    disconnected = true;
    const status = document.querySelector('#connection-status');
    if (status) status.textContent = 'Reconectando…';
    if (stream.readyState === EventSource.CLOSED && events === stream) {
      leave('home');
      notify('La sesión de la sala ha caducado o ya ha empezado otra partida.');
    }
  };
}

function pingPresence() {
  if (events?.readyState === EventSource.OPEN) {
    void post('presence', session).catch(() => {});
  }
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden) pingPresence();
});

function leave(target) {
  events?.close();
  clearInterval(presenceTimer);
  events = null;
  game = null;
  session = null;
  pending = null;
  lobbySettings = null;
  joiningRoom = null;
  joinMode = '';
  disconnected = false;
  sessionStorage.removeItem('stop-session');
  screen = target;
  if (target === 'home' && inviteCode) history.replaceState(null, '', location.pathname);
  render();
}

async function saveDraft() {
  if (saving || !pending) return;
  saving = true;
  const update = pending;
  pending = null;
  try {
    await post('action', update);
  } catch (error) {
    if (session?.token === update.token && game?.phase === 'answer' &&
        game.version === update.version && error.status !== 409) {
      notify('No se pudo guardar una respuesta. Vuelve a editarla o pulsa STOP para enviarla.');
    }
  } finally {
    saving = false;
    if (pending) void saveDraft();
  }
}

async function sendAction(type, extra = {}) {
  if (acting || !session || !game) return;
  acting = true;
  const version = game.version;
  try {
    const { state } = await post('action', { ...session, type, version, ...extra });
    if (type === 'leave') leave('home');
    else apply(state);
  } catch (error) {
    if (error.status !== 409 || game?.version === version) notify(error.message);
  } finally {
    acting = false;
  }
}

app.addEventListener('input', event => {
  const input = event.target;
  if (input.form?.id === 'settings') {
    lobbySettings = { rounds: input.form.elements.rounds.value, categories: input.form.elements.categories.value };
  } else if (input.id === 'code') {
    input.value = input.value.replace(/\D/g, '');
  } else if (input.dataset.word !== undefined && game?.phase === 'answer') {
    draft[Number(input.dataset.word)] = input.value;
    document.querySelector('.stop').disabled = !draft.every(word => word.trim());
    pending = { ...session, type: 'save', version: game.version, answers: [...draft] };
    void saveDraft();
  }
});

app.addEventListener('change', event => {
  const input = event.target;
  if (!input.dataset.vote || game?.phase !== 'review') return;
  if (input.checked) selected.add(input.dataset.vote);
  else selected.delete(input.dataset.vote);
  input.closest('label').classList.toggle('selected', input.checked);
});

app.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  if (form.id === 'settings') {
    await sendAction('start', {
      roundCount: Number(fields.get('rounds')),
      categories: String(fields.get('categories')).split(/\r?\n/).map(line => line.trim()).filter(Boolean)
    });
  } else if (['create-entry', 'find-room', 'join-name', 'rejoin'].includes(form.id)) {
    const submit = form.querySelector('[type=submit]');
    submit.disabled = true;
    try {
      if (form.id === 'find-room') {
        const room = await findRoom(fields.get('code'));
        if (!form.isConnected) return;
        joiningRoom = room;
        joinMode = '';
        render();
      } else {
        const data = Object.fromEntries(fields);
        const payload = form.id === 'create-entry' ? await post('create', data)
          : await post('join', { ...data, code: joiningRoom.code, mode: joinMode });
        enter(payload);
      }
    } catch (error) {
      notify(error.message);
      if (error.status === 409 && joiningRoom && form.isConnected) {
        const wasInProgress = joiningRoom.inProgress;
        try {
          joiningRoom = await findRoom(joiningRoom.code);
          if (!wasInProgress || !joiningRoom.inProgress) joinMode = '';
          if (form.isConnected) render();
        } catch {
          // Keep the original error visible if the refresh fails.
        }
      }
    } finally {
      submit.disabled = false;
    }
  }
});

document.addEventListener('click', async event => {
  const control = event.target.closest('button');
  if (!control) return;
  if (control.dataset.kick) {
    const name = nameOf(control.dataset.kick);
    if (confirm('¿Quitar a ' + name + ' de la sala?')) {
      await sendAction('kick', { playerId: control.dataset.kick });
    }
    return;
  }
  if (control.dataset.go) {
    if (game || session) {
      if (['lobby', 'final', 'queued'].includes(game?.phase)) {
        await sendAction('leave');
        return;
      }
      notify('Podrás volver al inicio cuando termine la partida.');
      return;
    }
    const target = control.dataset.go;
    if (['join-options', 'join-returning', 'join-new'].includes(target)) {
      joinMode = target === 'join-options' ? '' : target.slice(5);
      screen = 'join';
    } else {
      joiningRoom = null;
      joinMode = '';
      screen = target;
    }
    render();
    return;
  }
  switch (control.dataset.action) {
    case 'solo-spin':
      soloSpin = { index: Math.floor(Math.random() * letters.length), start: Date.now(), duration: SPIN_MS };
      soloLetter = '';
      render();
      break;
    case 'solo-reset':
      letters = [...LETTERS];
      soloLetter = '';
      render();
      break;
    case 'invite': {
      const code = game.code;
      control.disabled = true;
      try {
        const url = await invitationUrl(code);
        if (game?.code !== code) break;
        try {
          await navigator.clipboard.writeText(url);
          notify('Enlace copiado.');
        } catch {
          window.prompt('Copia este enlace para invitar a la sala:', url);
        }
      } catch {
        notify('No se pudo crear el enlace. Abre STOP desde la IP del ordenador en la Wi-Fi y vuelve a compartirlo.');
      } finally {
        control.disabled = false;
      }
      break;
    }
    case 'refresh-players':
      control.disabled = true;
      try {
        const room = await findRoom(joiningRoom.code);
        if (!control.isConnected) break;
        joiningRoom = room;
        render();
      } catch (error) {
        notify(error.message);
      } finally {
        control.disabled = false;
      }
      break;
    case 'spin':
    case 'next':
    case 'return':
    case 'leave':
      await sendAction(control.dataset.action);
      break;
    case 'stop':
      pending = null;
      await sendAction('stop', { answers: [...draft] });
      break;
    case 'vote':
      await sendAction('vote', { votes: [...selected] });
      break;
  }
});

try {
  const stored = JSON.parse(sessionStorage.getItem('stop-session'));
  if (stored?.code && stored?.token && (!inviteCode || inviteCode === stored.code)) session = stored;
} catch {
  sessionStorage.removeItem('stop-session');
}
render();
if (session) connect();
