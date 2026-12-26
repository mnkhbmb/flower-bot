// Захиалгын яриа удирдах — товч дарж сонгох flow
import { sendText, sendButtons, sendLinkButton, sendTyping } from '../services/messenger.js';
import { addOrder, getFlowerTypes } from '../services/sheets.js';
import { notifyNewOrder } from '../services/discord.js';
import { askAI, priceFromImage } from '../services/aiChat.js';
import { incomingKind, sharedUrl } from '../utils/messageText.js';
import { CATALOG, STEPS, PAYMENT_INFO, BOUQUET_ALBUM_URL, SHOW_PRICES, SHOP_INFO } from '../config/catalog.js';

// Хэрэглэгч бүрийн ярианы төлөв (санах ой). Production-д Redis/DB зөвлөнө.
const sessions = new Map();

// Захиалгын идэвхтэй алхмууд
const ORDER_STEPS = [
  STEPS.PICK_FLOWER, STEPS.PICK_QTY, STEPS.PICK_DELIVERY,
  STEPS.ASK_NAME, STEPS.ASK_PHONE, STEPS.ASK_ADDRESS, STEPS.CONFIRM,
];

// Ажилтан гараар хариулсан үед бот тухайн хэрэглэгчид түр чимээгүй болно.
// psid → хэдэн хүртэл зогсохыг (ms) хадгална.
const humanPause = new Map();
const HUMAN_PAUSE_MS = 2 * 60 * 60 * 1000;   // 2 цаг

// Page Inbox-оос ажилтан бичихэд дуудагдана (index.js доторх echo боловсруулалт)
export function pauseForHuman(psid) {
  humanPause.set(psid, Date.now() + HUMAN_PAUSE_MS);
  console.log(`⏸️ Ажилтан хариулсан тул бот түр зогслоо: ${psid}`);
}

// Бот зогссон эсэх. Хэрэглэгч "бот" гэж бичвэл шууд сэргэнэ.
function isPausedForHuman(psid, text) {
  const until = humanPause.get(psid);
  if (!until) return false;
  if (Date.now() > until) {
    humanPause.delete(psid);
    return false;
  }
  if (text && /^(бот|bot)$/i.test(text)) {
    humanPause.delete(psid);
    console.log(`▶️ Хэрэглэгч дуудсан тул бот сэргэлээ: ${psid}`);
    return false;
  }
  return true;
}

function getSession(psid) {
  if (!sessions.has(psid)) {
    sessions.set(psid, { step: STEPS.START, order: {} });
  }
  return sessions.get(psid);
}

// Утасны дугаар шалгах — цэг/зай/зураас зайлуулаад 8 оронтой эсэхийг шалгана
function normalizePhone(text) {
  if (!text) return null;
  const digits = text.replace(/\D/g, '');
  return digits.length === 8 ? digits : null;
}

// Бүх ирсэн мессежийг энд чиглүүлнэ
export async function handleMessage(psid, message) {
  const payload = message.quick_reply?.payload;
  const text = message.text?.trim();
  const imageUrl = message.attachments?.find(a => a.type === 'image')?.payload?.url;

  // Устгасан / дэмжигдээгүй мессеж, story-д шошгосон (mention) — хариулахгүй
  const kind = incomingKind(message);
  if (kind === 'ignore') return;

  // "Захиалга өгөх" товч дарвал хэрэглэгч ботыг өөрөө дуудсан гэж үзнэ
  if (payload === 'START_ORDER') humanPause.delete(psid);

  // Ажилтан яриаг аваад байгаа бол бот огт хөндлөнгөөс орохгүй
  if (isPausedForHuman(psid, text)) return;

  const session = getSession(psid);
  await sendTyping(psid);

  // Story-д хариулсан эсвэл пост/reel хуваалцсан: бот аль загвар болохыг
  // харж чадахгүй тул ажилтанд үлдээнэ (Inbox дээр story/пост нь харагдана).
  if (kind === 'story_reply' || kind === 'share') {
    const url = sharedUrl(message);
    if (ORDER_STEPS.includes(session.step)) {
      const note = kind === 'story_reply' ? 'Story-д хариулсан' : 'Пост хуваалцсан';
      session.order.note = [session.order.note, url ? `${note}: ${url}` : note].filter(Boolean).join(' | ');
      await sendText(psid, 'Хүлээн авлаа 🌸 Ажилтан захиалгатай тань хамт харна.');
      return repeatStep(psid, session);
    }
    await sendButtons(
      psid,
      'Баярлалаа 🌸 Энэ загварын талаар ажилтан тань удахгүй хариулна.',
      [{ title: '🌸 Захиалга өгөх', payload: 'START_ORDER' }]
    );
    pauseForHuman(psid);
    return;
  }

  // Захиалга эхлүүлэх товч — хаанаас ч ажиллана (AI горимоос гарах ч мөн)
  if (payload === 'START_ORDER') {
    return askFlower(psid, session);
  }

  // AI чат руу орох товч
  if (payload === 'AI_CHAT') {
    return enterAiChat(psid, session);
  }

  // Баглааны цомог үзэх товч
  if (payload === 'VIEW_ALBUM') {
    await sendLinkButton(psid, 'Манай баглааны загварууд энд байна 📸', [
      { title: '📸 Баглаа үзэх', url: BOUQUET_ALBUM_URL },
    ]);
    return showMenu(psid, session);
  }

  // Цагийн хуваарь / хаяг товч
  if (payload === 'SHOW_HOURS') {
    await sendText(
      psid,
      `🕙 Цагийн хуваарь: ${SHOP_INFO.hours}\n📍 Хаяг: ${SHOP_INFO.address}\n🚚 ${SHOP_INFO.delivery}`
    );
    return showMenu(psid, session);
  }

  // Байршил / газрын зураг товч
  if (payload === 'SHOW_MAP') {
    await sendLinkButton(psid, `📍 ${SHOP_INFO.address}`, [
      { title: '🗺️ Газрын зураг нээх', url: SHOP_INFO.maps },
    ]);
    return showMenu(psid, session);
  }

  // Хаанаас ч "меню" гэж бичихэд эхний цэс рүү буцна
  if (text && /^(меню|menu|цэс|эхлэх|start)$/i.test(text)) {
    return showMenu(psid, session);
  }

  // Зураг ирвэл
  if (imageUrl) {
    // Захиалгын дундуур бол flow-г эвдэхгүй — зургийг тэмдэглэлд хадгалаад үргэлжлүүлнэ
    if (ORDER_STEPS.includes(session.step)) {
      session.order.note = [session.order.note, `Зураг: ${imageUrl}`].filter(Boolean).join(' | ');
      await sendText(psid, 'Зургийг хүлээн авлаа 📸 Ажилтан захиалгатай тань хамт харна.');
      return repeatStep(psid, session);
    }
    // Бусад үед — барагцаа тайлбар хэлж AI горимд оруулна
    return handleImage(psid, session, imageUrl);
  }

  // AI чат горим
  if (session.step === STEPS.AI_CHAT) {
    return handleAiChat(psid, session, text);
  }

  // Эхлэл — цэс харуулна
  if (session.step === STEPS.START) {
    return showMenu(psid, session);
  }

  switch (session.step) {
    case STEPS.PICK_FLOWER:
      if (payload?.startsWith('FLOWER_')) {
        const idx = Number(payload.replace('FLOWER_', ''));
        const name = session.flowerOptions?.[idx];
        if (name) {
          session.order.flower = name;
          // Агуулахын нэр CATALOG-т байвал үнийг нь авна, үгүй бол ажилтан тогтооно
          const cat = Object.values(CATALOG).find(v => v.label === name);
          session.order.unitPrice = cat?.unitPrice ?? 0;
          return askQty(psid, session);
        }
      }
      break;

    case STEPS.PICK_QTY: {
      let qty;
      if (payload?.startsWith('QTY_')) {
        qty = Number(payload.replace('QTY_', ''));
      } else if (text && !isNaN(Number(text))) {
        qty = Number(text);
      }
      if (qty !== undefined) {
        if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
          await sendText(psid, 'Тоо ширхэг 1-ээс 100 хооронд бүхэл тоо байх ёстой. Дахин оруулна уу 🌸');
          return;
        }
        session.order.qty = qty;
        return askDelivery(psid, session);
      }
      break;
    }

    case STEPS.PICK_DELIVERY:
      if (payload === 'DELIVERY_YES') {
        session.order.delivery = true;
        return askName(psid, session);
      }
      if (payload === 'DELIVERY_NO') {
        session.order.delivery = false;
        return askName(psid, session);
      }
      break;

    case STEPS.ASK_NAME:
      if (!text) {
        await sendText(psid, 'Нэрээ бичиж илгээнэ үү 🌸');
        return;
      }
      // Асуулт эсвэл хэт урт өгүүлбэр нэр биш байх магадлалтай
      if (text.includes('?') || text.length > 40) {
        await sendText(psid, 'Зөвхөн нэрээ бичиж илгээнэ үү 🌸 (жишээ: Болормаа)');
        return;
      }
      session.order.name = text;
      return askPhone(psid, session);

    case STEPS.ASK_PHONE: {
      const phone = normalizePhone(text);
      if (!phone) {
        await sendText(psid, 'Утасны дугаар 8 оронтой байх ёстой. Жишээ: 99112233 📞');
        return;
      }
      session.order.phone = phone;
      if (session.order.delivery) return askAddress(psid, session);
      return showConfirm(psid, session);
    }

    case STEPS.ASK_ADDRESS:
      if (!text) {
        await sendText(psid, 'Хүргэх хаягаа бичиж илгээнэ үү 📍');
        return;
      }
      session.order.address = text;
      return showConfirm(psid, session);

    case STEPS.CONFIRM:
      if (payload === 'CONFIRM_YES') return finishOrder(psid, session);
      if (payload === 'CONFIRM_NO') {
        sessions.delete(psid);
        await sendText(psid, 'Захиалга цуцлагдлаа. Дахин эхлэхийг хүсвэл "захиалга" гэж бичнэ үү 🌸');
        return;
      }
      break;
  }

  // Ойлгомжгүй мессежид — товчнууд алга болсон байж болзошгүй тул
  // одоогийн алхмыг товчтой нь дахин үзүүлнэ (гацахаас сэргийлнэ)
  if (ORDER_STEPS.includes(session.step)) {
    await sendText(psid, 'Уучлаарай, ойлгосонгүй 🌸');
    return repeatStep(psid, session);
  }
  return showMenu(psid, session);
}

// ===== ЦЭС БА AI ЧАТ =====

// Эхний цэс — захиалга / асуулт / баглаа
async function showMenu(psid, session) {
  session.step = STEPS.START;
  await sendButtons(
    psid,
    'Сайн байна уу! La Paradiso цэцгийн дэлгүүрт тавтай морил 🌸\nТанд юугаар туслах вэ?',
    [
      { title: '🌸 Захиалга өгөх', payload: 'START_ORDER' },
      { title: '💬 Асуулт асуух', payload: 'AI_CHAT' },
      { title: '📸 Баглаа үзэх', payload: 'VIEW_ALBUM' },
      { title: '🕙 Цагийн хуваарь', payload: 'SHOW_HOURS' },
      { title: '🗺️ Байршил', payload: 'SHOW_MAP' },
    ]
  );
}

// AI чат горимд орох
async function enterAiChat(psid, session) {
  session.step = STEPS.AI_CHAT;
  session.aiHistory = [];
  await sendButtons(
    psid,
    'Юу асуух вэ? Үнэ, хүргэлт, баглааны талаар хариулъя 💬\n\nЗахиалга өгөхийг хүсвэл "захиалга" гэж бичээрэй.',
    [{ title: '🌸 Захиалга өгөх', payload: 'START_ORDER' }]
  );
}

// AI горим дахь текст асуултыг боловсруулах
async function handleAiChat(psid, session, text) {
  if (/захиалга/i.test(text || '')) return askFlower(psid, session);
  if (!text) {
    await sendText(psid, 'Асуултаа бичиж илгээнэ үү 💬');
    return;
  }
  session.aiHistory = session.aiHistory || [];
  try {
    const reply = await askAI(session.aiHistory.slice(-8), text);
    session.aiHistory.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
    if (session.aiHistory.length > 16) session.aiHistory = session.aiHistory.slice(-16);
    await sendButtons(psid, reply, [{ title: '🌸 Захиалга өгөх', payload: 'START_ORDER' }]);
  } catch (err) {
    console.error('AI chat error:', err.message);
    await sendText(psid, 'Уучлаарай, одоо хариулж чадсангүй. Захиалга өгөх бол "захиалга" гэж бичнэ үү 🌸');
  }
}

// Ирсэн зургийг барагцаа үнээр хариулах
async function handleImage(psid, session, imageUrl) {
  session.step = STEPS.AI_CHAT;
  session.aiHistory = session.aiHistory || [];
  try {
    const reply = await priceFromImage(imageUrl);
    session.aiHistory.push({ role: 'user', content: '[зураг илгээв]' }, { role: 'assistant', content: reply });
    await sendButtons(psid, reply, [{ title: '🌸 Захиалга өгөх', payload: 'START_ORDER' }]);
  } catch (err) {
    console.error('Image price error:', err.message);
    await sendText(psid, 'Зургийг уншиж чадсангүй. Ажилтан тань тун удахгүй хариулна 🌸');
  }
}

// Одоогийн алхмын асуултыг дахин асуух (зураг г.м завсарласны дараа)
async function repeatStep(psid, session) {
  switch (session.step) {
    case STEPS.PICK_FLOWER: {
      const note = session.order.note;   // askFlower order-г шинэчилдэг тул тэмдэглэлийг хадгална
      await askFlower(psid, session);
      session.order.note = note;
      return;
    }
    case STEPS.PICK_QTY:       return askQty(psid, session);
    case STEPS.PICK_DELIVERY:  return askDelivery(psid, session);
    case STEPS.ASK_NAME:       return askName(psid, session);
    case STEPS.ASK_PHONE:      return askPhone(psid, session);
    case STEPS.ASK_ADDRESS:    return askAddress(psid, session);
    case STEPS.CONFIRM:        return showConfirm(psid, session);
  }
}

// ===== АЛХАМ БҮР =====

async function askFlower(psid, session) {
  session.step = STEPS.PICK_FLOWER;
  session.order = {};

  // Агуулахаас (Төрөл=Цэцэг, үлдэгдэлтэй) цэцгүүдийг уншина; бүтэхгүй бол CATALOG fallback
  let options = [];
  try {
    const flowers = await getFlowerTypes();
    options = flowers.filter(f => f.stock > 0).map(f => f.name);
  } catch (err) {
    console.error('Цэцгийн жагсаалт унших алдаа:', err.message);
  }
  if (options.length === 0) {
    options = Object.values(CATALOG).map(v => v.label);
  }

  // Quick reply дээд тал нь 13 товч, гарчиг 20 тэмдэгт
  session.flowerOptions = options.slice(0, 13);
  await sendButtons(
    psid,
    'Ямар цэцэг сонирхож байна вэ? 🌸',
    session.flowerOptions.map((name, i) => ({
      title: name.slice(0, 20),
      payload: `FLOWER_${i}`,
    }))
  );
}

async function askQty(psid, session) {
  session.step = STEPS.PICK_QTY;
  await sendButtons(
    psid,
    `${session.order.flower} сонголоо.\nХэдэн ширхэг / баглаа авах вэ?`,
    [1, 5, 10, 25, 50].map(n => ({ title: String(n), payload: `QTY_${n}` }))
  );
}

async function askDelivery(psid, session) {
  session.step = STEPS.PICK_DELIVERY;
  await sendButtons(psid, 'Хүргэлт хэрэгтэй юу?', [
    { title: '🚚 Тийм, хүргүүлнэ', payload: 'DELIVERY_YES' },
    { title: '🏬 Үгүй, очиж авна', payload: 'DELIVERY_NO' },
  ]);
}

async function askName(psid, session) {
  session.step = STEPS.ASK_NAME;
  await sendText(psid, 'Нэрээ бичнэ үү:');
}

async function askPhone(psid, session) {
  session.step = STEPS.ASK_PHONE;
  await sendText(psid, 'Утасны дугаараа бичнэ үү:');
}

async function askAddress(psid, session) {
  session.step = STEPS.ASK_ADDRESS;
  await sendText(psid, 'Хүргэх хаягаа бичнэ үү:');
}

async function showConfirm(psid, session) {
  session.step = STEPS.CONFIRM;
  const o = session.order;
  let summary = `Танай захиалга:\n🌸 ${o.flower} x ${o.qty}\n`;
  // Үнэ харуулах горимд л нийт дүнг харуулна
  if (SHOW_PRICES) {
    summary += `💰 Нийт: ${(o.qty * o.unitPrice).toLocaleString()}₮\n`;
  } else {
    summary += `💰 Үнийг ажилтан баталгаажуулна\n`;
  }
  summary += o.delivery ? `🚚 Хүргэлт: ${o.address}\n` : '🏬 Дэлгүүрээс авна\n';
  summary += `📞 ${o.phone}\n\nЗөв үү?`;
  await sendButtons(psid, summary, [
    { title: '✅ Баталгаажуулах', payload: 'CONFIRM_YES' },
    { title: '✏️ Цуцлах', payload: 'CONFIRM_NO' },
  ]);
}

async function finishOrder(psid, session) {
  try {
    const saved = await addOrder(session.order);   // Sheets руу бичих
    await notifyNewOrder(saved);                    // Discord руу мэдэгдэх
    const closing = SHOW_PRICES
      ? `Баярлалаа! Захиалга ${saved.orderId} хүлээн авлаа 🌸\n` +
        `Төлбөрийн мэдээлэл:\n${PAYMENT_INFO}\n\nБид удахгүй холбогдоно.`
      : `Баярлалаа! Захиалга ${saved.orderId} хүлээн авлаа 🌸\n` +
        `Ажилтан тань үнэ болон төлбөрийн мэдээллийг хэлэхээр удахгүй холбогдоно.`;
    await sendText(psid, closing);
  } catch (err) {
    console.error('Order save error:', err);
    await sendText(psid, 'Захиалга хадгалахад алдаа гарлаа. Дахин оролдоно уу 🙏');
  }
  sessions.delete(psid);
}
