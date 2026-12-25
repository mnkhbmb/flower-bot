// QR мэндчилгээ: дэлгүүрийн kiosk дээр мэндчилгээ бичээд QR авна, хүлээн авагч /m/<id>-ээр нээнэ.
// Үүсгэх нь зөвхөн KIOSK_KEY-тэй төхөөрөмжөөс (kiosk tablet) — сайтын зочид мэндчилгээ үүсгэж чадахгүй.
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { saveGreeting, getGreeting } from '../services/sheets.js';
import { normalizeGreeting, greetingIdFrom, isGreetingId } from '../utils/greeting.js';
import { ubToday } from '../utils/periods.js';

const PER_IP_HOUR = 60;     // нэг kiosk цагт
const GLOBAL_DAY = 1000;    // өдөрт — алдаатай скриптээс хамгаалах дээд хязгаар
const hits = new Map();     // ip → [цаг...]
let dayKey = '', dayTotal = 0;

function allow(ip) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== dayKey) { dayKey = today; dayTotal = 0; hits.clear(); }
  if (dayTotal >= GLOBAL_DAY) return false;
  const now = Date.now();
  const list = (hits.get(ip) || []).filter(t => now - t < 3600e3);
  if (list.length >= PER_IP_HOUR) return false;
  list.push(now); hits.set(ip, list); dayTotal++;
  return true;
}

function keyOk(given) {
  const want = process.env.KIOSK_KEY;
  if (!want) return false;   // тохируулаагүй бол хэнд ч зөвшөөрөхгүй
  const a = Buffer.from(String(given || '')), b = Buffer.from(want);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function siteUrl(req) {
  return (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

// POST /api/kiosk/greetings — { key, theme, to, from, message } → { id, url, qr (svg) }
export async function handleCreateGreeting(req, res) {
  if (!process.env.KIOSK_KEY) return res.status(503).json({ error: 'Kiosk тохируулагдаагүй байна (KIOSK_KEY).' });
  if (!keyOk(req.get('x-kiosk-key'))) return res.status(401).json({ error: 'Энэ төхөөрөмж kiosk-д бүртгэгдээгүй байна.', code: 'key' });
  if (!allow(req.ip)) return res.status(429).json({ error: 'Хэт олон мэндчилгээ үүслээ. Түр хүлээгээд дахин оролдоно уу.' });

  const r = normalizeGreeting(req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });

  try {
    const id = greetingIdFrom(crypto.randomBytes(6));
    await saveGreeting({ id, date: ubToday(), ...r.value });
    const url = `${siteUrl(req)}/m/${id}`;
    const qr = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 });
    res.json({ id, url, qr });
  } catch (err) {
    console.error('Мэндчилгээ хадгалах алдаа:', err);
    res.status(500).json({ error: 'Мэндчилгээ хадгалж чадсангүй. Дахин оролдоно уу.' });
  }
}

// GET /api/greetings/:id — хүлээн авагчийн хуудас уншина
const reads = new Map();   // ip → [цаг...] — ID таах оролдлогыг хязгаарлана
function allowRead(ip) {
  const now = Date.now();
  const list = (reads.get(ip) || []).filter(t => now - t < 5 * 60e3);
  if (list.length >= 60) return false;
  list.push(now); reads.set(ip, list);
  if (reads.size > 5000) reads.clear();
  return true;
}

export async function handleGetGreeting(req, res) {
  const id = String(req.params.id || '');
  if (!isGreetingId(id)) return res.status(404).json({ error: 'not_found' });
  if (!allowRead(req.ip)) return res.status(429).json({ error: 'slow' });
  try {
    const g = await getGreeting(id);
    if (!g) return res.status(404).json({ error: 'not_found' });
    res.set('Cache-Control', 'private, max-age=300');
    res.json({ theme: g.theme, to: g.to, from: g.from, message: g.message, date: g.date });
  } catch (err) {
    console.error('Мэндчилгээ унших алдаа:', err);
    res.status(500).json({ error: 'server' });
  }
}
