// The Vietnamese lunar calendar: months from new moon to new moon at 7 hours east, the eleventh holding the
// winter solstice, and a month with no major solar term repeated. Series after Meeus, Astronomical Algorithms.
const Lunar = (() => {
  const ZONE = 7 / 24, RAD = Math.PI / 180
  const CAN = ['Giáp', 'Ất', 'Bính', 'Đinh', 'Mậu', 'Kỷ', 'Canh', 'Tân', 'Nhâm', 'Quý']
  const CHI = ['Tý', 'Sửu', 'Dần', 'Mão', 'Thìn', 'Tỵ', 'Ngọ', 'Mùi', 'Thân', 'Dậu', 'Tuất', 'Hợi']
  const MONTHS = ['Giêng', 'Hai', 'Ba', 'Tư', 'Năm', 'Sáu', 'Bảy', 'Tám', 'Chín', 'Mười', 'Mười Một', 'Chạp']
  const TERMS = ['Xuân phân', 'Thanh minh', 'Cốc vũ', 'Lập hạ', 'Tiểu mãn', 'Mang chủng', 'Hạ chí', 'Tiểu thử', 'Đại thử', 'Lập thu', 'Xử thử', 'Bạch lộ', 'Thu phân', 'Hàn lộ', 'Sương giáng', 'Lập đông', 'Tiểu tuyết', 'Đại tuyết', 'Đông chí', 'Tiểu hàn', 'Đại hàn', 'Lập xuân', 'Vũ thủy', 'Kinh trập']
  const mod = (a, n) => ((a % n) + n) % n
  // Whole day number of a Gregorian date (the day that holds noon of that date).
  const dayOf = (y, m, d) => Math.round(Date.UTC(y, m - 1, d) / 864e5) + 2440588

  // Seconds between dynamical and civil time, near enough for these years.
  const lag = year => { const t = (year - 2000) / 100; return (year < 2005 ? 63.86 + 33.45 * t : 62.92 + 32.217 * t + 55.89 * t * t) / 86400 }

  // Day, at 7 hours east, of the k-th new moon since January 2000.
  function newMoon(k) {
    const T = k / 1236.85, T2 = T * T, T3 = T2 * T
    const E = 1 - 0.002516 * T - 0.0000074 * T2
    const M = (2.5534 + 29.1053567 * k - 0.0000014 * T2) * RAD
    const N = (201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3) * RAD
    const F = (160.7108 + 390.67050284 * k - 0.0016118 * T2) * RAD
    const O = (124.7746 - 1.56375588 * k + 0.0020672 * T2) * RAD
    const s = Math.sin
    const at = 2451550.09766 + 29.530588861 * k + 0.00015437 * T2
      - 0.4072 * s(N) + 0.17241 * E * s(M) + 0.01608 * s(2 * N) + 0.01039 * s(2 * F) + 0.00739 * E * s(N - M)
      - 0.00514 * E * s(N + M) + 0.00208 * E * E * s(2 * M) - 0.00111 * s(N - 2 * F) - 0.00057 * s(N + 2 * F)
      + 0.00056 * E * s(2 * N + M) - 0.00042 * s(3 * N) + 0.00042 * E * s(M + 2 * F) + 0.00038 * E * s(M - 2 * F)
      - 0.00024 * E * s(2 * N - M) - 0.00017 * s(O) - 0.00007 * s(N + 2 * M) + 0.00004 * s(2 * N - 2 * F)
      + 0.00004 * s(3 * M) + 0.00003 * s(N + M - 2 * F) + 0.00003 * s(2 * N + 2 * F) - 0.00003 * s(N + M + 2 * F)
      + 0.00003 * s(N - M + 2 * F) - 0.00002 * s(N - M - 2 * F) - 0.00002 * s(3 * N + M) + 0.00002 * s(4 * N)
      + 0.000325 * s((299.77 + 0.107408 * k - 0.009173 * T2) * RAD) + 0.000165 * s((251.88 + 0.016321 * k) * RAD)
    return Math.floor(at - lag(2000 + k / 12.3685) + ZONE + 0.5)
  }

  // Apparent longitude of the sun, in degrees, at an instant given as a Julian date.
  function sun(jd) {
    const T = (jd + lag(2000 + (jd - 2451545) / 365.25) - 2451545) / 36525
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD
    const centre = (1.914602 - 0.004817 * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M)
    const O = (125.04 - 1934.136 * T) * RAD
    return mod(280.46646 + 36000.76983 * T + 0.0003032 * T * T + centre - 0.00569 - 0.00478 * Math.sin(O), 360)
  }
  // Longitude at the midnight a day begins with, in steps of 30 degrees or of 15.
  const sector = (day, step) => Math.floor(sun(day - 0.5 - ZONE) / step)
  const moonBefore = day => { let k = Math.floor((day - 2451550) / 29.530588861) + 1; while (newMoon(k) > day) k--; return k }

  // The new moon that opens the eleventh month of a year: the last on or before the winter solstice's day.
  function eleventh(year) {
    let day = dayOf(year, 12, 18)
    while (sector(day + 1, 30) < 9) day++
    return moonBefore(day)
  }

  function of(y, m, d) {
    const day = dayOf(y, m, d), k = moonBefore(day)
    let year = y, from = eleventh(y)
    if (k < from) { from = eleventh(y - 1); year = y - 1 }
    const to = eleventh(year + 1)
    let leap = -1
    if (to - from === 13) {
      for (let i = 1; i < 13 && leap < 0; i++) if (sector(newMoon(from + i), 30) === sector(newMoon(from + i + 1), 30)) leap = i
    }
    const step = k - from
    const isLeap = step === leap
    const month = mod(10 + step - (leap >= 0 && step >= leap ? 1 : 0), 12) + 1
    const lunarYear = step < 2 || month >= 11 && step < 3 ? year : year + 1
    return {
      day: day - newMoon(k) + 1, month, year: lunarYear, isLeap,
      monthName: MONTHS[month - 1] + (isLeap ? ' nhuận' : ''),
      yearName: `${CAN[mod(lunarYear + 6, 10)]} ${CHI[mod(lunarYear + 8, 12)]}`,
      dayName: `${CAN[mod(day + 9, 10)]} ${CHI[mod(day + 1, 12)]}`,
      // The term a day belongs to is the one reached by its end.
      term: TERMS[sector(day + 1, 15)],
      isLastOfYear: month === 12 && lunarYear < of1(day + 1),
    }
  }
  // Lunar year of a day, only for telling New Year's Eve.
  function of1(day) {
    const t = new Date((day - 2440588) * 864e5), y = t.getUTCFullYear(), k = moonBefore(day)
    const from = eleventh(y - 1), to = eleventh(y)
    if (k >= to) return y
    let leap = -1
    if (to - from === 13) for (let i = 1; i < 13 && leap < 0; i++) if (sector(newMoon(from + i), 30) === sector(newMoon(from + i + 1), 30)) leap = i
    return k - from - (leap >= 0 && k - from >= leap ? 1 : 0) >= 2 ? y : y - 1
  }

  const SOLAR = { '1-1': 'Tết Dương lịch', '14-2': 'Lễ Tình nhân', '8-3': 'Quốc tế Phụ nữ', '30-4': 'Ngày Giải phóng miền Nam', '1-5': 'Quốc tế Lao động', '1-6': 'Quốc tế Thiếu nhi', '2-9': 'Quốc khánh', '20-10': 'Phụ nữ Việt Nam', '20-11': 'Nhà giáo Việt Nam', '24-12': 'Đêm Giáng sinh', '25-12': 'Giáng sinh' }
  const MOON = { '1-1': 'Mùng một Tết', '2-1': 'Mùng hai Tết', '3-1': 'Mùng ba Tết', '15-1': 'Rằm tháng Giêng', '10-3': 'Giỗ Tổ Hùng Vương', '15-4': 'Lễ Phật Đản', '5-5': 'Tết Đoan Ngọ', '15-7': 'Lễ Vu Lan', '15-8': 'Tết Trung thu', '23-12': 'Ông Công Ông Táo' }
  function feast(d, m, lunar) {
    if (lunar.isLastOfYear) return 'Giao thừa'
    return (!lunar.isLeap && MOON[`${lunar.day}-${lunar.month}`]) || SOLAR[`${d}-${m}`] || (lunar.day === 15 ? 'Ngày rằm' : lunar.day === 1 ? 'Mùng một' : '')
  }
  return { of, feast }
})()
if (typeof module !== 'undefined') module.exports = Lunar
