const test = require('node:test');
const assert = require('node:assert');
const { findBest, findInitial, findNearest, dedupeNested, score } = require('../src/spatial.js');

const rect = (left, top, w, h) => ({ left, top, right: left + w, bottom: top + h });
const item = (name, r) => ({ name, rect: r });

// A 3x3 grid of 100x60 cards with 20px gaps.
function grid() {
  const items = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      items.push(item(`${row},${col}`, rect(col * 120, row * 80, 100, 60)));
    }
  }
  return items;
}
const at = (items, name) => items.find((i) => i.name === name);

test('moves to grid neighbours in each direction', () => {
  const g = grid();
  const from = at(g, '1,1').rect;
  const others = g.filter((i) => i.name !== '1,1');
  assert.strictEqual(findBest(from, others, 'right').name, '1,2');
  assert.strictEqual(findBest(from, others, 'left').name, '1,0');
  assert.strictEqual(findBest(from, others, 'up').name, '0,1');
  assert.strictEqual(findBest(from, others, 'down').name, '2,1');
});

test('returns null at the edge', () => {
  const g = grid();
  const from = at(g, '0,2').rect;
  const others = g.filter((i) => i.name !== '0,2');
  assert.strictEqual(findBest(from, others, 'right'), null);
  assert.strictEqual(findBest(from, others, 'up'), null);
});

test('prefers same row over a closer diagonal', () => {
  const from = rect(0, 0, 100, 60);
  const sameRow = item('same', rect(200, 0, 100, 60)); // 100px away
  const diagonal = item('diag', rect(110, 70, 100, 60)); // 10px away, next row
  assert.strictEqual(findBest(from, [diagonal, sameRow], 'right').name, 'same');
});

test('a card only slightly right in the next row is not "right"', () => {
  const from = rect(0, 0, 100, 60);
  const offsetBelow = rect(30, 80, 100, 60);
  assert.strictEqual(score(from, offsetBelow, 'right'), null);
  assert.notStrictEqual(score(from, offsetBelow, 'down'), null);
});

test('moving down from a wide banner picks the most aligned card', () => {
  const banner = rect(0, 0, 600, 200);
  const cards = [0, 1, 2, 3, 4].map((i) => item(`c${i}`, rect(i * 120, 240, 100, 60)));
  // Banner centre x = 300, so c2 (240..340, centre 290) is most aligned.
  assert.strictEqual(findBest(banner, cards, 'down').name, 'c2');
});

test('findInitial picks top-left item inside the viewport', () => {
  const items = [
    item('above', rect(0, -500, 100, 60)),
    item('b', rect(300, 100, 100, 60)),
    item('a', rect(10, 102, 100, 60)),
    item('c', rect(10, 300, 100, 60)),
  ];
  const vp = { left: 0, top: 0, right: 1280, bottom: 800 };
  assert.strictEqual(findInitial(items, vp).name, 'a');
});

test('dedupeNested drops an inner element that fills its parent', () => {
  const outer = { name: 'outer', rect: rect(0, 0, 100, 100) };
  const inner = { name: 'inner', rect: rect(5, 5, 90, 90) };
  const small = { name: 'small', rect: rect(80, 80, 15, 15) };
  const parentOf = { inner: 'outer', small: 'outer' };
  const isAncestor = (a, b) => parentOf[b.name] === a.name;
  const names = dedupeNested([outer, inner, small], isAncestor).map((i) => i.name);
  assert.deepStrictEqual(names, ['outer', 'small']);
});

test('left/right never jump to a different row', () => {
  const from = rect(0, 0, 100, 60);
  const nextRow = rect(150, 80, 100, 60);
  assert.strictEqual(score(from, nextRow, 'right'), null);
  assert.notStrictEqual(score(from, nextRow, 'down'), null);
});

test('findNearest picks the item closest to a point', () => {
  const items = [item('a', rect(0, 0, 100, 60)), item('b', rect(300, 0, 100, 60)), item('c', rect(0, 200, 100, 60))];
  assert.strictEqual(findNearest({ x: 320, y: 40 }, items).name, 'b');
  assert.strictEqual(findNearest({ x: 40, y: 170 }, items).name, 'c');
});
