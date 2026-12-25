import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeGreeting, greetingIdFrom, isGreetingId, cutText, LIMITS } from '../src/utils/greeting.js';

test('мэндчилгээ цэгцлэх', () => {
  const r = normalizeGreeting({
    theme: 'shinejil', to: '  Ээж  минь ', from: 'Номин\nба Бат',
    message: '  Шинэ оны мэнд!\r\n\r\n\r\n\r\nХайртай   шүү\u0007 ',
  });
  assert.deepEqual(r, { ok: true, value: {
    theme: 'shinejil', to: 'Ээж минь', from: 'Номин ба Бат', message: 'Шинэ оны мэнд!\n\nХайртай шүү',
  } });
  assert.equal(normalizeGreeting({ theme: '<script>', message: 'Сайн уу' }).value.theme, 'engiin');
  assert.equal(normalizeGreeting({ message: '  \n  ' }).ok, false);
  assert.equal(normalizeGreeting(null).ok, false);
  assert.equal(normalizeGreeting({ message: 'а'.repeat(500) }).value.message.length, LIMITS.message);
});

test('emoji-г хагалахгүй тасдах', () => {
  assert.equal(cutText('ab❤️', 3), 'ab❤');
  assert.equal(cutText('ab😀', 3), 'ab');
  assert.equal(cutText('abc', 10), 'abc');
});

test('мэндчилгээний ID', () => {
  const id = greetingIdFrom([0xff, 0xfe, 0x00, 0x10, 0x7f, 0x80]);
  assert.equal(id.length, 8);
  assert.ok(isGreetingId(id));
  assert.ok(!isGreetingId('abc'));
  assert.ok(!isGreetingId('../../etc'));
  assert.ok(!isGreetingId('abcdefg!'));
});
