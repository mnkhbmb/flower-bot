// Мэндчилгээний ханын санах ой. Дэлгэц 4 секунд тутам асуудаг тул зөвхөн санах ойгоос уншина;
// Sheets ("Хана" tab) нь эх сурвалж — сервер дахин асахад эндээс ачаална.
import { saveWallPost, loadWallPosts, setWallPostStatus } from './sheets.js';

const FEED_SIZE = 40;
const MAX_AGE_MS = 14 * 24 * 3600e3;   // хуучин баярын мэндчилгээ дараагийн баярт хөвөхгүй
const posts = new Map();   // id → { id, at, date, time, theme, name, message, status }
let ready = false, loading = null;

function load() {
  if (!loading) {
    loading = loadWallPosts()
      .then(rows => {
        rows.forEach((p, i) => {
          if (posts.has(p.id)) return;
          const at = Date.parse(`${p.date}T${p.time || '00:00'}:00+08:00`);
          posts.set(p.id, { ...p, at: Number.isFinite(at) ? at : i });
        });
        ready = true;
      })
      .catch(err => {
        // Sheets ажиллахгүй бол дэлгэц шинэ мэндчилгээгээр үргэлжилнэ; хуучныг минутын дараа дахин ачаална
        console.error('Хана ачаалах алдаа:', err.message);
        ready = true;
        setTimeout(load, 60e3);
      })
      .finally(() => { loading = null; });
  }
  return loading;
}

// Дэлгэцэнд гарах мэндчилгээнүүд (шинэ нь эхэнд): тухайн theme-ийн, 14 хоногоос шинэ.
// at = дэлгэцэнд гарсан цаг (дэлгэц "Дөнгөж сая" тэмдгийг үүгээр тавина). Ачаалж дуусаагүй бол null.
export function wallFeed(theme) {
  if (!ready) { load(); return null; }
  const now = Date.now();
  return [...posts.values()]
    .filter(p => p.status === 'shown' && (!theme || p.theme === theme) && now - p.at < MAX_AGE_MS)
    .sort((a, b) => b.at - a.at)
    .slice(0, FEED_SIZE)
    .map(({ id, name, message, at }) => ({ id, name, message, at }));
}

export function getWallPost(id) {
  return posts.get(id) || null;
}

// Санах ойд шууд нэмнэ (дэлгэцэнд тэр даруй гарна), Sheets-д дараа нь бичнэ.
export async function addWallPost(post) {
  const p = { ...post, at: Date.now() };
  posts.set(p.id, p);
  try {
    await saveWallPost(p);
  } catch (err) {
    console.error('Хана хадгалах алдаа:', err.message);
  }
  return p;
}

// Төлөв солих: санах ойд эхлээд (дэлгэцээс шууд алга болно), дараа нь Sheets.
// Discord-ийн товч дахин асаасны дараа ч ажиллахын тулд санах ойд байхгүй бол ачаална.
export async function setWallStatus(id, status) {
  if (!posts.has(id)) await load();
  const p = posts.get(id);
  if (!p) return { ok: false, error: 'not_found' };
  if (status === 'shown' && p.status !== 'shown') p.at = Date.now();
  p.status = status;
  try {
    await setWallPostStatus(id, status);
    return { ok: true, post: p };
  } catch (err) {
    console.error('Хана төлөв хадгалах алдаа:', err.message);
    return { ok: true, post: p, sheetsError: err.message };
  }
}
