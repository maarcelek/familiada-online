'use strict';
const { matchAnswer } = require('./matcher');
const CATEGORIES = require('./data/categories.json');

const MIN_PLAYERS = 2;
const MAX_PLAYERS = 5;
const MAX_STRIKES = 3;

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Jeden pokój = jedna gra.
 *
 * Przebieg rundy (round.stage):
 *  buzz    – kilka sekund na „Zgłaszam się”; kolejność zgłoszeń = kolejność odpowiedzi
 *  faceoff – KAŻDY gracz podaje jedną odpowiedź (najpierw zgłoszeni, potem reszta)
 *  control – gracz z najwyżej punktowaną odpowiedzią gra kategorię do 3 błędów
 *  steal   – po 3 błędach pozostali (wg kolejności trafień) mają po 1 szansie;
 *            pierwsze trafienie zabiera całą pulę, brak trafień = pula dla grającego
 *  end     – podsumowanie, host przechodzi dalej
 */
class Room {
  constructor(code, onChange, options = {}) {
    this.code = code;
    this.onChange = onChange || (() => {});
    this.timing = { buzzMs: 6000, pauseMs: 2200, absentMs: 700, ...(options.timing || {}) };
    this.categories = options.categories || CATEGORIES;
    this.players = [];
    this.hostId = null;
    this.settings = { rounds: 5, answerSeconds: 20, doubleLast: true };
    this.phase = 'lobby'; // lobby | playing | gameover
    this.roundNo = 0;
    this.round = null;
    this.used = new Set();
    this.timer = null;
  }

  // ---------- narzędzia ----------
  player(id) { return this.players.find(p => p.id === id); }
  changed() { this.onChange(this); }
  clearTimer() { if (this.timer) { clearTimeout(this.timer); this.timer = null; } }
  schedule(ms, fn) {
    this.clearTimer();
    this.timer = setTimeout(() => { this.timer = null; fn(); }, ms);
  }
  destroy() { this.clearTimer(); }
  connectedPlayers() { return this.players.filter(p => p.connected); }
  allRevealed() { return this.round.answers.every(a => a.revealed); }
  isHost(id) { return this.hostId === id; }

  // ---------- gracze ----------
  addPlayer(id, rawName) {
    const name = String(rawName || '').trim().slice(0, 16);
    const existing = this.player(id);
    if (existing) {
      existing.connected = true;
      if (!this.player(this.hostId)?.connected) this.hostId = id;
      this.changed();
      return {};
    }
    if (this.phase !== 'lobby') return { error: 'Gra już trwa – poczekaj na następną.' };
    if (this.players.length >= MAX_PLAYERS) return { error: `Pokój jest pełny (max ${MAX_PLAYERS} graczy).` };
    if (!name) return { error: 'Podaj imię.' };
    if (this.players.some(p => p.name.toLowerCase() === name.toLowerCase())) {
      return { error: 'To imię jest już zajęte w tym pokoju.' };
    }
    this.players.push({ id, name, score: 0, connected: true });
    if (!this.hostId) this.hostId = id;
    this.changed();
    return {};
  }

  removePlayer(id) {
    if (this.phase !== 'lobby') return;
    this.players = this.players.filter(p => p.id !== id);
    if (this.hostId === id) this.hostId = this.players[0]?.id || null;
    this.changed();
  }

  setConnected(id, connected) {
    const p = this.player(id);
    if (!p) return;
    p.connected = connected;
    if (!connected && this.hostId === id) {
      const other = this.connectedPlayers()[0];
      if (other) this.hostId = other.id;
    }
    const r = this.round;
    if (!connected && r && this.phase === 'playing') {
      if (r.turn === id && r.deadline) this.schedule(this.timing.absentMs, () => this.resolveTurn(id, null, 'absent'));
      if (r.stage === 'buzz') this.checkAllBuzzed();
    }
    this.changed();
  }

  updateSettings(by, s = {}) {
    if (!this.isHost(by) || this.phase !== 'lobby') return;
    const clamp = (v, min, max, def) => {
      const n = parseInt(v, 10);
      return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def;
    };
    this.settings.rounds = clamp(s.rounds, 1, 15, this.settings.rounds);
    this.settings.answerSeconds = clamp(s.answerSeconds, 5, 90, this.settings.answerSeconds);
    if (typeof s.doubleLast === 'boolean') this.settings.doubleLast = s.doubleLast;
    this.changed();
  }

  // ---------- przebieg gry ----------
  start(by) {
    if (!this.isHost(by)) return { error: 'Tylko host może rozpocząć grę.' };
    if (this.phase !== 'lobby') return { error: 'Gra już trwa.' };
    this.players = this.players.filter(p => p.connected);
    if (this.players.length < MIN_PLAYERS) return { error: `Potrzeba co najmniej ${MIN_PLAYERS} graczy.` };
    this.players.forEach(p => { p.score = 0; });
    this.phase = 'playing';
    this.roundNo = 1;
    this.startRound();
    return {};
  }

  startRound() {
    let pool = this.categories.filter(c => !this.used.has(c.name));
    if (!pool.length) { this.used.clear(); pool = [...this.categories]; }
    const cat = pool[Math.floor(Math.random() * pool.length)];
    this.used.add(cat.name);
    const isLast = this.roundNo === this.settings.rounds;
    this.round = {
      category: cat.name,
      answers: [...cat.answers]
        .sort((a, b) => b.points - a.points)
        .map(a => ({ text: a.text, points: a.points, aliases: a.aliases || [], revealed: false, by: null, late: false })),
      multiplier: this.settings.doubleLast && isLast && this.settings.rounds > 1 ? 2 : 1,
      pot: 0,
      stage: 'buzz',
      pass: 1,
      buzzOrder: [],
      queue: [], qi: 0,
      faceoff: {},          // playerId -> indeks trafionej odpowiedzi albo null
      controllerId: null,
      strikes: 0,
      stealQueue: [], si: 0,
      turn: null,
      deadline: null,
      winnerId: null,
      stolen: false,
      award: 0,
      banner: null,
      history: [],
    };
    this.beginBuzz();
  }

  beginBuzz() {
    const r = this.round;
    r.stage = 'buzz';
    r.buzzOrder = [];
    r.faceoff = {};
    r.turn = null;
    r.deadline = Date.now() + this.timing.buzzMs;
    this.schedule(this.timing.buzzMs, () => this.beginFaceoff());
    this.changed();
  }

  buzz(id) {
    const r = this.round;
    if (this.phase !== 'playing' || !r || r.stage !== 'buzz' || !this.player(id)) return;
    if (r.buzzOrder.includes(id)) return;
    r.buzzOrder.push(id);
    if (!this.checkAllBuzzed()) this.changed();
  }

  checkAllBuzzed() {
    const r = this.round;
    const everyone = this.connectedPlayers().every(p => r.buzzOrder.includes(p.id));
    if (everyone) { this.beginFaceoff(); return true; }
    return false;
  }

  beginFaceoff() {
    const r = this.round;
    if (r.stage !== 'buzz') return;
    this.clearTimer();
    const rest = shuffle(this.players.filter(p => !r.buzzOrder.includes(p.id)).map(p => p.id));
    r.queue = [...r.buzzOrder, ...rest];
    r.qi = 0;
    r.stage = 'faceoff';
    this.giveTurn(r.queue[0]);
  }

  giveTurn(id) {
    const r = this.round;
    r.turn = id;
    const p = this.player(id);
    if (!p || !p.connected) {
      // Nieobecny gracz automatycznie traci szansę
      r.deadline = null;
      this.schedule(this.timing.absentMs, () => this.resolveTurn(id, null, 'absent'));
    } else {
      const ms = this.settings.answerSeconds * 1000;
      r.deadline = Date.now() + ms;
      this.schedule(ms + 400, () => this.resolveTurn(id, null, 'timeout'));
    }
    this.changed();
  }

  answer(id, text) {
    const r = this.round;
    if (this.phase !== 'playing' || !r || r.turn !== id) return { error: 'To nie Twoja kolej.' };
    if (!['faceoff', 'control', 'steal'].includes(r.stage)) return { error: 'Teraz nie można odpowiadać.' };
    const t = String(text || '').trim().slice(0, 40);
    if (!t) return { error: 'Wpisz odpowiedź.' };
    this.resolveTurn(id, t, null);
    return {};
  }

  resolveTurn(id, text, forced) {
    const r = this.round;
    if (!r || r.turn !== id) return;
    this.clearTimer();

    let status;
    let index = -1;
    if (forced) {
      status = forced; // 'timeout' | 'absent'
    } else {
      const m = matchAnswer(text, r.answers);
      if (m.index < 0) status = 'miss';
      else if (r.answers[m.index].revealed) { status = 'duplicate'; index = m.index; }
      else {
        status = 'hit';
        index = m.index;
        const a = r.answers[index];
        a.revealed = true;
        a.by = id;
        r.pot += a.points;
      }
    }
    const hit = status === 'hit';
    r.history.push({
      playerId: id, text: text || '', status, index, stage: r.stage,
      points: hit ? r.answers[index].points : 0,
    });
    r.turn = null;
    r.deadline = null;

    if (r.stage === 'faceoff') {
      r.faceoff[id] = hit ? index : null;
      r.qi++;
      if (r.qi < r.queue.length && !this.allRevealed()) return this.giveTurn(r.queue[r.qi]);
      return this.resolveFaceoff();
    }

    if (r.stage === 'control') {
      if (hit) {
        if (this.allRevealed()) return this.finishRound(id, false);
        return this.giveTurn(id);
      }
      r.strikes++;
      if (r.strikes >= MAX_STRIKES) return this.beginSteal();
      return this.giveTurn(id);
    }

    if (r.stage === 'steal') {
      if (hit) return this.finishRound(id, true);
      r.si++;
      if (r.si < r.stealQueue.length) return this.giveTurn(r.stealQueue[r.si]);
      return this.finishRound(r.controllerId, false);
    }
  }

  resolveFaceoff() {
    const r = this.round;
    // Gracze, którzy trafili, posortowani od najwyżej punktowanej odpowiedzi
    const hits = r.queue
      .filter(id => r.faceoff[id] !== null && r.faceoff[id] !== undefined)
      .sort((a, b) => r.faceoff[a] - r.faceoff[b]);

    if (!hits.length) {
      if (r.pass < 2) {
        r.pass++;
        r.banner = 'Nikt nie trafił – jeszcze jedna próba!';
        return this.pause(() => { r.banner = null; this.beginBuzz(); });
      }
      r.banner = 'Znowu pudło – losujemy inną kategorię';
      return this.pause(() => this.startRound());
    }

    r.controllerId = hits[0];
    // Kolejka przejęcia: najpierw trafienia wg miejsca na tablicy, potem pudła wg kolejności odpowiedzi
    r.stealQueue = [
      ...hits.slice(1),
      ...r.queue.filter(id => r.faceoff[id] === null || r.faceoff[id] === undefined),
    ];
    if (this.allRevealed()) return this.finishRound(r.controllerId, false);
    r.stage = 'control';
    r.strikes = 0;
    r.banner = `${this.player(r.controllerId).name} gra kategorię!`;
    this.pause(() => { r.banner = null; this.giveTurn(r.controllerId); });
  }

  beginSteal() {
    const r = this.round;
    r.stage = 'steal';
    r.si = 0;
    if (!r.stealQueue.length) return this.finishRound(r.controllerId, false);
    r.banner = 'Trzy błędy! Szansa na przejęcie puli';
    this.pause(() => { r.banner = null; this.giveTurn(r.stealQueue[0]); });
  }

  pause(fn) {
    const r = this.round;
    r.turn = null;
    r.deadline = null;
    this.schedule(this.timing.pauseMs, fn);
    this.changed();
  }

  finishRound(winnerId, stolen) {
    const r = this.round;
    this.clearTimer();
    r.stage = 'end';
    r.turn = null;
    r.deadline = null;
    r.banner = null;
    r.winnerId = winnerId;
    r.stolen = stolen;
    r.award = r.pot * r.multiplier;
    const w = this.player(winnerId);
    if (w) w.score += r.award;
    r.answers.forEach(a => { if (!a.revealed) { a.revealed = true; a.late = true; } });
    this.changed();
  }

  next(by) {
    const r = this.round;
    if (!this.isHost(by) || this.phase !== 'playing' || !r || r.stage !== 'end') return;
    if (this.roundNo >= this.settings.rounds) {
      this.phase = 'gameover';
      this.round = null;
      this.changed();
      return;
    }
    this.roundNo++;
    this.startRound();
  }

  backToLobby(by) {
    if (!this.isHost(by)) return;
    this.clearTimer();
    this.phase = 'lobby';
    this.round = null;
    this.roundNo = 0;
    this.players = this.players.filter(p => p.connected);
    this.players.forEach(p => { p.score = 0; });
    if (!this.player(this.hostId)) this.hostId = this.players[0]?.id || null;
    this.changed();
  }

  // ---------- stan wysyłany do klientów (bez nieodkrytych odpowiedzi!) ----------
  publicState() {
    const r = this.round;
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      settings: this.settings,
      roundNo: this.roundNo,
      limits: { min: MIN_PLAYERS, max: MAX_PLAYERS, strikes: MAX_STRIKES, buzzMs: this.timing.buzzMs },
      players: this.players.map(({ id, name, score, connected }) => ({ id, name, score, connected })),
      round: r && {
        category: r.category,
        multiplier: r.multiplier,
        pot: r.pot,
        stage: r.stage,
        pass: r.pass,
        buzzOrder: r.buzzOrder,
        queue: r.queue,
        qi: r.qi,
        faceoff: r.faceoff,
        controllerId: r.controllerId,
        strikes: r.strikes,
        stealQueue: r.stealQueue,
        si: r.si,
        turn: r.turn,
        deadline: r.deadline,
        winnerId: r.winnerId,
        stolen: r.stolen,
        award: r.award,
        banner: r.banner,
        history: r.history,
        answers: r.answers.map((a, i) => a.revealed
          ? { n: i + 1, text: a.text, points: a.points, by: a.by, late: a.late }
          : { n: i + 1 }),
      },
      serverNow: Date.now(),
    };
  }
}

module.exports = { Room, MIN_PLAYERS, MAX_PLAYERS };
