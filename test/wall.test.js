import { test } from 'node:test';
import assert from 'node:assert/strict';
import { wallThemeFor, normalizeWallPost, hardBlock, hasBadWord, parseVerdict, WALL_LIMITS } from '../src/utils/wall.js';

test('wallThemeFor: boundary days', () => {
  assert.equal(wallThemeFor('2027-01-31'), 'engiin');
  assert.equal(wallThemeFor('2027-02-01'), 'valentine');
  assert.equal(wallThemeFor('2027-02-14'), 'valentine');
  assert.equal(wallThemeFor('2027-02-15'), 'engiin');
  assert.equal(wallThemeFor('2027-02-28'), 'engiin');
  assert.equal(wallThemeFor('2027-03-01'), 'march8');
  assert.equal(wallThemeFor('2027-03-08'), 'march8');
  assert.equal(wallThemeFor('2027-03-09'), 'engiin');
  assert.equal(wallThemeFor('garbage'), 'engiin');
});

test('normalizeWallPost: one line, limits, empty', () => {
  const r = normalizeWallPost({ message: '  Ээждээ\n\nхайртай  шүү 💐 ', name: ' Номин\t' });
  assert.deepEqual(r, { ok: true, value: { message: 'Ээждээ хайртай шүү 💐', name: 'Номин' } });
  assert.equal(normalizeWallPost({ message: '   ' }).ok, false);
  assert.equal(normalizeWallPost({ message: '💐💐💐' }).ok, false);
  assert.equal(normalizeWallPost({}).ok, false);
  const long = normalizeWallPost({ message: 'а'.repeat(500), name: 'б'.repeat(100) }).value;
  assert.equal(long.message.length, WALL_LIMITS.message);
  assert.equal(long.name.length, WALL_LIMITS.name);
  assert.equal(normalizeWallPost({ message: 'Сайн уу\u202Eabc\u200B' }).value.message, 'Сайн ууabc');
});

test('hardBlock: contact info', () => {
  for (const s of ['99112233 руу залга', '9911 2233', 'www.site.mn', 'https://x.co', 'site.com орж үзээрэй', '@someone follow', 't.me/abc']) {
    assert.equal(hardBlock(s).reason, 'contact', s);
  }
});

test('hardBlock: bad words, including disguised', () => {
  for (const s of ['новш', 'НОВШ минь', 'н о в ш', 'n0vsh', 'novshhhh', 'янхан', 'pizda', 'Гичий', 'хуй', 'fuck you', 'f.u.c.k', 'нoвш']) {
    assert.equal(hasBadWord(s), true, s);
  }
});

test('hardBlock: normal greetings pass', () => {
  const ok = [
    'Ээждээ хайртай шүү',
    'Бас их баярлалаа',
    'Баасан гарагт уулзъя',
    'Сүхбаатар ахдаа',
    'Валентины мэнд 2026',
    'Хуйвалдаангүй сайхан өдөр',
    'Happy Valentine’s Day, Bat!',
    'Мартын 8-ны баярын мэнд хүргэе 🌷',
    'I love you Saraa',
    'Шинэ оны мэнд',
  ];
  for (const s of ok) assert.equal(hardBlock(s).ok, true, s);
});

test('parseVerdict: strict', () => {
  assert.equal(parseVerdict('{"verdict":"ok"}'), 'ok');
  assert.equal(parseVerdict(' {"verdict":"reject"} '), 'reject');
  assert.equal(parseVerdict('{"verdict":"OK"}'), 'unsure');
  assert.equal(parseVerdict('ok'), 'unsure');
  assert.equal(parseVerdict(''), 'unsure');
  assert.equal(parseVerdict('{"verdict":"ok"} trailing'), 'unsure');
});
