'use strict';
/**
 * Głos prowadzącego – synteza mowy wbudowana w przeglądarkę (po polsku).
 * Domyślnie mówi tylko u hosta, żeby przy graniu w jednym pokoju
 * nie gadało pięć telefonów naraz. Każdy może to zmienić przyciskiem 🗣️.
 */
const Voice = (() => {
  const synth = window.speechSynthesis;
  const supported = !!synth && typeof SpeechSynthesisUtterance !== 'undefined';
  let stored = localStorage.getItem('fam_voice'); // '1' | '0' | null (jeszcze nie ustawiono)
  let enabled = stored === '1';
  let voice = null;

  function pickVoice() {
    if (!supported) return;
    const voices = synth.getVoices();
    voice = voices.find(v => v.lang === 'pl-PL' && /google|natural|online/i.test(v.name))
      || voices.find(v => v.lang && v.lang.toLowerCase().startsWith('pl'))
      || null;
  }
  if (supported) {
    pickVoice();
    synth.addEventListener?.('voiceschanged', pickVoice);
  }

  const pick = arr => arr[Math.floor(Math.random() * arr.length)];

  function say(text, { interrupt = false, rate = 1.05, pitch = 1 } = {}) {
    if (!supported || !enabled || Sound.muted || !text) return;
    if (interrupt) synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'pl-PL';
    if (voice) u.voice = voice;
    u.rate = rate;
    u.pitch = pitch;
    // muzyka cichnie, gdy mówi prowadzący
    u.onstart = () => window.Music?.duck(true);
    u.onend = u.onerror = () => { if (!synth.speaking) window.Music?.duck(false); };
    synth.speak(u);
  }

  const ORD = ['', 'pierwsza', 'druga', 'trzecia', 'czwarta', 'piąta', 'szósta', 'siódma', 'ósma', 'dziewiąta', 'dziesiąta'];

  return {
    supported,
    get enabled() { return enabled; },
    // pierwsze ustawienie: włączony tylko dla hosta
    initDefault(isHost) {
      if (stored !== null) return;
      enabled = !!isHost;
      stored = enabled ? '1' : '0';
    },
    toggle() {
      enabled = !enabled;
      stored = enabled ? '1' : '0';
      localStorage.setItem('fam_voice', stored);
      if (!enabled && supported) synth.cancel();
      else say('Głos prowadzącego włączony.', { interrupt: true });
      return enabled;
    },
    say,
    // --- gotowe kwestie prowadzącego ---
    round(n, last, category, mult) {
      const head = last ? 'Ostatnia runda!' : `Runda ${ORD[n] || n}.`;
      const bonus = mult === 3 ? ' Punkty razy trzy!' : mult === 2 ? ' Punkty razy dwa!' : '';
      say(`${head}${bonus} Kategoria: ${category}.`, { interrupt: true });
    },
    buzz() { say(pick(['Kto pierwszy?', 'Zgłaszajcie się!', 'Kto zna odpowiedź?'])); },
    hit(text) { say(pick([`${text}. Jest!`, `${text}. Mamy to!`, `${text}. Jest na tablicy!`]), { interrupt: true }); },
    topHit(text) { say(`${text}! Najlepsza odpowiedź!`, { interrupt: true, pitch: 1.1 }); },
    miss(status) {
      const t = {
        miss: ['Nie ma takiej odpowiedzi!', 'Niestety, nie ma!', 'Pudło!'],
        duplicate: ['Ta odpowiedź już padła!'],
        timeout: ['Czas minął!'],
        absent: ['Gracza nie ma, tracimy szansę.'],
      }[status] || ['Niestety!'];
      say(pick(t), { interrupt: true });
    },
    control(name) { say(`Kategorię gra ${name}!`); },
    steal(name) { say(`Trzy błędy! Przejęcie. ${name}, masz jedną szansę!`, { interrupt: true }); },
    stealTurn(name) { say(`${name}, Twoja kolej.`); },
    roundEnd(name, points, stolen) {
      say(stolen ? `Przejęcie udane! ${points} punktów dla: ${name}!` : `${points} punktów dla: ${name}!`);
    },
    noHit(again) { say(again ? 'Nikt nie trafił. Jeszcze jedna próba!' : 'Nikt nie trafił. Losujemy inną kategorię.'); },
    finalIntro(name, target) { say(`Wielki finał! Gra ${name}. Cel: ${target} punktów.`, { interrupt: true }); },
    finalStart() { say('Czas start!', { interrupt: true }); },
    finalReveal(text, points) {
      say(points > 0 ? `${text || 'pas'}. ${points} punktów.` : `${text || 'Pas'}. Niestety, zero.`, { interrupt: true });
    },
    finalEnd(won, total, missing) {
      say(won ? `${total} punktów! Wygrana!` : `${total} punktów. Zabrakło ${missing}.`);
    },
    gameOver(name) { say(`Koniec gry! Wygrywa ${name}! Gratulacje!`); },
  };
})();
