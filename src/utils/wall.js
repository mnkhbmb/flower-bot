// Мэндчилгээний хана (/hana): коридорын дэлгэцэнд гарах мэндчилгээний цэвэр функцууд.
// Сүлжээний дуудлагагүй — шүүлт, theme, хэмжээ шалгах.
import { cutText } from './greeting.js';

// Коридороос 3–5 метрийн зайнаас уншигдах ёстой тул богино
export const WALL_LIMITS = { message: 100, name: 24 };
export const WALL_THEMES = ['valentine', 'march8', 'engiin'];

// УБ-ын огноо (YYYY-MM-DD) → theme. 2/1–2/14 Валентин, 3/1–3/8 Мартын 8.
export function wallThemeFor(ymd) {
  const m = /^\d{4}-(\d{2})-(\d{2})$/.exec(String(ymd || ''));
  if (!m) return 'engiin';
  const md = Number(m[1]) * 100 + Number(m[2]);
  if (md >= 201 && md <= 214) return 'valentine';
  if (md >= 301 && md <= 308) return 'march8';
  return 'engiin';
}

const CONTROL = /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
const oneLine = s => String(s ?? '').replace(/\r\n?|\n/g, ' ').replace(CONTROL, '').replace(/\s+/g, ' ').trim();

// { message, name } → { ok, value } | { ok:false, error }
export function normalizeWallPost(body) {
  const message = cutText(oneLine(body?.message), WALL_LIMITS.message);
  const name = cutText(oneLine(body?.name), WALL_LIMITS.name);
  if (!message) return { ok: false, error: 'Мэндчилгээгээ бичнэ үү.' };
  if ((message.match(/\p{L}/gu) || []).length < 2) return { ok: false, error: 'Мэндчилгээгээ үгээр бичнэ үү.' };
  return { ok: true, value: { message, name } };
}

// --- Хатуу шүүлт (AI-аас өмнө): муу үг, холбоос, @хаяг, утасны дугаар ---

const TRANSLIT = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'i', к: 'k', л: 'l',
  м: 'm', н: 'n', о: 'o', ө: 'u', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ү: 'u', ф: 'f', х: 'h', ц: 'ts',
  ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'y', ь: 'i', э: 'e', ю: 'yu', я: 'ya',
};
const LEET = { '0': 'o', '1': 'i', '3': 'e', '@': 'a', '$': 's', '!': 'i' };

// Нэг үгийг латин үсэгт шилжүүлж, 3+ давхардсан үсгийг нэг болгоно ("новшшш" → "novsh")
function canon(word) {
  let s = '';
  for (const ch of word.toLowerCase()) s += TRANSLIT[ch] ?? LEET[ch] ?? ch;
  return s.replace(/x/g, 'h').replace(/(.)\1{2,}/g, '$1');
}

// Эхлэлээр нь таарах үгс (хэвийн үгийн эхлэл биш байхаар сонгосон)
const BAD_PREFIX = [
  'novsh', 'yanhan', 'ianhan', 'gichi', 'pizd', 'blya', 'blia', 'blyat', 'suka', 'yoban', 'eban', 'ebal',
  'huilo', 'huinia', 'huinya', 'ulugchin', 'olugchin', 'fuck', 'fuk', 'shit', 'bitch', 'porn', 'dick', 'pussy',
];
// Яг тэр үг байвал (богино тул эхлэлээр таарвал хэвийн үгийг барина: "хуйвалдаан", "Баасан", "бас")
const BAD_EXACT = new Set(['hui', 'huy', 'baas', 'baastai', 'shees', 'sex', 'seks', 'ass', 'mudak', 'pidar', 'pidor']);

function tokens(text) {
  // Үсэг, тоо, leet тэмдэгтээр үг хуваана
  const raw = String(text).toLowerCase().split(/[^\p{L}\p{N}@$!]+/u).filter(Boolean);
  // "н о в ш" гэх мэт нэг үсгээр зай авсан бичлэгийг нийлүүлнэ
  const out = [];
  let run = '';
  for (const t of raw) {
    if ([...t].length === 1) { run += t; continue; }
    if (run.length >= 3) out.push(run);
    run = '';
    out.push(t);
  }
  if (run.length >= 3) out.push(run);
  return out;
}

export function hasBadWord(text) {
  for (const t of tokens(text)) {
    const c = canon(t);
    if (BAD_EXACT.has(c)) return true;
    if (BAD_PREFIX.some(p => c.startsWith(p))) return true;
  }
  return false;
}

const LINK = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|mn|net|org|ru|io|me|info|link|shop|site|xyz)\b|t\.me\/)/i;
const HANDLE = /@[a-z0-9_.]{2,}/i;

// { ok:true } | { ok:false, reason:'contact'|'bad', error }
export function hardBlock(text) {
  const s = String(text || '');
  const digits = (s.match(/\d/g) || []).length;
  if (LINK.test(s) || HANDLE.test(s) || digits >= 7) {
    return { ok: false, reason: 'contact', error: 'Утасны дугаар, холбоос, @хаяг бичих боломжгүй.' };
  }
  if (hasBadWord(s)) {
    return { ok: false, reason: 'bad', error: 'Энэ мэндчилгээг дэлгэцэнд гаргах боломжгүй.' };
  }
  return { ok: true };
}

// AI шүүлтийн хариуг хатуу шалгана: зөвхөн ok | reject | unsure, бусад бүгд unsure.
export function parseVerdict(text) {
  try {
    const v = JSON.parse(String(text || '').trim())?.verdict;
    return ['ok', 'reject', 'unsure'].includes(v) ? v : 'unsure';
  } catch {
    return 'unsure';
  }
}
