import { test } from 'node:test';
import assert from 'node:assert/strict';

// Node 24 chạy thẳng file .ts, nhưng tsconfig của app không bật
// `allowImportingTsExtensions` nên import tĩnh kèm đuôi `.ts` sẽ làm `next build` fail.
// Dùng import động với specifier tính tại runtime để giữ test chạy được bằng
// `node --test` mà không cần cài thêm gì và không phá typecheck của app.
type ConstantsModule = typeof import('../src/lib/constants');

const { formatDate, formatDateTime } = (await import(
  new URL('../src/lib/constants.ts', import.meta.url).href
)) as ConstantsModule;

// Bug X3: ngày hiển thị bị đảo ngày/tháng. Việc có hạn 2026-03-05 (05/03/2026)
// từng hiện thành "03/05/2026" nên người dùng đọc nhầm hạn.

test('formatDate hiển thị DD/MM/YYYY cho ngày hạn trong báo lỗi', () => {
  assert.equal(formatDate('2026-03-05'), '05/03/2026');
});

test('formatDate không đảo ngày và tháng với mọi ngày trong năm', () => {
  const cases: Array<[iso: string, expected: string]> = [
    ['2026-01-02', '02/01/2026'],
    ['2026-02-01', '01/02/2026'],
    ['2026-03-05', '05/03/2026'],
    ['2026-05-03', '03/05/2026'],
    ['2026-11-12', '12/11/2026'],
    ['2026-12-11', '11/12/2026'],
    ['2024-02-29', '29/02/2024'],
  ];

  for (const [iso, expected] of cases) {
    assert.equal(formatDate(iso), expected, `formatDate(${iso})`);
  }
});

test('formatDate lấy đúng ngày/tháng từ ISO datetime của API', () => {
  assert.equal(formatDate('2026-03-05T10:20:30.000Z'), '05/03/2026');
  assert.equal(formatDate('2026-12-13 03:14:54'), '13/12/2026');
});

test('formatDate giữ nguyên hợp đồng với giá trị rỗng hoặc không hợp lệ', () => {
  assert.equal(formatDate(null), '—');
  assert.equal(formatDate(''), '—');
  assert.equal(formatDate('không phải ngày'), 'không phải ngày');
});

test('phần ngày của formatDateTime khớp thứ tự ngày/tháng với formatDate', () => {
  const sqliteUtc = '2026-03-05 08:07:00';
  assert.equal(formatDateTime(sqliteUtc), '05/03 08:07');
  assert.equal(
    formatDateTime(sqliteUtc).slice(0, 5),
    formatDate(sqliteUtc).slice(0, 5),
    'hai hàm định dạng ngày trong cùng một UI phải cùng thứ tự DD/MM'
  );
});
