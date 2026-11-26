// Ирцийг өдрийн хаалттай тулгах цэвэр логик (Sheets/Discord дуудлагагүй).
//
// attendance: [{ date, name, in, out }] — Ирц tab-ын мөрүүд, цаг нь минутаар (эсвэл null)
// closings:   [{ date, name }]          — Өдрийн хаалт tab-ын мөрүүд
// from, to:   хугацаа ("YYYY-MM-DD")
// exclude:    тоолохгүй нэрс (захирлууд)
//
// Буцаах: { people: Map(нэр → [{ date, in, out, rows, closed, fromClosing }]), unknownClosers, noClosing }
//  - Ажилтан тухайн өдөр хаалт хийсэн ч ирц бүртгээгүй бол тэр өдрийг fromClosing=true-тэйгээр нэмнэ
//    (хаалт хийсэн хүн тэр өдөр ажилласан нь тодорхой).
//  - Хаалт хийсэн нэр Ирц tab-д огт байхгүй бол (өөр нэрээр бичсэн гэх мэт) цалинд нэмэхгүй,
//    unknownClosers-д жагсаана.
//  - Ирцтэй боловч тэр өдөр хэн ч хаалт хийгээгүй огноог noClosing-д жагсаана.
export function mergeAttendance({ attendance, closings, from, to, exclude = [] }) {
  const key = s => String(s || '').trim().toLowerCase();
  const excluded = new Set(exclude.map(key));
  const inRange = date => date && date >= from && date <= to;

  // Ирц tab-д нэг удаа ч бүртгэгдсэн нэрс (хугацаанаас үл хамааран) — жинхэнэ бичлэгээр нь
  const knownNames = new Map();
  for (const a of attendance) {
    const name = String(a.name || '').trim();
    if (name && !knownNames.has(key(name))) knownNames.set(key(name), name);
  }

  const people = new Map();   // нэр → Map(огноо → өдөр)
  const dayOf = (name, date) => {
    if (!people.has(name)) people.set(name, new Map());
    const days = people.get(name);
    if (!days.has(date)) days.set(date, { date, in: null, out: null, rows: 0, closed: false, fromClosing: false });
    return days.get(date);
  };

  // 1) Ирц — нэг хүний нэг өдрийг нэг л удаа, хамгийн эрт ирсэн / орой гарсан цагаар
  for (const a of attendance) {
    const date = String(a.date || '').trim();
    const name = knownNames.get(key(a.name));
    if (!name || !inRange(date) || excluded.has(key(name))) continue;
    if (a.in == null && a.out == null) continue;   // хоосон мөр
    const day = dayOf(name, date);
    day.rows++;
    if (a.in != null && (day.in == null || a.in < day.in)) day.in = a.in;
    if (a.out != null && (day.out == null || a.out > day.out)) day.out = a.out;
  }

  // 2) Хаалт — хаалт хийсэн өдрийг тэмдэглэж, ирцгүй бол нэмнэ
  const closedDates = new Set();
  const unknownClosers = new Map();   // нэр → [огноо]
  for (const c of closings) {
    const date = String(c.date || '').trim();
    const raw = String(c.name || '').trim();
    if (!raw || !inRange(date)) continue;
    closedDates.add(date);
    if (excluded.has(key(raw))) continue;
    const name = knownNames.get(key(raw));
    if (!name) {
      const list = unknownClosers.get(raw) || [];
      if (!list.includes(date)) list.push(date);
      unknownClosers.set(raw, list);
      continue;
    }
    const existed = people.get(name)?.has(date);
    const day = dayOf(name, date);
    day.closed = true;
    if (!existed) day.fromClosing = true;
  }

  const out = new Map();
  const noClosing = new Set();
  for (const [name, days] of people) {
    const list = [...days.values()].sort((a, b) => a.date.localeCompare(b.date));
    for (const d of list) if (!closedDates.has(d.date)) noClosing.add(d.date);
    out.set(name, list);
  }
  return {
    people: out,
    unknownClosers: [...unknownClosers].map(([name, dates]) => ({ name, dates: dates.sort() })),
    noClosing: [...noClosing].sort(),
  };
}
