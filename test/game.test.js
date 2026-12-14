'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { Room } = require('../game');
const { matchAnswer } = require('../matcher');

const CAT = [{
  name: 'W lodówce',
  answers: [
    { text: 'Mleko', points: 27, aliases: [] },
    { text: 'Masło', points: 18, aliases: [] },
    { text: 'Jajka', points: 15, aliases: ['jajko', 'jaja'] },
    { text: 'Ser', points: 13, aliases: ['ser zolty'] },
    { text: 'Wędlina', points: 10, aliases: ['szynka'] },
    { text: 'Jogurt', points: 7, aliases: [] },
  ],
}];
const timing = { buzzMs: 20, pauseMs: 5, absentMs: 5 };
const rooms = [];
test.after(() => rooms.forEach(r => r.destroy()));
const wait = ms => new Promise(r => setTimeout(r, ms));

function setup() {
  const room = new Room('TEST', () => {}, { timing, categories: CAT });
  room.addPlayer('A', 'Ania'); room.addPlayer('B', 'Bartek'); room.addPlayer('C', 'Celina');
  room.start('A');
  rooms.push(room);
  return room;
}
async function faceoff(room, order, answers) {
  order.forEach(id => room.buzz(id));          // wszyscy się zgłosili -> pojedynek
  for (let i = 0; i < order.length; i++) {
    assert.equal(room.round.turn, order[i]);
    room.answer(order[i], answers[i]);
  }
  await wait(15);                               // pauza „X gra kategorię”
}

test('dopasowanie odpowiedzi', () => {
  const a = CAT[0].answers;
  assert.equal(matchAnswer('MASŁO', a).index, 1);
  assert.equal(matchAnswer('maslo', a).index, 1);
  assert.equal(matchAnswer('masła', a).index, 1);
  assert.equal(matchAnswer('jajko', a).index, 2);
  assert.equal(matchAnswer('żółty ser', a).index, 3);
  assert.equal(matchAnswer('wedliny', a).index, 4);
  assert.equal(matchAnswer('ketchup', a).index, -1);
});

test('scenariusz z opisu: masło przejmuje, grający pudłuje, przejęcie zabiera pulę', async () => {
  const room = setup();
  await faceoff(room, ['A', 'B', 'C'], ['ketchup', 'wędlina', 'masło']);
  const r = room.round;
  assert.equal(r.stage, 'control');
  assert.equal(r.controllerId, 'C');                 // masło (#2) > wędlina (#5)
  assert.deepEqual(r.stealQueue, ['B', 'A']);        // najpierw trafienie, potem pudło
  assert.equal(r.turn, 'C');
  room.answer('C', 'mleko');                         // trafia
  room.answer('C', 'ketchup'); room.answer('C', 'musztarda'); room.answer('C', 'mleko'); // 3 błędy (w tym powtórka)
  await wait(15);
  assert.equal(r.stage, 'steal');
  assert.equal(r.turn, 'B');
  room.answer('B', 'cebula');                        // pudło -> kolej A
  assert.equal(r.turn, 'A');
  room.answer('A', 'jogurt');                        // trafia -> zabiera całą pulę
  assert.equal(r.stage, 'end');
  assert.equal(r.winnerId, 'A');
  assert.equal(r.stolen, true);
  assert.equal(r.award, 18 + 10 + 27 + 7);
  assert.equal(room.player('A').score, 62);
  assert.equal(room.player('C').score, 0);
});

test('nikt nie przejmie -> pula dla grającego', async () => {
  const room = setup();
  await faceoff(room, ['B', 'A', 'C'], ['ser', 'mleko', 'nic']);
  const r = room.round;
  assert.equal(r.controllerId, 'A');
  ['x', 'y', 'z'].forEach(t => room.answer('A', t));
  await wait(15);
  room.answer('B', 'qqq');
  room.answer('C', 'www');
  assert.equal(r.stage, 'end');
  assert.equal(r.winnerId, 'A');
  assert.equal(room.player('A').score, 27 + 13);
});

test('odkrycie całej tablicy daje pulę grającemu', async () => {
  const room = setup();
  await faceoff(room, ['A', 'B', 'C'], ['mleko', 'ser', 'nic']);
  ['masło', 'jajka', 'szynka', 'jogurt'].forEach(t => room.answer('A', t));
  assert.equal(room.round.stage, 'end');
  assert.equal(room.player('A').score, 90);
});

test('czas minął = błąd', async () => {
  const room = setup();
  room.settings.answerSeconds = 0.02;
  ['A', 'B', 'C'].forEach(id => room.buzz(id));
  await wait(1400);                                  // 3 × (20 ms + 400 ms zapasu)
  assert.deepEqual(room.round.history.map(h => h.status), ['timeout', 'timeout', 'timeout']);
  assert.equal(room.round.pass, 2);                  // nikt nie trafił -> druga próba
  assert.ok(['buzz', 'faceoff'].includes(room.round.stage));
  room.destroy();
});
