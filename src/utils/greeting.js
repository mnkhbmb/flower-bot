// QR мэндчилгээний цэвэр логик (Sheets/Discord дуудлагагүй).
// Дэлгүүрийн kiosk дээр мэндчилгээ бичээд QR авна → хүлээн авагч уншуулахад /m/<id> нээгдэнэ.

export const THEMES = ['shinejil', 'tursun', 'hair', 'engiin'];
export const LIMITS = { to: 40, from: 40, message: 300 };

// UTF-16 хязгаараар тасдахдаа emoji-г хагалахгүй
export function cutText(s, n) {
  s = String(s ?? '');
  if (s.length <= n) return s;
  const c = s.slice(0, n);
  return /[\uD800-\uDBFF]$/.test(c) ? c.slice(0, -1) : c;
}

function clean(s, n, multiline) {
  let t = String(s ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '');   // удирдах тэмдэгтүүд (\n, \t-ээс бусад)
  t = multiline
    ? t.split('\n').map(l => l.replace(/[ \t]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim()
    : t.replace(/\s+/g, ' ').trim();
  return cutText(t, n).trim();
}

// Kiosk-оос ирсэн өгөгдлийг шалгаж цэгцэлнэ
export function normalizeGreeting(body) {
  const b = body || {};
  const theme = THEMES.includes(b.theme) ? b.theme : 'engiin';
  const message = clean(b.message, LIMITS.message, true);
  if (!message) return { ok: false, error: 'Мэндчилгээгээ бичнэ үү.' };
  return {
    ok: true,
    value: { theme, to: clean(b.to, LIMITS.to, false), from: clean(b.from, LIMITS.from, false), message },
  };
}

// 6 санамсаргүй байт → 8 тэмдэгт (base64url). Дараалсан дугаар биш тул таах боломжгүй.
export function greetingIdFrom(bytes) {
  return Buffer.from(bytes).toString('base64url');
}
export function isGreetingId(id) {
  return /^[A-Za-z0-9_-]{8}$/.test(String(id || ''));
}
