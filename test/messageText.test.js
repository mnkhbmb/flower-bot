import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMessage, incomingKind, sharedUrl, MAX_MESSAGE_BYTES } from '../src/utils/messageText.js';

const b = s => Buffer.byteLength(s, 'utf8');

test('splitMessage: short text stays one part, empty gives none', () => {
  assert.deepEqual(splitMessage('Сайн байна уу'), ['Сайн байна уу']);
  assert.deepEqual(splitMessage('   '), []);
  assert.deepEqual(splitMessage(null), []);
});

test('splitMessage: long Cyrillic text fits the byte limit, nothing lost', () => {
  const sentence = 'Сарнайн баглаа маш гоё болж байна. ';
  const text = sentence.repeat(60).trim();
  const parts = splitMessage(text);
  assert.ok(parts.length > 1);
  for (const p of parts) assert.ok(b(p) <= MAX_MESSAGE_BYTES, `${b(p)} bytes`);
  assert.equal(parts.join(' ').replace(/\s+/g, ' '), text.replace(/\s+/g, ' '));
  // өгүүлбэрийн төгсгөлөөр таслана
  assert.ok(parts[0].endsWith('.'));
});

test('splitMessage: no spaces and emoji are not cut in half', () => {
  const text = '🌸'.repeat(600);
  const parts = splitMessage(text);
  for (const p of parts) {
    assert.ok(b(p) <= MAX_MESSAGE_BYTES);
    assert.ok(!/[\uD800-\uDBFF]$/.test(p));
  }
  assert.equal(parts.join(''), text);
});

test('incomingKind', () => {
  assert.equal(incomingKind({ text: 'hi' }), 'normal');
  assert.equal(incomingKind({ is_deleted: true }), 'ignore');
  assert.equal(incomingKind({ is_unsupported: true }), 'ignore');
  assert.equal(incomingKind({ attachments: [{ type: 'story_mention', payload: { url: 'u' } }] }), 'ignore');
  assert.equal(incomingKind({ text: 'хэд вэ', reply_to: { story: { url: 's', id: '1' } } }), 'story_reply');
  assert.equal(incomingKind({ attachments: [{ type: 'ig_reel', payload: { url: 'r' } }] }), 'share');
  assert.equal(incomingKind({ attachments: [{ type: 'image', payload: { url: 'i' } }] }), 'normal');
  assert.equal(incomingKind({ text: 'ok', reply_to: { mid: 'm1' } }), 'normal');
});

test('sharedUrl', () => {
  assert.equal(sharedUrl({ reply_to: { story: { url: 's' } } }), 's');
  assert.equal(sharedUrl({ attachments: [{ type: 'share', payload: { url: 'p' } }] }), 'p');
  assert.equal(sharedUrl({ text: 'x' }), null);
});
