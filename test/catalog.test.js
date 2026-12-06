import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// public/catalog.json-ийн дүрэм: /zagvar дээр зөв харагдах, захиалга Discord-д ойлгомжтой очих
const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');
const catalog = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'catalog.json'), 'utf8'));
const CATS = ['mixed', 'tulip', 'lily', 'rose', 'simple'];   // public/zagvar.html → CATS
const MAX_NAME = 40;

test('catalog.json: баглаа бүр зөв бүртгэгдсэн', () => {
  const ids = new Set();
  for (const b of catalog) {
    assert.match(b.id, /^[a-z0-9-]+$/, `${b.id}: ID зөвхөн жижиг латин үсэг, тоо, зураас`);
    assert.ok(!ids.has(b.id), `${b.id}: ID давхардсан`);
    ids.add(b.id);
    assert.ok(b.name && b.name.trim().length > 0, `${b.id}: нэр хоосон`);
    assert.ok(b.name.length <= MAX_NAME, `${b.id}: нэр ${b.name.length} тэмдэгт (${MAX_NAME}-аас ихгүй)`);
    assert.ok(CATS.includes(b.cat), `${b.id}: "${b.cat}" ангилал шүүлтүүрт алга`);
    assert.ok(Array.isArray(b.photos) && b.photos.length > 0, `${b.id}: зураг алга`);
    for (const f of [`${b.id}-s.jpg`, ...b.photos]) {
      assert.ok(fs.existsSync(path.join(PUBLIC_DIR, 'b', f)), `${b.id}: public/b/${f} файл алга`);
    }
  }
});
