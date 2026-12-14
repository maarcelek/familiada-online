'use strict';
const socket = io();
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Identyfikator gracza – osobny dla każdej karty, przetrwa odświeżenie strony
let pid = sessionStorage.getItem('fam_pid');
if (!pid) {
  pid = (crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2) + Date.now());
  sessionStorage.setItem('fam_pid', pid);
}

const COLORS = ['#ffd23f', '#5ce1e6', '#ff8fab', '#9bf6a0', '#c3a6ff'];
let S = null;             // ostatni stan z serwera
let clockOffset = 0;      // różnica zegara serwer - klient
let actionKey = '';
let roundKey = '';
let seenRevealed = new Set();
let lastHistory = 0;
let qrFor = '';

// ---------- start ----------
const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
$('name').value = localStorage.getItem('fam_name') || '';
if (urlRoom) {
  $('code').value = urlRoom;
  $('create-box').classList.add('hidden');
}

function show(name) {
  document.querySelectorAll('.screen').forEach(s => s.classList.toggle('hidden', s.id !== 'screen-' + name));
}

function readName() {
  const n = $('name').value.trim();
  if (!n) { $('home-error').textContent = 'Podaj swoje imię.'; $('name').focus(); return null; }
  localStorage.setItem('fam_name', n);
  return n;
}

function onJoined(res) {
  if (!res || res.error) { $('home-error').textContent = res ? res.error : 'Błąd połączenia.'; return; }
  sessionStorage.setItem('fam_room', res.code);
  history.replaceState(null, '', '?room=' + res.code);
}

$('btn-create').onclick = () => {
  const name = readName(); if (!name) return;
  socket.emit('create', { name, pid }, onJoined);
};
$('btn-join').onclick = () => {
  const name = readName(); if (!name) return;
  const code = $('code').value.trim().toUpperCase();
  if (code.length !== 4) { $('home-error').textContent = 'Kod pokoju ma 4 litery.'; return; }
  socket.emit('join', { code, name, pid }, onJoined);
};
$('code').addEventListener('keydown', e => { if (e.key === 'Enter') $('btn-join').click(); });
$('name').addEventListener('keydown', e => { if (e.key === 'Enter') (urlRoom ? $('btn-join') : $('btn-create')).click(); });

// Automatyczny powrót do pokoju po odświeżeniu / zerwaniu połączenia
socket.on('connect', () => {
  const code = sessionStorage.getItem('fam_room');
  const name = localStorage.getItem('fam_name');
  if (code && name) {
    socket.emit('join', { code, name, pid }, res => {
      if (res && res.error) { sessionStorage.removeItem('fam_room'); S = null; show('home'); }
    });
  }
});

socket.on('state', st => {
  clockOffset = st.serverNow - Date.now();
  S = st;
  render();
});

// ---------- lobby ----------
for (let i = 1; i <= 10; i++) $('set-rounds').add(new Option(i, i));
[10, 15, 20, 30, 45, 60].forEach(s => $('set-time').add(new Option(s + ' s', s)));

function sendSettings() {
  socket.emit('settings', {
    rounds: +$('set-rounds').value,
    answerSeconds: +$('set-time').value,
    doubleLast: $('set-double').checked,
  });
}
['set-rounds', 'set-time', 'set-double'].forEach(id => $(id).addEventListener('change', sendSettings));
$('btn-start').onclick = () => socket.emit('start', null, res => res?.error && toast(res.error));
$('btn-copy').onclick = async () => {
  try { await navigator.clipboard.writeText($('invite').value); }
  catch { $('invite').select(); document.execCommand('copy'); }
  toast('Link skopiowany!', true);
};
$('btn-leave').onclick = () => {
  socket.emit('leave');
  sessionStorage.removeItem('fam_room');
  location.href = location.pathname;
};

// ---------- pomocnicze ----------
const nameOf = id => S.players.find(p => p.id === id)?.name ?? '?';
const colorOf = id => COLORS[Math.max(0, S.players.findIndex(p => p.id === id)) % COLORS.length];
const avatar = id => `<span class="avatar" style="background:${colorOf(id)}">${esc(nameOf(id).charAt(0).toUpperCase())}</span>`;

function toast(msg, good = false) {
  const t = $('toast');
  t.textContent = msg;
  t.className = 'toast show' + (good ? ' good' : '');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => { t.className = 'toast'; }, 2200);
}
function bigX() {
  const x = $('bigx');
  x.classList.remove('show'); void x.offsetWidth; x.classList.add('show');
}

// ---------- render ----------
function render() {
  if (!S) return show('home');
  if (S.phase === 'lobby') return renderLobby();
  if (S.phase === 'playing') return renderGame();
  return renderOver();
}

function renderLobby() {
  show('lobby');
  actionKey = ''; roundKey = '';
  const isHost = S.hostId === pid;
  $('lobby-code').textContent = S.code;
  $('lobby-code2').textContent = S.code;
  $('invite').value = `${location.origin}${location.pathname}?room=${S.code}`;
  if (qrFor !== S.code) { $('qr').src = '/qr/' + S.code; qrFor = S.code; }
  $('pcount').textContent = `${S.players.length}/${S.limits.max}`;
  $('lobby-players').innerHTML = S.players.map(p => `
    <li class="${p.connected ? '' : 'off'}">
      ${avatar(p.id)}<span class="grow">${esc(p.name)}</span>
      ${p.id === S.hostId ? '<span class="tag gold">HOST</span>' : ''}
      ${p.id === pid ? '<span class="tag">TY</span>' : ''}
    </li>`).join('');

  $('set-rounds').value = S.settings.rounds;
  $('set-time').value = S.settings.answerSeconds;
  $('set-double').checked = S.settings.doubleLast;
  ['set-rounds', 'set-time', 'set-double'].forEach(id => { $(id).disabled = !isHost; });

  const enough = S.players.filter(p => p.connected).length >= S.limits.min;
  $('btn-start').classList.toggle('hidden', !isHost);
  $('btn-start').disabled = !enough;
  $('lobby-wait').textContent = !enough
    ? `Czekamy na graczy (min. ${S.limits.min})…`
    : isHost ? '' : 'Czekamy, aż host rozpocznie grę…';
}

function renderGame() {
  show('game');
  const r = S.round;
  const isHost = S.hostId === pid;

  // nowa runda / nowa kategoria -> reset efektów
  const rk = S.roundNo + '|' + r.category;
  if (rk !== roundKey) {
    roundKey = rk; seenRevealed = new Set(); lastHistory = 0; actionKey = '';
  }

  $('g-round').textContent = `${S.roundNo}/${S.settings.rounds}`;
  $('g-code').textContent = S.code;
  $('g-mult').classList.toggle('hidden', r.multiplier < 2);
  $('g-mult').textContent = '×' + r.multiplier;
  $('g-category').textContent = r.category.toUpperCase();

  // tablica
  $('g-answers').innerHTML = r.answers.map((a, i) => {
    if (!a.text) {
      return `<li><span class="num">${a.n}</span><span class="txt dots">${'.'.repeat(18)}</span><span class="pts">—</span></li>`;
    }
    const isNew = !seenRevealed.has(i);
    seenRevealed.add(i);
    const by = a.by ? `<span class="by">${esc(nameOf(a.by))}</span>` : '';
    return `<li class="${a.late ? 'late' : ''} ${isNew && !a.late ? 'flip' : ''}">
      <span class="num">${a.n}</span><span class="txt">${esc(a.text)}${by}</span><span class="pts">${a.points}</span></li>`;
  }).join('');

  const strikes = r.stage === 'control' || r.stage === 'steal' || (r.stage === 'end' && r.strikes)
    ? r.strikes : 0;
  $('g-strikes').innerHTML = Array.from({ length: S.limits.strikes }, (_, i) =>
    `<span class="${i < strikes ? 'on' : ''}">✕</span>`).join('');
  $('g-pot').textContent = r.stage === 'end' ? r.award : r.pot;

  // efekty po nowej odpowiedzi
  if (r.history.length > lastHistory) {
    const fresh = r.history.slice(lastHistory);
    lastHistory = r.history.length;
    const h = fresh[fresh.length - 1];
    const who = h.playerId === pid ? 'Ty' : nameOf(h.playerId);
    if (h.status === 'hit') toast(`${who}: „${h.text}” — jest! +${h.points}`, true);
    else {
      bigX();
      const why = { miss: 'nie ma na tablicy', duplicate: 'już jest na tablicy', timeout: 'czas minął', absent: 'gracz nieobecny' }[h.status];
      toast(`${who}${h.text ? `: „${h.text}”` : ''} — ${why}`);
    }
  }

  $('g-banner').innerHTML = bannerHtml(r);
  renderAction(r, isHost);
  renderScores(r);
  renderFeed(r);
}

function bannerHtml(r) {
  if (r.banner) return esc(r.banner);
  switch (r.stage) {
    case 'buzz':
      return (r.pass > 1 ? 'Nikt nie trafił — druga próba! ' : '') +
        'Kto zgłasza się pierwszy?<small>Każdy i tak odpowie — kolejność zgłoszeń decyduje, kto zaczyna.</small>';
    case 'faceoff':
      return `Pojedynek — odpowiedź ${Math.min(r.qi + 1, r.queue.length)} z ${r.queue.length}` +
        '<small>Najwyżej punktowana odpowiedź przejmuje kategorię.</small>';
    case 'control':
      return `Kategorię gra <b>${esc(nameOf(r.controllerId))}</b>` +
        `<small>Pozostałe szanse: ${S.limits.strikes - r.strikes}</small>`;
    case 'steal':
      return `Przejęcie! Każdy ma tylko jedną szansę` +
        `<small>Jedna dobra odpowiedź zabiera całą pulę (${r.pot} pkt).</small>`;
    default: return '';
  }
}

function renderAction(r, isHost) {
  const key = [r.stage, r.turn, r.history.length, r.buzzOrder.length, r.banner, isHost].join('|');
  if (key === actionKey) return;
  actionKey = key;
  const box = $('g-action');

  if (r.stage === 'buzz') {
    const pos = r.buzzOrder.indexOf(pid);
    box.innerHTML = pos >= 0
      ? `<div class="waiting">Zgłoszono! Jesteś <b>${pos + 1}.</b> w kolejce</div>`
      : `<button class="buzz" id="btn-buzz">ZGŁASZAM SIĘ!</button>`;
    $('btn-buzz')?.addEventListener('click', () => socket.emit('buzz'));
    return;
  }

  if (r.stage === 'end') {
    const last = S.roundNo >= S.settings.rounds;
    box.innerHTML = `
      <div class="summary">Pula <b>${r.award} pkt</b>${r.multiplier > 1 ? ` (×${r.multiplier})` : ''} trafia do
        <b>${esc(r.winnerId === pid ? 'Ciebie' : nameOf(r.winnerId))}</b>
        ${r.stolen ? '<span class="stolen">PRZEJĘCIE!</span>' : ''}</div>
      ${isHost
        ? `<button class="btn primary" id="btn-next">${last ? 'Pokaż wyniki' : 'Następna runda'}</button>`
        : '<div class="waiting">Czekamy na hosta…</div>'}`;
    $('btn-next')?.addEventListener('click', () => socket.emit('next'));
    return;
  }

  if (r.turn && r.turn === pid) {
    const label = r.stage === 'steal' ? 'Twoja jedyna szansa na przejęcie!'
      : r.stage === 'control' ? 'Grasz kategorię — podaj kolejną odpowiedź'
      : 'Twoja kolej — podaj odpowiedź';
    box.innerHTML = `
      <div class="your-turn">${label}</div>
      <form id="answer-form" autocomplete="off">
        <input id="answer" maxlength="40" placeholder="Wpisz odpowiedź…" autofocus>
        <button class="btn primary">Odpowiedz</button>
      </form>`;
    const input = $('answer');
    input.focus();
    $('answer-form').addEventListener('submit', e => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return;
      socket.emit('answer', { text }, res => res?.error && toast(res.error));
      input.disabled = true;
    });
    return;
  }

  box.innerHTML = r.turn
    ? `<div class="waiting">Odpowiada: <b>${esc(nameOf(r.turn))}</b>…</div>`
    : '<div class="waiting">…</div>';
}

function renderScores(r) {
  const sorted = [...S.players].sort((a, b) => b.score - a.score);
  $('g-scores').innerHTML = sorted.map(p => {
    const tags = [];
    if (p.id === r.controllerId && r.stage !== 'buzz' && r.stage !== 'faceoff') tags.push('<span class="tag gold">GRA</span>');
    if (p.id === pid) tags.push('<span class="tag">TY</span>');
    if (!p.connected) tags.push('<span class="tag">offline</span>');
    return `<li class="${p.id === r.turn ? 'turn' : ''} ${p.connected ? '' : 'off'}">
      ${avatar(p.id)}<span class="grow">${esc(p.name)} ${tags.join(' ')}</span>
      <span class="score">${p.score}</span></li>`;
  }).join('');
}

function renderFeed(r) {
  const label = { hit: '✓', miss: '✕', duplicate: '✕ powtórka', timeout: '✕ czas', absent: '✕ brak' };
  $('g-feed').innerHTML = [...r.history].reverse().map(h => `
    <li>${esc(nameOf(h.playerId))}: <i>${esc(h.text || '—')}</i>
      <span class="st ${h.status === 'hit' ? 'hit' : 'bad'}">${label[h.status]}${h.status === 'hit' ? ' +' + h.points : ''}</span></li>`
  ).join('') || '<li class="muted">Jeszcze nikt nie odpowiadał</li>';
}

function renderOver() {
  show('over');
  const medals = ['🥇', '🥈', '🥉', '4.', '5.'];
  const sorted = [...S.players].sort((a, b) => b.score - a.score);
  $('final').innerHTML = sorted.map((p, i) => `
    <li><span class="medal">${medals[i]}</span>${avatar(p.id)}<span class="grow">${esc(p.name)}</span><b>${p.score} pkt</b></li>`).join('');
  $('over-actions').innerHTML = S.hostId === pid
    ? '<button class="btn primary wide" id="btn-again">Zagraj ponownie</button>'
    : '<p class="hint center">Host może rozpocząć nową grę.</p>';
  $('btn-again')?.addEventListener('click', () => socket.emit('lobby'));
}

// ---------- pasek czasu ----------
(function tick() {
  const bar = $('g-timer');
  const r = S?.round;
  if (r && r.deadline) {
    const total = r.stage === 'buzz' ? S.limits.buzzMs : S.settings.answerSeconds * 1000;
    const left = Math.max(0, r.deadline - (Date.now() + clockOffset));
    const pct = Math.min(100, (left / total) * 100);
    bar.style.width = pct + '%';
    bar.style.backgroundPosition = (100 - pct) + '% 0';
  } else {
    bar.style.width = '0%';
  }
  requestAnimationFrame(tick);
})();

// Spacja / Enter = zgłoszenie
document.addEventListener('keydown', e => {
  if (S?.phase === 'playing' && S.round?.stage === 'buzz' && (e.code === 'Space' || e.key === 'Enter')
      && document.activeElement?.tagName !== 'INPUT') {
    e.preventDefault();
    socket.emit('buzz');
  }
});
