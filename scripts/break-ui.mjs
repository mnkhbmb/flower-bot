// DEV ONLY — production-д ачаалагдахгүй (src/index.js үүнийг импортлохгүй).
// /zagvar-ыг хамгийн муу өгөгдлөөр шалгах сервер:  node scripts/break-ui.mjs  →  http://localhost:3100/zagvar?data=worst
// ?data=demo | worst | empty | one | huge — catalog.json-ийг өгөгдлийн хил дээр нь сольж, доор нь шилжүүлэгч тавина.
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { normalizeGreeting, greetingIdFrom } from '../src/utils/greeting.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const FIX_DIR = path.join(ROOT, 'test', 'fixtures');
const STATES = ['demo', 'worst', 'empty', 'one', 'huge'];
const LABELS = { demo: 'Demo data', worst: 'Worst case', empty: 'Empty', one: 'One', huge: '1,000' };

function fixture(state) {
  const demo = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'catalog.json'), 'utf8'));
  if (state === 'worst') return JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'catalog-worst.json'), 'utf8'));
  if (state === 'empty') return [];
  if (state === 'one') return [{ ...demo[6], photos: [demo[6].photos[0]] }];
  if (state === 'huge') return Array.from({ length: 1000 }, (_, k) => ({ ...demo[k % demo.length], id: demo[k % demo.length].id }));
  return demo;
}

// Хуудас нь /catalog.json-ийг query-гүй дууддаг тул төлвийг Referer-ээс уншина
function stateOf(req) {
  try {
    const q = new URL(req.get('referer') || req.originalUrl, 'http://x').searchParams.get('data');
    return STATES.includes(q) ? q : 'demo';
  } catch { return 'demo'; }
}

const TOGGLE = `
<div id="__bu" style="position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:99999;display:flex;gap:2px;padding:3px;background:#e5e5e5;border-radius:999px;font:500 12px system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.2)">
${STATES.map(s => `<a href="?data=${s}" data-s="${s}" style="padding:5px 10px;border-radius:999px;color:#222;text-decoration:none">${LABELS[s]}</a>`).join('')}
</div>
<script>(function(){var s=new URLSearchParams(location.search).get('data')||'demo';
document.querySelectorAll('#__bu a').forEach(function(a){if(a.dataset.s===s){a.style.background='#fff';a.style.boxShadow='0 1px 2px rgba(0,0,0,.15)';}
a.href='?data='+a.dataset.s+location.hash;});
window.addEventListener('hashchange',function(){document.querySelectorAll('#__bu a').forEach(function(a){a.href='?data='+a.dataset.s+location.hash;});});})();</script>`;

const app = express();
app.get('/zagvar', (req, res) => {
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'zagvar.html'), 'utf8');
  res.type('html').send(html.replace('</body>', TOGGLE + '\n</body>'));
});
app.get('/catalog.json', (req, res) => { res.set('Cache-Control', 'no-store'); res.json(fixture(stateOf(req))); });
app.use('/b', express.static(path.join(PUBLIC_DIR, 'b'), { index: false }));
app.get('/logo.jpg', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'logo.jpg')));
app.get('/chat.js', (req, res) => res.type('js').send(''));   // чат энэ шалгалтад хамаарахгүй
app.post('/api/orders', express.json(), (req, res) => res.json({ ok: true, orderId: 'W-20261206-1284' }));

// /baglaa — өгөгдлийн хил нь localStorage дахь ноорог (lp_baglaa_v1). ?data=<төлөв> үед хуудасны скриптээс өмнө тавина.
const BAGLAA_STATES = ['demo', 'worst', 'longword', 'newline', 'one'];
const BAGLAA_LABELS = { demo: 'Demo data', worst: 'Worst case', longword: 'Урт үг', newline: 'Мөр шилжилт', one: 'One' };
app.get('/baglaa', (req, res) => {
  const drafts = JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'baglaa-drafts.json'), 'utf8'));
  const s = BAGLAA_STATES.includes(req.query.data) ? req.query.data : 'demo';
  const seed = `<script>try{${s === 'demo' ? "localStorage.removeItem('lp_baglaa_v1')"
    : `localStorage.setItem('lp_baglaa_v1',${JSON.stringify(JSON.stringify(drafts[s]))})`}}catch(e){}</script>`;
  const toggle = TOGGLE.replace(/<a href[\s\S]*?<\/div>/, BAGLAA_STATES.map(k =>
    `<a href="?data=${k}" data-s="${k}" style="padding:5px 10px;border-radius:999px;color:#222;text-decoration:none">${BAGLAA_LABELS[k]}</a>`).join('') + '\n</div>');
  const html = fs.readFileSync(path.join(PUBLIC_DIR, 'baglaa.html'), 'utf8');
  res.type('html').send(html.replace('<body>', '<body>' + seed).replace('</body>', toggle + '\n</body>'));
});
app.get('/api/flowers/top', (req, res) => res.json({ flowers: ['сарнай', 'лили', 'гербера', 'удвал'] }));

// QR мэндчилгээ — Sheets-ийн оронд санах ой. /kiosk?key=dev, /m/worst01 гэх мэт.
const greetings = new Map(Object.entries(JSON.parse(fs.readFileSync(path.join(FIX_DIR, 'greetings.json'), 'utf8'))));
app.get('/kiosk', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'kiosk.html')));
app.get('/m/:id', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'mendchilgee.html')));
app.post('/api/kiosk/greetings', express.json(), async (req, res) => {
  if (req.get('x-kiosk-key') !== 'dev') return res.status(401).json({ error: 'Энэ төхөөрөмж kiosk-д бүртгэгдээгүй байна.', code: 'key' });
  const r = normalizeGreeting(req.body);
  if (!r.ok) return res.status(400).json({ error: r.error });
  const id = greetingIdFrom(crypto.randomBytes(6));
  greetings.set(id, r.value);
  const url = `${req.protocol}://${req.get('host')}/m/${id}`;
  res.json({ id, url, qr: await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }) });
});
app.get('/api/greetings/:id', (req, res) => {
  const g = greetings.get(req.params.id);
  if (req.params.id === 'err50000') return res.status(500).json({ error: 'server' });
  return g ? res.json(g) : res.status(404).json({ error: 'not_found' });
});

const port = Number(process.env.BREAK_UI_PORT || 3100);
app.listen(port, () => console.log(`break-ui: http://localhost:${port}/zagvar?data=worst`));
