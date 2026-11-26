import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeAttendance } from '../src/utils/attendance.js';

const att = (date, name, inM, outM) => ({ date, name, in: inM, out: outM });

test('ирцгүй ч хаалт хийсэн өдрийг цалинд нэмнэ', () => {
  const r = mergeAttendance({
    attendance: [
      att('2026-11-12', 'Туяа', 600, 1200),
      att('2026-11-12', 'туяа', 590, null),          // давхар, том жижиг үсэг
      att('2026-11-13', 'Амина', 600, 1200),
      att('2026-10-01', 'Номин', 600, 1200),         // хугацаанаас гадуур ч нэр нь танигдана
    ],
    closings: [
      { date: '2026-11-12', name: 'Туяа' },
      { date: '2026-11-14', name: 'ТУЯА' },          // ирц бүртгээгүй өдөр
      { date: '2026-11-15', name: 'Номин' },
      { date: '2026-11-16', name: 'Саруул' },        // захирал — тоолохгүй
      { date: '2026-11-17', name: 'Tuyaa' },         // Ирц-д байхгүй нэр
      { date: '2026-11-30', name: 'Туяа' },          // хугацаанаас гадуур
    ],
    from: '2026-11-11', to: '2026-11-25', exclude: ['Саруул'],
  });

  assert.deepEqual(r.people.get('Туяа'), [
    { date: '2026-11-12', in: 590, out: 1200, rows: 2, closed: true, fromClosing: false },
    { date: '2026-11-14', in: null, out: null, rows: 0, closed: true, fromClosing: true },
  ]);
  assert.deepEqual(r.people.get('Амина'), [
    { date: '2026-11-13', in: 600, out: 1200, rows: 1, closed: false, fromClosing: false },
  ]);
  assert.deepEqual(r.people.get('Номин'), [
    { date: '2026-11-15', in: null, out: null, rows: 0, closed: true, fromClosing: true },
  ]);
  assert.ok(!r.people.has('Саруул'));
  assert.deepEqual(r.unknownClosers, [{ name: 'Tuyaa', dates: ['2026-11-17'] }]);
  assert.deepEqual(r.noClosing, ['2026-11-13']);
});

test('хаалтгүй бол ирц өмнөх шигээ', () => {
  const r = mergeAttendance({
    attendance: [att('2026-11-11', 'Амина', 600, null), att('2026-11-11', 'Амина', null, null)],
    closings: [],
    from: '2026-11-11', to: '2026-11-25',
  });
  assert.deepEqual(r.people.get('Амина'), [
    { date: '2026-11-11', in: 600, out: null, rows: 1, closed: false, fromClosing: false },
  ]);
  assert.deepEqual(r.unknownClosers, []);
  assert.deepEqual(r.noClosing, ['2026-11-11']);
});
