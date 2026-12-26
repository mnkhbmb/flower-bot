// ===== ЦЭЦГИЙН ДЭЛГҮҮР — ГОЛ СЕРВЕР =====
import 'dotenv/config';
import express from 'express';
import cron from 'node-cron';
import path from 'path';
import { fileURLToPath } from 'url';
import { handleMessage, pauseForHuman } from './handlers/orderFlow.js';
import { startDiscord, sendHaaltReminder, sendSalaryReminder, sendSalaryPayReminder, sendBaraaReminder, sendTulgaltReport, sendToollogoReminder } from './services/discord.js';
import { startGmailPoller } from './services/gmail.js';
import { startYahooPoller } from './services/yahoo.js';
import { wasSentByBot } from './services/messenger.js';
import { getTopSold } from './services/sheets.js';
import { ubToday, addDays } from './utils/periods.js';
import { handleWebOrder } from './handlers/webOrder.js';
import { handleWebChat } from './handlers/webChat.js';
import { handleCreateGreeting, handleGetGreeting } from './handlers/greeting.js';
import { handleWallPost, handleWallFeed, handleWallQr } from './handlers/wall.js';

const PUBLIC_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

const app = express();
app.set('trust proxy', 1);                 // Railway-ийн proxy-ийн цаана жинхэнэ IP-г авна
app.use(express.json({ limit: '1mb' }));   // вэб захиалга баглааны зурагтай ирдэг

// --- Эрүүл мэндийн шалгалт (Railway-д хэрэгтэй) ---
app.get('/', (req, res) => res.send('🌸 Flower bot ажиллаж байна'));

// --- Пиксел баглааны сайт ---
app.get('/baglaa', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'baglaa.html')));
app.get('/zagvar', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'zagvar.html')));
app.get('/catalog.json', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'catalog.json'), { maxAge: '10m' }));
app.use('/b', express.static(path.join(PUBLIC_DIR, 'b'), { maxAge: '7d', index: false }));
app.get('/test', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'test.html')));
app.get('/trivia', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'trivia.html')));
app.get('/trivia.json', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'trivia.json'), { maxAge: '10m' }));
app.get('/logo.jpg', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'logo.jpg'), { maxAge: '7d' }));
app.post('/api/orders', handleWebOrder);
app.post('/api/chat', handleWebChat);

// --- QR мэндчилгээ: дэлгүүрийн kiosk (/kiosk) → хүлээн авагчийн хуудас (/m/<id>) ---
app.get('/kiosk', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'kiosk.html')));
app.get('/m/:id', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'mendchilgee.html')));
app.post('/api/kiosk/greetings', handleCreateGreeting);
app.get('/api/greetings/:id', handleGetGreeting);

// --- Мэндчилгээний хана: коридорын дэлгэц (/hana) ← утаснаас бичих (/w) ---
app.get('/hana', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'hana.html')));
app.get('/w', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'w.html')));
app.post('/api/wall', handleWallPost);
app.get('/api/wall/feed', handleWallFeed);
app.get('/api/wall/qr', handleWallQr);
app.get('/chat.js', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'chat.js'), { maxAge: '10m' }));

// --- Их зарагддаг цэцгийн эрэмбэ (пиксел баглааны сайтад) ---
// Зөвхөн нэрсийг эрэмбээр нь өгнө, борлуулалтын тоог нийтэд ил гаргахгүй. 10 мин кэштэй.
let topCache = { at: 0, flowers: [] };
app.get('/api/flowers/top', async (req, res) => {
  res.set('Access-Control-Allow-Origin', '*');
  try {
    if (Date.now() - topCache.at > 10 * 60 * 1000) {
      const to = ubToday();
      const from = addDays(to, -29);
      const r = await getTopSold(from, to);
      topCache = { at: Date.now(), flowers: r.flowers.map(f => f.name) };
    }
    res.json({ flowers: topCache.flowers });
  } catch (err) {
    console.error('top flowers алдаа:', err.message);
    res.status(503).json({ flowers: [] });
  }
});

// --- Нууцлалын бодлого (FB App Review-д шаардлагатай) ---
app.get('/privacy', (req, res) => {
  res.set('Content-Type', 'text/html; charset=utf-8').send(`<!DOCTYPE html>
<html lang="mn">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>La Paradiso — Нууцлалын бодлого</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 720px; margin: 40px auto; padding: 0 20px; line-height: 1.6; color: #222; }
    h1 { color: #C9445A; }
    h2 { margin-top: 28px; }
  </style>
</head>
<body>
  <h1>🌸 La Paradiso — Нууцлалын бодлого</h1>
  <p>Сүүлд шинэчилсэн: 2026-06-06</p>

  <p>La Paradiso цэцгийн дэлгүүр (“бид”) нь Facebook Messenger-ийн чатботоор
  дамжуулан үйлчлүүлэгчийн захиалгыг хүлээн авдаг. Энэхүү бодлого нь бид ямар
  мэдээлэл цуглуулдаг, хэрхэн ашигладгийг тайлбарлана.</p>

  <h2>Бид ямар мэдээлэл цуглуулдаг вэ?</h2>
  <ul>
    <li>Таны нэр</li>
    <li>Утасны дугаар</li>
    <li>Хүргэлтийн хаяг (хүргэлт сонгосон тохиолдолд)</li>
    <li>Захиалгын мэдээлэл (сонгосон цэцэг, тоо хэмжээ)</li>
    <li>Чатад илгээсэн мессеж, зураг</li>
  </ul>

  <h2>Мэдээллийг юунд ашигладаг вэ?</h2>
  <p>Зөвхөн таны захиалгыг боловсруулах, хүргэх, тантай холбогдох зорилгоор
  ашиглана. Бид таны мэдээллийг гуравдагч этгээдэд зарж, түгээхгүй.</p>

  <h2>Мэдээлэл хадгалалт</h2>
  <p>Захиалгын мэдээллийг Google Sheets-д аюулгүй хадгална. Зөвхөн эрх бүхий
  ажилтан хандах боломжтой.</p>

  <h2>Мэдээллээ устгуулах</h2>
  <p>Та өөрийн мэдээллийг устгуулахыг хүсвэл доорх и-мэйлээр хандана уу.
  Бид хүсэлтийг хүлээн авснаас хойш боломжит хугацаанд устгана.</p>

  <h2>Холбоо барих</h2>
  <p>И-мэйл: <a href="mailto:sarulllzelo@yahoo.com">sarulllzelo@yahoo.com</a></p>
</body>
</html>`);
});

// --- FB Webhook баталгаажуулалт (анх нэг удаа) ---
app.get('/webhook', (req, res) => {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === process.env.FB_VERIFY_TOKEN) {
    console.log('✅ Webhook баталгаажлаа');
    return res.status(200).send(challenge);
  }
  res.sendStatus(403);
});

// --- FB-ээс ирэх мессеж хүлээн авах ---
app.post('/webhook', async (req, res) => {
  res.sendStatus(200); // FB-д шууд хариу өгнө

  // 'page' = Messenger, 'instagram' = Instagram DM (хоёулаа ижил бүтэцтэй ирдэг)
  if (req.body.object !== 'page' && req.body.object !== 'instagram') return;

  for (const entry of req.body.entry) {
    for (const event of entry.messaging || []) {
      // Echo = хуудаснаас илгээгдсэн мессеж. Ботын өөрийн илгээсэн ID-д
      // байхгүй бол ажилтан гараар бичсэн гэсэн үг — ботыг түр зогсооно.
      // (Echo дээр recipient.id нь хэрэглэгчийн PSID, sender.id нь хуудас.)
      // app_id-аар ялгаж болохгүй: Business Suite-ээс бичихэд ч өөрийн
      // app_id тавигддаг тул мессежийн ID-гаар ялгана.
      if (event.message?.is_echo) {
        if (!wasSentByBot(event.message.mid)) {
          pauseForHuman(event.recipient.id);
        }
        continue;
      }

      const psid = event.sender.id;
      if (event.message) {
        try {
          await handleMessage(psid, event.message);
        } catch (err) {
          console.error('handleMessage алдаа:', err);
        }
      }
    }
  }
});

// --- Сервер асаах ---
const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  console.log(`✅ Сервер ${PORT} порт дээр ажиллаж байна`);
  await startDiscord();
  startGmailPoller();   // Gmail-ийн банкны и-мэйл шалгах (env тохируулсан бол)
  startYahooPoller();   // Хаан банкны мэдэгдэл ирдэг Yahoo шуудан (env тохируулсан бол)
});

// --- CRON: өдөр бүр 20:00-д хаалт/гарлаа бүртгүүлэх сануулга ---
// UTC+8 → 12:00 UTC = 20:00 Улаанбаатар (дэлгүүр хаах цаг)
cron.schedule('0 12 * * *', async () => {
  console.log('🔔 Хаалтын сануулга илгээж байна...');
  try {
    await sendHaaltReminder();
  } catch (err) {
    console.error('Хаалтын сануулга алдаа:', err);
  }
});

// --- CRON: сарын 10, 25-нд 14:00-д цалингийн бүтэн тооцоо + PDF ---
// UTC+8 → 06:00 UTC = 14:00 Улаанбаатар
cron.schedule('0 6 10,25 * *', async () => {
  console.log('💵 Цалингийн тооцоо илгээж байна...');
  try {
    await sendSalaryReminder();
  } catch (err) {
    console.error('Цалин сануулга алдаа:', err);
  }
});

// --- CRON: сарын 10, 25-нд 17:00, 20:00-д "цалингаа шилжүүлээрэй" ---
// UTC+8 → 09:00, 12:00 UTC = 17:00, 20:00 Улаанбаатар
cron.schedule('0 9,12 10,25 * *', async () => {
  console.log('⏰ Цалин шилжүүлэх сануулга илгээж байна...');
  try {
    await sendSalaryPayReminder();
  } catch (err) {
    console.error('Цалин шилжүүлэх сануулга алдаа:', err);
  }
});

// --- CRON: сарын 11, 26-нд 10:00-д дансны тулгалт (#цалин) ---
// Цалингийн хугацаа (10/25) дууссаны маргааш өглөө — Пос-ын мөнгө банкинд орсны дараа.
// UTC+8 → 02:00 UTC = 10:00 Улаанбаатар
cron.schedule('0 2 11,26 * *', async () => {
  console.log('🔎 Дансны тулгалт илгээж байна...');
  try {
    await sendTulgaltReport();
  } catch (err) {
    console.error('Тулгалт алдаа:', err);
  }
});

// --- CRON: Даваа гараг бүр 14:00-д бараа таталтын сануулга ---
// UTC+8 → 06:00 UTC Даваа = 14:00 Улаанбаатар
cron.schedule('0 6 * * 1', async () => {
  console.log('📦 Бараа таталтын сануулга илгээж байна...');
  try {
    await sendBaraaReminder();
  } catch (err) {
    console.error('Бараа сануулга алдаа:', err);
  }
});

// --- CRON: Даваа гараг бүр 10:00-д тооллогын сануулга ---
// UTC+8 → 02:00 UTC Даваа = 10:00 Улаанбаатар
cron.schedule('0 2 * * 1', async () => {
  console.log('🧮 Тооллогын сануулга илгээж байна...');
  try {
    await sendToollogoReminder();
  } catch (err) {
    console.error('Тооллогын сануулга алдаа:', err);
  }
});
