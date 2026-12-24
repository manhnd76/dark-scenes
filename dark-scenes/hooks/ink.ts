import {
  PI, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, length, max, min, mix,
  picture, pointers, shader, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4,
} from 'claude-code/shader'
import type { Buffer } from 'claude-code/shader'

const v = values({
  hue: [0, 1], sat: [0, 1], light: [0, 1], speed: [0, 1],
  busy: [0, 1], tint: [-1, 1], pulse: [0, 1], error: [0, 1],
})

function hash(p: vec2): number {
  const a = fract(p.x * 0.1031 + p.y * 0.1137)
  const b = fract(p.x * 0.0973 - p.y * 0.0891 + a * 7.31)
  return fract((a + b + 3.7) * (b * 17.3 + a * 5.1 + 1.9))
}

function noise(p: vec2): number {
  const i = vec2(floor(p))
  const f = vec2(fract(p))
  const u = vec2(f * f * (3 - 2 * f))
  const low = mix(hash(i), hash(vec2(i.x + 1, i.y)), u.x)
  const high = mix(hash(vec2(i.x, i.y + 1)), hash(vec2(i.x + 1, i.y + 1)), u.x)
  return mix(low, high, u.y)
}

function tone(shift: number, sat: number): vec3 {
  const h = v.hue + shift + v.tint * 0.12
  const k = vec3(abs(fract(vec3(h, h + 0.6667, h + 0.3333)) * 6 - 3) - 1)
  const pure = vec3(mix(vec3(1), clamp(k, 0, 1), sat * v.sat))
  return vec3(mix(pure, vec3(1, 0.22, 0.16), v.error * 0.75))
}

// Cell 0: drift, spin, seconds at rest. Cell 1: the eased pointer and how present it is.
// Cell 2: how much is painted in, seconds since a press, rounds of the brush.
const clock: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  let since = first ? 99 : min(m.y + dt, 99)
  let rest = a.z + dt
  let seen = 0
  let aim = vec2(b.xy)
  for (const q of pointers) {
    if (q.down > 0.5) {
      rest = 0
      if (q.age <= 0 && q.over < 0.5) {
        since = 0
      }
    } else if (q.gone <= 0) {
      seen = 1
      aim = vec2(q.where.xy)
    }
  }
  if (v.busy > 0.5) {
    rest = 0
  }
  const ease = 1 - exp(-dt * 7)
  const drift = a.x + dt * v.speed * (1 + v.busy)
  const spin = a.y + dt * v.speed * (0.35 + v.busy * 1.5)
  const at = vec2(mix(b.xy, aim, b.z < 0.02 ? 1 : ease))
  const painted = mix(m.x, v.busy, 1 - exp(-dt * mix(0.05, 0.45, v.busy)))
  // The round begun is finished at rest, and only then does the brush lift.
  const round = v.busy > 0.5 ? m.z + dt * v.speed * 0.5 : min(m.z + dt * v.speed, floor(m.z + 0.9995))
  return p.cell.x > 1.5 ? vec4(painted, since, round, 1) : p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
})

// Ink in the paper: drawn along by the pointer, dropped by a press, slow to dry.
const wake: Buffer = buffer({ scale: 0.25, float: 16, filter: 'linear' }, p => {
  const creep = vec2(noise(vec2(p.point * 0.02)) - 0.5, noise(vec2(p.point * 0.02 + 40)) - 0.5)
  let glow = wake.sample(vec2(p.uv + creep * 0.9 / size)).x * exp(-dt * 0.75)
  for (const q of pointers) {
    if (q.down > 0.5) {
      const d = length(p.point - q.at)
      const reach = 16 + 74 * sqrt(min(q.age, 0.9)) * (1 - 0.5 * q.over)
      glow = max(glow, smoothstep(reach, reach * 0.35, d) * step(q.age, 0.9))
    } else if (q.gone <= 0) {
      const way = vec2(q.at - q.was)
      const run = dot(way, way)
      const t = clamp(dot(vec2(p.point - q.was), way) / max(run, 0.01), 0, 1)
      const d = length(p.point - q.was - way * t)
      glow = max(glow, exp(-d * d / 420) * min(1, sqrt(run) * 0.14))
    }
  }
  return vec4(glow, 0, 0, 1)
})

function box(p: vec2, half: vec2, round: number): number {
  const q = vec2(abs(p) - half + round)
  return length(max(q, vec2(0))) + min(max(q.x, q.y), 0) - round
}

function line(p: vec2, from: vec2, to: vec2): number {
  const way = vec2(to - from)
  const t = clamp(dot(vec2(p - from), way) / dot(way, way), 0, 1)
  return length(p - from - way * t)
}

function oval(p: vec2, r: vec2): number {
  return (length(p / r) - 1) * min(r.x, r.y)
}

// Where the free room is: the prompt box's sides, then the outer edges of the gaps
// beside the conversation. The box sits midway between the app's side panels, so an
// open right panel shows as a box that is off centre.
function seat(): vec4 {
  const known = step(0.05, composer.z - composer.x)
  const left = mix(0.28, composer.x, known) * size.x
  const right = mix(0.72, composer.z, known) * size.x
  return vec4(left, right, min(215, left), max(min(size.x, left + right - 215), right))
}

// How far a point is outside the prompt box, in points.
function besideBox(p: vec2): number {
  const middle = vec2((composer.xy + composer.zw) * 0.5 * size)
  const half = vec2((composer.zw - composer.xy) * 0.5 * size)
  const q = vec2(abs(p - middle) - half + 14)
  return length(max(q, vec2(0))) + min(max(q.x, q.y), 0) - 14
}

const scroll = picture(p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  const drift = a.x
  const grow = m.x
  const unit = min(size.x, size.y)
  const at = p.point
  const uv = p.uv
  const white = vec3(tone(0, 0.45))
  const s = seat()
  const gap = s.w - s.y
  const wet = wake.sample(uv).x
  const ledge = max(composer.y * size.y, 26)

  // Black paper with a little fibre in it.
  const fibre = noise(vec2(at.x * 0.45, at.y * 0.05)) * noise(vec2(at.x * 0.04, at.y * 0.5))
  let c = vec3(white * (0.012 + 0.014 * fibre + 0.016 * smoothstep(0.1, 1, uv.y)))

  // The moon is one brush stroke. While Claude works it is drawn again, round and round.
  const big = clamp(gap * 0.31, unit * 0.055, unit * 0.13)
  const moon = vec2(min(s.y + gap * 0.5, size.x - big * 1.3), size.y * 0.7)
  const d = vec2(at - moon)
  const r = length(d) / big
  if (r < 1.7) {
    const lap = fract(0.18 - atan(d.y, d.x) / (2 * PI))
    const part = fract(m.z)
    const done = part < 0.001 ? 1 : part
    const wide = mix(0.13, 0.05, lap)
    const off = (r - 1 - 0.07 * lap + 0.02 * sin(lap * 17)) / wide
    const hair = noise(vec2(r * 46, lap * 7)) * 0.7 + noise(vec2(r * 90, lap * 13)) * 0.3
    const dry = smoothstep(lap * 0.62 - 0.12, lap * 0.62 + 0.2, hair + 0.1)
    const stroke = smoothstep(1.05, 0.7, abs(off)) * dry * smoothstep(0.965, 0.93, lap) * smoothstep(0, 0.012, lap)
    const fresh = smoothstep(done + 0.004, done - 0.004, lap)
    c = vec3(c + white * stroke * mix(0.2, 0.92, fresh))
    c = vec3(c + white * exp(-abs(off) * 0.9) * exp(-abs(lap - done) * 26) * 0.5 * step(part, 0.999) * step(0.001, part))
    c = vec3(c + white * smoothstep(1, 0.2, r) * (0.035 + 0.05 * noise(vec2(d / big * 2.3 + 5))))
  }

  // Hills, far to near. The two nearest are painted in as the work goes on.
  for (let i = 0; i < 4; i++) {
    const x = at.x / unit * (1.25 + i * 0.4) + i * 17.3 + (b.x - 0.5) * b.z * 0.05 * (i + 1)
    const lift = noise(vec2(x, i * 5 + 0.5))
    const peak = lift * lift * (3 - 2 * lift)
    const rough = noise(vec2(x * 4.5, i * 3 + 1.5)) * 0.1 + noise(vec2(x * 15, i * 7 + 2.5)) * 0.028
    const ridge = size.y * (0.27 - i * 0.055 + peak * (0.36 - i * 0.075) + rough * (1 - i * 0.12))
    const down = (ridge - at.y) / unit
    const patch1 = 0.5 + 0.3 * sin(x * 5.3 + i * 4) + 0.2 * sin(x * 13.7)
    const shown = i < 1.5 ? 1 : 0.22 + 0.78 * smoothstep(patch1 * 0.7, patch1 * 0.7 + 0.3, grow)
    const inside = smoothstep(-0.001, 0.002, down)
    const cuts = noise(vec2(x * 26 + down * 22, down * 9 + i * 4))
    const wash = exp(-max(down, 0) * (6.5 + i * 1.5)) * (0.18 + 1.05 * cuts * cuts)
    const edge = exp(-abs(down) * unit * 0.5) * (0.55 + 0.45 * sin(x * 21 + sin(x * 8.3) * 2))
    c = vec3(c * (1 - inside * shown * 0.86 * smoothstep(0.55, 0.1, down)))
    c = vec3(c + white * (wash * inside * (0.27 + i * 0.07) + edge * (0.24 + i * 0.09)) * shown)
  }
  const mist = noise(vec2(at.x / unit * 1.6 - drift * 0.03, at.y / unit * 5))
  c = vec3(c + white * mist * mist * 0.13 * exp(-(uv.y - 0.27) * (uv.y - 0.27) * 90))

  // Still water, laid down in flat strokes.
  const shore = max(composer.w * size.y, 60) + 62
  const sea = smoothstep(shore + 10, shore - 14, at.y + (mist - 0.5) * 16)
  const lines = noise(vec2(at.x * 0.007 + drift * 0.05, at.y * 0.21)) * noise(vec2(at.x * 0.05, at.y * 0.4 + 9))
  c = vec3(mix(c, vec3(white * (0.01 + smoothstep(0.36, 0.62, lines) * 0.2)), sea))

  // Geese.
  for (let i = 0; i < 5; i++) {
    const flock = fract(drift * 0.006 + 0.62) * (size.x + 300) - 150
    const g = vec2((at - vec2(flock - abs(i - 2) * 24, size.y * 0.87 + (i - 2) * 13)) / 9)
    const beat = 0.35 + 0.3 * sin(drift * 3 + i)
    const wing = abs(g.y - abs(g.x) * beat + g.x * g.x * 0.22)
    c = vec3(c + white * smoothstep(0.24, 0.06, wing) * smoothstep(1.25, 0.9, abs(g.x)) * 0.6)
  }

  // Bamboo on the left, bent by the wind and pushed by the pointer.
  const lgap = max(s.x - s.z, 40)
  const grove = s.z + lgap * 0.42
  if (abs(at.x - grove) < 190) {
    const push = b.z * clamp((grove - b.x * size.x) / 200, -1, 1) * exp(-abs(grove - b.x * size.x) / 260)
    const sway = (sin(drift * 0.8) + 0.5 * sin(drift * 1.9)) * 7 + push * 30
    for (let i = 0; i < 2; i++) {
      const y = uv.y
      const mid = grove + (i - 0.4) * min(lgap * 0.28, 62) + (i * 26 - 10) * y + sway * y * y * (1 + i * 0.3)
      const w = 5.4 - i * 1.6 - y * 1.6
      const joint = abs(fract(at.y / (98 - i * 14) + i * 0.37) - 0.5) * (98 - i * 14)
      const cane = smoothstep(w + 0.8, w - 0.8, abs(at.x - mid) - smoothstep(4, 0, joint) * 1.5)
      const side = 0.45 + 0.55 * clamp((mid - at.x) / w, -1, 1) * 0.6 + 0.3 * noise(vec2(at.x * 0.9, at.y * 0.03))
      const top = smoothstep(0.93 - i * 0.12, 0.8 - i * 0.12, y)
      c = vec3(mix(c, vec3(white * (0.14 + 0.42 * side) * step(1.3, joint)), cane * top * (0.8 - i * 0.25)))
    }
    for (let i = 0; i < 10; i++) {
      const which = i % 2
      const y = 0.4 + i * 0.052
      const root = vec2(grove + (which - 0.4) * min(lgap * 0.28, 62) + (which * 26 - 10) * y + sway * y * y * (1 + which * 0.3), y * size.y)
      const h = hash(vec2(i * 3.1, 7.7))
      const way = (i % 4 < 1.5 ? -1 : 1)
      const turn = -0.45 - h * 0.75 + 0.09 * sin(drift * 1.3 + i * 2) - push * way * 0.3
      const q = vec2((at.x - root.x) * way, at.y - root.y)
      for (let k = 0; k < 2; k++) {
        const th = turn - k * 0.55 + 0.1
        const run = (q.x * cos(th) + q.y * sin(th)) / (58 + h * 26 - k * 14)
        const out1 = q.y * cos(th) - q.x * sin(th)
        const blade = 5.2 * sin(clamp(run, 0, 1) * PI) * (1.25 - run)
        const leaf = smoothstep(0.7, -0.7, abs(out1) - blade) * step(0, run) * step(run, 1)
        c = vec3(mix(c, vec3(white * (0.72 - 0.4 * h) * (0.85 + 0.2 * sin(out1 * 2.3 + i))), leaf * 0.85))
      }
    }
  }

  // A boat beside the prompt box, a lamp under its cover while there is work.
  const room = clamp(gap * 0.31, 46, 92)
  const home = vec2(s.y + gap * 0.42 + sin(drift * 0.13) * gap * 0.06, ledge + 34 + sin(drift * 0.8) * 2)
  const raw = vec2((at - home) / room)
  const rock = 0.035 * sin(drift * 0.7) + 0.05 * sin(m.y * 7) * exp(-m.y * 1.6)
  const l = vec2(raw.x + raw.y * rock, raw.y - raw.x * rock)
  if (abs(l.x) < 1.75 && l.y > -0.7 && l.y < 1.4) {
    const soft = 1 / room
    const cover = max(oval(vec2(l - vec2(-0.2, 0.1)), vec2(0.46, 0.38)), 0.08 - l.y)
    const weave = 0.5 + 0.5 * smoothstep(0.2, 0.5, abs(fract((l.x + 0.2) * (4.4 + l.y * 3)) - 0.5) * 2)
    c = vec3(mix(c, vec3(white * (0.1 + 0.22 * weave * smoothstep(-0.1, 0.45, l.y))), smoothstep(soft, -soft, cover)))
    c = vec3(c + white * smoothstep(soft * 1.6, 0, abs(cover)) * 0.6)
    const hull = max(max(l.y - 0.22 * l.x * l.x - 0.1, 0.34 * l.x * l.x - 0.07 - l.y), abs(l.x) - 1)
    c = vec3(mix(c, vec3(white * (0.5 + 0.4 * noise(vec2(l.x * 5, l.y * 50)))), smoothstep(soft, -soft, hull)))
    // The fisher: a cloak, a wide straw hat, a rod and its line.
    const cloak = line(l, vec2(0.6, 0.2), vec2(0.56, 0.44)) - 0.13 + (l.y - 0.2) * 0.24
    c = vec3(mix(c, vec3(white * (0.2 + 0.35 * noise(vec2(l.x * 30, l.y * 6)))), smoothstep(soft, -soft, cloak)))
    const hat = max(abs(l.x - 0.55) * 0.55 + l.y - 0.72, 0.56 - l.y - abs(l.x - 0.55) * 0.08)
    c = vec3(mix(c, vec3(white * 0.88), smoothstep(soft, -soft, hat)))
    const tip = vec2(1.34, 0.86 + 0.02 * sin(drift * 1.4))
    c = vec3(c + white * (smoothstep(soft * 1.5, 0, line(l, vec2(0.62, 0.36), tip)) * 0.75 + smoothstep(soft, 0, line(l, tip, vec2(1.34, -0.12))) * 0.3))
    const glint = length(vec2((l.x - 1.34) * 0.5, (l.y + 0.12) * 1.8))
    c = vec3(c + white * smoothstep(0.03, 0, abs(glint - fract(drift * 0.4) * 0.16)) * (1 - fract(drift * 0.4)) * 0.4)
    c = vec3(c + white * smoothstep(0.42, 0.62, noise(vec2(l.x * 3, l.y * 24 + drift * 0.3))) * exp(-l.x * l.x * 1.6) * exp(-abs(l.y + 0.2) * 7) * 0.3)
    const lamp = length(l - vec2(0.2, 0.2))
    c = vec3(c + vec3(1, 0.55, 0.2) * (smoothstep(0.05, 0.02, lamp) + exp(-lamp * 6) * 0.45) * (0.12 + 0.88 * smoothstep(0, 0.3, grow)))
  }

  // Ink let into the paper: the pointer drags it, a press drops it.
  const bleed = noise(vec2(at * 0.035)) * 0.6 + noise(vec2(at * 0.11)) * 0.4
  const blot = smoothstep(bleed * 0.55, bleed * 0.55 + 0.3, wet)
  const rim = blot * (1 - blot) * 4
  c = vec3(c + white * (blot * (0.07 + 0.12 * bleed) + rim * 0.13))

  // The red seal, pressed again when an answer is done.
  const z = max(big * 0.17, 10)
  const q = vec2((at - moon - vec2(big * 1.02, -big * 1.02)) / z)
  const stamp = box(q, vec2(1, 1), 0.2) + (noise(vec2(at * 0.35)) - 0.5) * 0.22
  const hill = min(min(line(q, vec2(-0.55, 0.15), vec2(-0.55, -0.5)), line(q, vec2(0.55, 0.15), vec2(0.55, -0.5))), min(line(q, vec2(0, 0.6), vec2(0, -0.5)), line(q, vec2(-0.55, -0.5), vec2(0.55, -0.5))))
  const red = vec3(vec3(0.78, 0.085, 0.045) * (0.85 + 0.9 * v.pulse))
  c = vec3(mix(c, red, smoothstep(0.08, -0.08, stamp) * smoothstep(0.08, 0.17, hill)))
  c = vec3(c + red * exp(-max(stamp, 0) * 1.1) * 0.5 * v.pulse)

  // The prompt box, framed in one dry stroke.
  const edge = besideBox(at) + (noise(vec2(at * 0.045)) - 0.5) * 3.4
  const around = step(0.05, composer.z - composer.x) * step(0, besideBox(at))
  const hairs = noise(vec2(at.x * 0.014 + 3, at.y * 0.5)) * 0.6 + noise(vec2(at.x * 0.1, edge * 0.9)) * 0.4
  const flow = 0.5 + 0.5 * sin(at.x / size.x * 14 - a.y * 5)
  c = vec3(c + white * around * (smoothstep(4.2, 1.6, abs(edge - 5)) * smoothstep(0.24, 0.56, hairs) * (0.6 + 0.4 * v.busy * flow) + exp(-max(edge, 0) / 17) * (0.07 + 0.09 * v.busy * flow)))

  const doze = 1 - 0.3 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.45, 1.7, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, scroll] })
