// The time, the date and the lunar date, dressed by clock.css to suit the scene.
const Clock = (() => {
  const box = document.getElementById('clock'), $ = q => box.querySelector(q)
  const DAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy']
  const two = n => String(n).padStart(2, '0')
  let shown = '', day = ''
  function tick() {
    const t = new Date(), minute = `${two(t.getHours())}:${two(t.getMinutes())}`
    if (minute !== shown) $('.time').innerHTML = `<b>${two(t.getHours())}</b><i>:</i><b>${two(t.getMinutes())}</b>`
    shown = minute
    const d = t.getDate(), m = t.getMonth() + 1, y = t.getFullYear(), date = `${d}-${m}-${y}`
    if (date === day) return
    day = date
    const moon = Lunar.of(y, m, d)
    $('.solar b').textContent = DAYS[t.getDay()]
    $('.solar span').textContent = `${d} tháng ${m}, ${y}`
    $('.lunar i').textContent = moon.day
    $('.lunar b').textContent = `Tháng ${moon.monthName}, năm ${moon.yearName}`
    $('.lunar span').textContent = `Ngày ${moon.dayName} · ${moon.term}`
    const feast = Lunar.feast(d, m, moon)
    $('.feast').textContent = feast
    $('.feast').hidden = !feast
  }
  function look(m) {
    box.hidden = !m.clock
    box.className = m.scene + (m.lunar ? '' : ' no-lunar')
    box.style.setProperty('--h', m.hue)
    box.style.setProperty('--s', m.sat + '%')
    box.style.setProperty('--dim', 0.62 + 0.38 * Math.min(1, m.light / 50))
    tick()
  }
  setInterval(tick, 1000)
  return { look }
})()
