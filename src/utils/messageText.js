// Messenger / Instagram мессежийн цэвэр туслах функцууд (сүлжээний дуудлагагүй).

// Instagram нэг текст мессежийг 1000 байтаар (UTF-8) хязгаарладаг, Messenger
// 2000 тэмдэгтээр. Кирилл үсэг 2 байт тул 1000 байт ≈ 500 үсэг. Хоёуланд нь
// таарахаар 1000 байтаар хуваана.
export const MAX_MESSAGE_BYTES = 1000;

const bytes = s => Buffer.byteLength(s, 'utf8');

// Урт текстийг хэд хэдэн хэсэг болгоно. Догол мөр → мөр → өгүүлбэр → үг гэсэн
// дарааллаар таслах цэг хайж, emoji/surrogate pair-ийг дундуур нь тасалдаггүй.
export function splitMessage(text, maxBytes = MAX_MESSAGE_BYTES) {
  const clean = String(text ?? '').trim();
  if (!clean) return [];
  const parts = [];
  let rest = clean;
  while (bytes(rest) > maxBytes) {
    // maxBytes-д багтах хамгийн урт эхлэл (код цэгээр)
    const chars = Array.from(rest);
    let fit = 0, size = 0;
    while (fit < chars.length && size + bytes(chars[fit]) <= maxBytes) {
      size += bytes(chars[fit]);
      fit++;
    }
    const head = chars.slice(0, fit).join('');
    // Хэт богино хэсэг үлдээхгүйн тулд таслах цэгийг эхний хагасаас хойш хайна
    const min = Math.floor(head.length / 2);
    let cut = -1;
    for (const re of [/\n\s*\n/g, /\n/g, /[.!?…](?=\s)/g, /\s/g]) {
      let m, last = -1;
      re.lastIndex = 0;
      while ((m = re.exec(head))) {
        const end = m.index + m[0].length;
        if (end >= min) last = end;
      }
      if (last > 0) { cut = last; break; }
    }
    if (cut <= 0) cut = head.length;
    const piece = head.slice(0, cut).trim();
    if (piece) parts.push(piece);
    rest = rest.slice(cut).trim();
  }
  if (rest) parts.push(rest);
  return parts;
}

// Ирсэн мессежийн төрөл:
//  'ignore'      — устгасан, дэмжигдээгүй, story-д шошгосон (mention): хариулахгүй
//  'story_reply' — story-д хариулсан
//  'share'       — пост / reel хуваалцсан
//  'normal'      — бусад (текст, зураг, quick reply)
export function incomingKind(message) {
  if (!message) return 'ignore';
  if (message.is_deleted || message.is_unsupported) return 'ignore';
  const types = (message.attachments || []).map(a => a?.type);
  if (types.includes('story_mention')) return 'ignore';
  if (message.reply_to?.story) return 'story_reply';
  if (types.some(t => t === 'share' || t === 'ig_reel' || t === 'reel' || t === 'ig_post')) return 'share';
  return 'normal';
}

// Story / хуваалцсан пост-ын холбоос (ажилтанд тэмдэглэл болгон үлдээхэд)
export function sharedUrl(message) {
  if (message?.reply_to?.story?.url) return message.reply_to.story.url;
  const a = (message?.attachments || []).find(x => x?.payload?.url && x.type !== 'image');
  return a?.payload?.url || null;
}
