// node tools/lunar.test.cjs: against dates known from printed Vietnamese calendars, then the whole range for order.
const L = require('../web/lunar.js'), assert = require('assert')
const is = (y, m, d, day, month, year, leap = false) => { const r = L.of(y, m, d); assert.deepStrictEqual([r.day, r.month, r.year, r.isLeap], [day, month, year, leap], `${y}-${m}-${d} gave ${JSON.stringify(r)}`) }
// New Year's days, with those that differ from China's (1968, 1985, 2007, 2030).
for (const [y, m, d] of [[1968, 1, 29], [1975, 2, 11], [1985, 1, 21], [2000, 2, 5], [2007, 2, 17], [2020, 1, 25], [2021, 2, 12], [2022, 2, 1], [2023, 1, 22], [2024, 2, 10], [2025, 1, 29], [2026, 2, 17], [2027, 2, 6], [2028, 1, 26], [2030, 2, 2]]) is(y, m, d, 1, 1, y)
is(2023, 3, 22, 1, 2, 2023, true); is(2020, 5, 23, 1, 4, 2020, true); is(2025, 7, 25, 1, 6, 2025, true)
is(2024, 9, 17, 15, 8, 2024); is(2025, 10, 6, 15, 8, 2025); is(2026, 4, 26, 10, 3, 2026)
assert.equal(L.of(2024, 2, 10).yearName, 'Giáp Thìn'); assert.equal(L.of(2024, 2, 10).dayName, 'Giáp Thìn'); assert.equal(L.of(2000, 1, 1).dayName, 'Mậu Ngọ')
assert.equal(L.feast(28, 1, L.of(2025, 1, 28)), 'Giao thừa'); assert.equal(L.feast(16, 2, L.of(2026, 2, 16)), 'Giao thừa')
assert.equal(L.of(2025, 12, 21).term, 'Đông chí'); assert.equal(L.of(2025, 12, 20).term, 'Đại tuyết')
let last = null, leaps = {}, other = 0, days = 0
const cn = new Intl.DateTimeFormat('en-u-ca-chinese', { timeZone: 'UTC', day: 'numeric', month: 'numeric' })
for (let t = Date.UTC(1970, 0, 1); t < Date.UTC(2060, 0, 1); t += 864e5) {
  const x = new Date(t), r = L.of(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate())
  if (last) {
    const same = r.day === last.day + 1 && r.month === last.month && r.year === last.year && r.isLeap === last.isLeap
    const next = r.day === 1 && last.day >= 29 && ((r.month === last.month % 12 + 1 && !r.isLeap && r.year === last.year + (last.month === 12 ? 1 : 0)) || (r.isLeap && r.month === last.month && r.year === last.year))
    assert(same || next, `break at ${x.toISOString()} ${JSON.stringify(last)} ${JSON.stringify(r)}`)
  }
  if (r.isLeap) leaps[r.year] = r.month
  const p = cn.formatToParts(x).filter(q => q.type === 'day' || q.type === 'month').map(q => q.value)
  if (p[1] !== String(r.day) || !p[0].startsWith(String(r.month))) other++
  days++; last = r
}
console.log('ok', days, 'days in order;', (100 * other / days).toFixed(1) + '% differ from the Chinese calendar', JSON.stringify(leaps))
