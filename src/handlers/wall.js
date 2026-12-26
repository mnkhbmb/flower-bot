// Мэндчилгээний хана: хүмүүс QR уншуулж /w хуудсаас бичнэ → шүүлт → коридорын дэлгэц (/hana).
// Дараалал: шалгах → хязгаар → муу үгийн жагсаалт → AI (спам API дуудлага зарцуулахгүй).
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { normalizeWallPost, hardBlock, wallThemeFor, WALL_THEMES } from '../utils/wall.js';
import { greetingIdFrom } from '../utils/greeting.js';
import { ubToday } from '../utils/periods.js';
import { addWallPost, wallFeed } from '../services/wall.js';
import { moderateWallPost } from '../services/wallModeration.js';
import { notifyWallPost } from '../services/discord.js';

// Худалдааны төвийн Wi-Fi, мобайл сүлжээнд олон хүн нэг IP-тэй байдаг тул
// гол хязгаар нь төхөөрөмж бүрийн токен; IP-ийн хязгаар сул.
const LIMITS = { deviceMin: 3, deviceHour: 15, ip10m: 40, day: 600 };
const hits = new Map();   // key → [цаг...]
let dayKey = '', dayTotal = 0;

function count(key, windowMs, max, now) {
  const list = (hits.get(key) || []).filter(t => now - t < windowMs);
  hits.set(key, list);
  return list.length < max;
}

function allow(device, ip) {
  const today = ubToday();
  if (today !== dayKey) { dayKey = today; dayTotal = 0; hits.clear(); }
  if (dayTotal >= LIMITS.day) return false;
  const now = Date.now();
  const dk = `d:${device}`, ik = `i:${ip}`;
  if (!count(`${dk}:m`, 60e3, LIMITS.deviceMin, now)) return false;
  if (!count(`${dk}:h`, 3600e3, LIMITS.deviceHour, now)) return false;
  if (!count(ik, 600e3, LIMITS.ip10m, now)) return false;
  for (const k of [`${dk}:m`, `${dk}:h`, ik]) hits.get(k).push(now);
  dayTotal++;
  if (hits.size > 20000) hits.clear();
  return true;
}

// Нэг төхөөрөмжөөс яг ижил мэндчилгээг 10 минутын дотор давтахгүй (бусад хүн ижил загвар бичиж болно)
const recent = new Map();   // device|message → цаг
function repeated(device, message) {
  const now = Date.now(), key = `${device}|${message.toLowerCase()}`;
  for (const [k, t] of recent) if (now - t > 600e3) recent.delete(k);
  if (recent.has(key)) return true;
  recent.set(key, now);
  return false;
}

function siteUrl(req) {
  return (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/+$/, '');
}

const ubTime = () => new Date().toLocaleTimeString('en-GB', { timeZone: 'Asia/Ulaanbaatar', hour: '2-digit', minute: '2-digit' });

// POST /api/wall — { message, name, device } → { status: 'shown' | 'pending' } | { status: 'rejected', error }
export async function handleWallPost(req, res) {
  // Discord суваггүй бол ажилтан устгаж чадахгүй — хэнд ч дэлгэцэнд бичүүлэхгүй (fail closed)
  if (!process.env.DISCORD_WALL_CHANNEL_ID) return res.status(503).json({ error: 'Мэндчилгээний хана одоогоор ажиллахгүй байна.' });
  const r = normalizeWallPost(req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });
  const { message, name } = r.value;

  const device = /^[A-Za-z0-9_-]{8,64}$/.test(req.body?.device || '') ? req.body.device : req.ip;
  if (!allow(device, req.ip)) {
    return res.status(429).json({ error: 'Хэт олон удаа илгээлээ. Түр хүлээгээд дахин оролдоно уу.' });
  }

  const block = hardBlock(`${message} ${name}`);
  if (!block.ok) return res.status(400).json({ status: 'rejected', error: block.error });

  if (repeated(device, message)) {
    return res.status(400).json({ status: 'rejected', error: 'Энэ мэндчилгээг саяхан илгээсэн байна 🙂' });
  }

  const { verdict, reason } = await moderateWallPost({ message, name });
  let status = verdict === 'ok' ? 'shown' : verdict === 'reject' ? 'rejected' : 'pending';
  const date = ubToday();
  const post = {
    id: greetingIdFrom(crypto.randomBytes(6)), date, time: ubTime(),
    theme: wallThemeFor(date), name, message, status,
  };

  // Эхлээд Discord-д "Устгах" товчтой мэдэгдэнэ; бүтэхгүй бол дэлгэцэнд гаргахгүй (pending)
  if (status !== 'rejected') {
    try {
      await notifyWallPost(post, reason);
    } catch (err) {
      console.error('Хана Discord мэдэгдэл алдаа:', err.message);
      if (status === 'shown') post.status = status = 'pending';
    }
  }
  await addWallPost(post);

  if (status === 'rejected') {
    return res.status(400).json({ status, error: 'Энэ мэндчилгээг дэлгэцэнд гаргах боломжгүй.' });
  }
  res.json({ status });
}

// GET /api/wall/feed?theme= — дэлгэц 4 секунд тутам асууна. Санах ойгоос л уншина.
export function handleWallFeed(req, res) {
  res.set('Cache-Control', 'no-store');
  const forced = WALL_THEMES.includes(req.query.theme) ? req.query.theme : null;
  const theme = forced || wallThemeFor(ubToday());
  const items = wallFeed(theme);
  if (!items) return res.status(503).json({ error: 'loading' });
  res.json({ theme, items });
}

// GET /api/wall/qr — дэлгэцийн QR (/w руу)
let qrCache = { url: '', svg: '' };
export async function handleWallQr(req, res) {
  const url = `${siteUrl(req)}/w`;
  if (qrCache.url !== url) {
    qrCache = { url, svg: await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }) };
  }
  res.set('Cache-Control', 'public, max-age=3600');
  res.type('image/svg+xml').send(qrCache.svg);
}
