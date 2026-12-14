'use strict';
/**
 * Dopasowywanie odpowiedzi graczy do odpowiedzi na tablicy.
 * - ignoruje wielkość liter, polskie znaki i interpunkcję ("Masło" == "maslo"),
 * - toleruje literówki i końcówki odmiany (odległość Levenshteina),
 * - sprawdza aliasy (np. "jajka" -> "jajko", "jaja"),
 * - odpowiedź wielowyrazowa trafia, jeśli zawiera hasło ("ser żółty" -> "ser").
 */

function normalize(s) {
  return String(s || '')
    .toLowerCase()
    .replace(/ł/g, 'l')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = cur;
  }
  return prev[b.length];
}

// Ile literówek dopuszczamy w zależności od długości hasła
function tolerance(len) {
  if (len <= 3) return 0;
  if (len <= 6) return 1;
  return 2;
}

function candidateScore(input, cand) {
  if (!cand) return Infinity;
  if (input === cand) return 0;
  const d = lev(input, cand);
  if (d <= tolerance(cand.length)) return d;

  const words = input.split(' ');
  if (words.length > 1) {
    if ((' ' + input + ' ').includes(' ' + cand + ' ')) return 0.5;
    if (!cand.includes(' ')) {
      for (const w of words) {
        if (w.length < 3) continue;
        const dw = lev(w, cand);
        if (dw <= tolerance(cand.length)) return 1 + dw;
      }
    }
  }
  return Infinity;
}

/** Zwraca { index } najlepiej pasującej odpowiedzi albo { index: -1 }. */
function matchAnswer(text, answers) {
  const input = normalize(text);
  if (input.length < 2) return { index: -1 };
  let best = -1;
  let bestScore = Infinity;
  answers.forEach((a, i) => {
    for (const c of [a.text, ...(a.aliases || [])]) {
      const s = candidateScore(input, normalize(c));
      const better = s < bestScore ||
        (s === bestScore && s !== Infinity && answers[best].revealed && !a.revealed);
      if (better) { bestScore = s; best = i; }
    }
  });
  return bestScore === Infinity ? { index: -1 } : { index: best, score: bestScore };
}

module.exports = { normalize, lev, matchAnswer };
