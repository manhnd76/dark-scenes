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
// Cell 2: how asleep the cat is, and seconds since it was startled.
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
  const asleep = mix(m.x, step(25, rest), 1 - exp(-dt * 1.6))
  return p.cell.x > 1.5 ? vec4(asleep, since, 0, 1) : p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
})

// The wake of the pointer, and one ring for each press.
const wake: Buffer = buffer({ scale: 0.25, float: 16, filter: 'linear' }, p => {
  let glow = wake.sample(p.uv).x * exp(-dt * 3.2)
  for (const q of pointers) {
    if (q.down < 0.5 && q.gone <= 0) {
      const way = vec2(q.at - q.was)
      const run = dot(way, way)
      const t = clamp(dot(vec2(p.point - q.was), way) / max(run, 0.01), 0, 1)
      const d = length(p.point - q.was - way * t)
      glow = max(glow, exp(-d * d / 1400) * min(1, sqrt(run) * 0.16))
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

function join(a: number, b: number, k: number): number {
  const t = clamp(0.5 + (b - a) / k * 0.5, 0, 1)
  return mix(b, a, t) - k * t * (1 - t)
}

// One row of towers: rgb is its light, a is where it stands.
function towers(p: vec2, wide: number, base: number, tall: number, seed: number, far: number): vec4 {
  const col = floor(p.x / wide)
  const h = hash(vec2(col + seed, seed * 3.1))
  const top = base + tall * (0.35 + 0.65 * h)
  const lx = fract(p.x / wide)
  const solid = step(p.y, top) * step(0.03, lx) * step(lx, 0.97)
  const pane = vec2(p.x / 9, p.y / 13)
  const id = vec2(floor(pane))
  const f = vec2(fract(pane))
  const on = step(0.74, hash(vec2(id.x + seed * 7, id.y + col)))
  const window = on * step(0.25, f.x) * step(f.x, 0.75) * step(0.3, f.y) * step(f.y, 0.75) * step(p.y, top - 10)
  const warm = hash(vec2(id.y, id.x + 3))
  const edge = exp(-abs(p.y - top) * 0.5) * 0.12
  const light = vec3(mix(tone(0, 0.8), tone(0.42, 0.7), step(0.6, warm)) * window * (0.1 + 0.25 * warm) * far + tone(0, 0.9) * edge * far)
  return vec4(vec3(tone(0.02, 0.8) * 0.022 * far + light), solid)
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

const city = picture(p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  const drift = a.x
  const type = a.y
  const unit = min(size.x, size.y)
  const at = p.point
  const uv = p.uv
  const lit = wake.sample(uv).x
  const buzz = 0.55 + 0.45 * v.busy + 0.25 * v.pulse

  const s = seat()
  const gap = s.w - s.y
  const signs = vec2((s.z + s.x) * 0.5, min(s.y + gap * 0.55, size.x - unit * 0.07))

  // Sky and smog.
  const smog = noise(vec2(at / unit * 2.4 + vec2(drift * 0.02, 0)))
  let c = vec3(mix(vec3(tone(0.45, 0.8) * 0.24), vec3(tone(0.06, 0.9) * 0.045), smoothstep(0, 0.85, uv.y)) * (0.6 + 0.6 * smog))

  // Two rows of towers.
  const back = towers(vec2(at.x + b.x * 8, at.y), 74, size.y * 0.2, size.y * 0.55, 3, 0.5)
  c = vec3(mix(c, back.rgb, back.a * 0.92))
  c = vec3(c + tone(0.45, 0.8) * smoothstep(0.55, 0.05, uv.y) * 0.05 * smog)
  const near = towers(vec2(at.x + b.x * 20, at.y), 128, size.y * 0.05, size.y * 0.42, 11, 1)
  c = vec3(mix(c, near.rgb, near.a))

  // Neon signs, one each side.
  const s1 = vec2(at - vec2(signs.y, size.y * 0.7))
  const ring = abs(length(s1) - unit * 0.055)
  const bar = max(abs(abs(s1.y) - unit * 0.016), abs(s1.x) - unit * 0.03)
  const sign = min(ring, max(bar, 0))
  c = vec3(c + tone(0.45, 1) * (exp(-sign * 0.75) * 0.95 + exp(-sign * 0.05) * 0.16) * buzz)
  const s2 = vec2(at - vec2(signs.x, size.y * 0.6))
  const tube = abs(box(s2, vec2(unit * 0.022, unit * 0.11), 6))
  const steps = max(abs(fract(s2.y / unit * 22) - 0.5) * unit / 22 - 1, abs(s2.x) - unit * 0.01)
  const tall = min(tube, abs(s2.y) < unit * 0.09 ? max(steps, 0) : 99)
  c = vec3(c + tone(0, 1) * (exp(-tall * 0.75) * 0.8 + exp(-tall * 0.05) * 0.14) * buzz)

  // Rain, thin and faint, brighter in the pointer's wake.
  for (let i = 0; i < 2; i++) {
    const w = 15 + i * 12
    const rx = (at.x + at.y * 0.12) / w
    const lane = hash(vec2(floor(rx), i * 17 + 2))
    const fall = fract((at.y / size.y + drift * (0.5 + lane * 0.35)) * 1.6 + lane * 9)
    const drop = exp(-abs(fract(rx) - 0.5) * w * 1.5) * smoothstep(0.22, 0, fall) * step(0.3, lane)
    c = vec3(c + tone(0.03, 0.4) * drop * (0.13 + lit * 1.1))
  }
  c = vec3(c + tone(0.45, 0.9) * lit * 0.15)

  // The wet ledge and its reflections.
  const room = clamp(gap / 1.45, 115, 215)
  const ledge = max(composer.y * size.y, 26)
  const wet = smoothstep(ledge + 1, ledge - 1, at.y)
  const ripple = noise(vec2(at.x * 0.02, at.y * 0.2 - drift * 0.6))
  const pool = exp(-abs(at.x - signs.y + ripple * 30) / (unit * 0.1)) + 0.12
  const shine = vec3(tone(0.45, 1) * pool * ripple * 0.3 * buzz + tone(0, 1) * exp(-abs(at.x - signs.x) / (unit * 0.09)) * ripple * 0.28 * buzz)
  c = vec3(mix(c, vec3(vec3(0.007, 0.007, 0.012) + shine), wet))
  c = vec3(c + tone(0, 0.8) * exp(-abs(at.y - ledge) * 0.9) * 0.22)

  // The prompt box in a neon tube, one colour running into the other.
  const tubeAt = besideBox(at)
  const across = smoothstep(s.x, s.y, at.x)
  const lamps = vec3(mix(tone(0, 1), tone(0.45, 1), across))
  c = vec3(c + lamps * step(0.05, composer.z - composer.x) * step(0, tubeAt) * (exp(-abs(tubeAt - 4) * 0.7) * 0.85 + exp(-tubeAt / 26) * 0.2) * buzz)

  // The cat, in units of its own height, sitting right beside the prompt box.
  const sleep = smoothstep(0.1, 0.9, m.x)
  const jump = m.y < 0.6 ? sin(m.y / 0.6 * PI) : 0
  const home = vec2(min(s.y + room * 0.47, size.x - room * 0.55), ledge + 1)
  const l = vec2((at - home) / room)
  if (l.x > -0.8 && l.x < 1.3 && l.y > -0.05 && l.y < 1.65) {
    const g = vec2(l.x, l.y - jump * 0.16)
    const breath = sin(drift * 1.7) * 0.008
    const work = v.busy * (1 - sleep)
    const soft = 1.4 / room

    // A hologram beside it while it types.
    const h = vec2(l - vec2(0.62, 1 + 0.015 * sin(drift)))
    const screen = box(h, vec2(0.34, 0.25), 0.02)
    const row = floor((h.y + 0.25) / 0.055 - type * 0.7)
    const rowAt = fract((h.y + 0.25) / 0.055 - type * 0.7)
    const long = 0.12 + 0.44 * hash(vec2(row, 5))
    const indent = 0.05 * floor(hash(vec2(row, 9)) * 3)
    const code = step(0.35, rowAt) * step(rowAt, 0.7) * step(-0.3 + indent, h.x) * step(h.x, min(-0.3 + indent + long, 0.3)) * step(screen, -0.03)
    const hue = tone(hash(vec2(row, 2)) > 0.55 ? 0.42 : 0, 0.9)
    c = vec3(c + (hue * code * 0.5 + tone(0, 0.9) * (smoothstep(soft, 0, screen) * 0.07 + exp(-abs(screen) * room * 0.6) * 0.6)) * work)

    // Tail, body, head and ears share one outline.
    const wag = sin(drift * (1.1 + work * 1.2)) * (1 - sleep)
    const t1 = vec2(mix(0.2, 0.36, sleep), 0.07)
    const t2 = vec2(mix(0.44, 0.1, sleep), mix(0.1, 0.035, sleep))
    const t3 = vec2(mix(0.5 + wag * 0.05, -0.3, sleep), mix(0.46 + abs(wag) * 0.03, 0.045, sleep))
    // Three short steps round the bend of the tail read as one curve.
    const u1 = vec2(mix(t1, t2, 0.6))
    const u2 = vec2(mix(t2, t3, 0.35))
    const tail = join(join(line(g, t1, u1), line(g, u1, u2), 0.05), line(g, u2, t3), 0.05) - 0.034
    const body = oval(vec2(g - vec2(0, mix(0.28, 0.17, sleep))), vec2(mix(0.235, 0.41, sleep), mix(0.31, 0.19, sleep) + breath))
    const look = vec2(clamp((b.xy * size - home) / room / 4, -1, 1) * b.z)
    const hc = vec2(mix(look.x * 0.03, -0.25, sleep), mix(0.665 + breath + look.y * 0.012, 0.19 + breath, sleep))
    const lean = -0.25 * sleep - look.x * 0.06 * (1 - sleep)
    const raw = vec2(g - hc)
    const hp = vec2(raw.x * cos(lean) + raw.y * sin(lean), raw.y * cos(lean) - raw.x * sin(lean))
    const side = vec2(abs(hp.x), hp.y)
    const flick = 0.02 * smoothstep(0.96, 1, sin(drift * 0.9)) + jump * 0.03
    const tip = vec2(0.175, 0.29 + flick)
    // An ear is a triangle: inside all three of its edges.
    const e1 = dot(vec2(side - tip), vec2(0.95, 0.31))
    const e2 = dot(vec2(side - tip), vec2(-0.72, 0.69))
    const ear = max(max(e1, e2), 0.08 - side.y)
    const skull = oval(hp, vec2(0.225, 0.19))
    const head = join(skull, ear, 0.03)
    const paw1 = oval(vec2(g - vec2(-0.1, 0.09 + 0.05 * max(0, sin(type * 7)) * work)), vec2(0.066, 0.05))
    const paw2 = oval(vec2(g - vec2(0.1, 0.09 + 0.05 * max(0, -sin(type * 7)) * work)), vec2(0.066, 0.05))
    const torso = join(join(body, tail, 0.05), min(paw1, paw2) + sleep * 0.5, 0.03)
    const cat = min(torso, head)
    const fill = smoothstep(soft, -soft, cat)
    const rim = exp(-abs(cat) * room * mix(0.17, 0.3, step(0.24, g.x) * (1 - sleep))) * smoothstep(soft, -soft, cat)
    const halo = exp(-max(cat, 0) * 9) * (1 - fill)
    const lamp = 0.5 + 0.5 * clamp(g.x * 2.5, -1, 1)
    c = vec3(c + tone(0.45, 0.9) * halo * 0.07)
    const fur = vec3(0.016, 0.015, 0.026)
    const glow = vec3(mix(tone(0, 0.9), tone(0.45, 1), lamp))
    c = vec3(mix(c, vec3(fur + glow * rim * (0.42 + 0.2 * buzz) + tone(0, 0.8) * work * smoothstep(0.1, -0.35, g.x) * 0.05), fill))
    // The head stands out from the body behind it.
    const brow = exp(-abs(head) * room * 0.2) * smoothstep(soft, -soft, torso)
    c = vec3(c + glow * brow * 0.16)
    // So do the paws, tapping in turn.
    const paws = min(paw1, paw2)
    const mitt = smoothstep(soft, -soft, paws) * (1 - sleep)
    c = vec3(mix(c, vec3(fur * 1.6 + glow * (0.05 + exp(-abs(paws) * room * 0.3) * 0.5)), mitt))
    const inner = max(max(e1 + 0.028, e2 + 0.028), 0.15 - side.y)
    c = vec3(c + tone(0.45, 0.7) * smoothstep(soft, -soft, inner) * 0.2)

    // Eyes follow the pointer, blink, and close to two arcs asleep.
    const nap = smoothstep(0.985, 1, sin(drift * 0.8 + 1))
    const open = clamp((1 - sleep * 1.15) * (1 - nap) + jump * 0.2, 0.05, 1.2)
    const ep = vec2(side.x - 0.092, hp.y - 0.015)
    const eye = oval(ep, vec2(0.056, 0.055 * open))
    const iris = vec2(hp.x - (hp.x > 0 ? 0.092 : -0.092) - look.x * 0.024, hp.y - 0.015 - look.y * 0.018)
    const pupil = oval(iris, vec2(mix(0.019, 0.034, max(jump, sleep)), 0.042))
    const awake = smoothstep(0.75, 0.35, sleep)
    const shown = smoothstep(soft, -soft, eye) * awake
    const spark = smoothstep(0.013, 0.007, length(iris - vec2(0.014, 0.018)))
    c = vec3(mix(c, vec3(tone(0, 0.85) * (0.75 + 0.25 * buzz) * (1 - smoothstep(soft, -soft, pupil) * 0.95) + spark * 0.8), shown))
    c = vec3(c + tone(0, 0.8) * exp(-max(eye, 0) * 26) * 0.12 * awake * (1 - shown) * fill)
    const lid = abs(length(vec2(ep.x, ep.y - 0.03)) - 0.05)
    c = vec3(c + tone(0, 0.6) * smoothstep(0.011, 0.004, lid) * step(ep.y, 0.005) * (1 - awake) * 0.55)
    const nose = oval(vec2(hp.x, hp.y + 0.048), vec2(0.017, 0.011))
    const lip = abs(length(vec2(side.x - 0.022, hp.y + 0.066)) - 0.022)
    c = vec3(c + tone(0.45, 0.6) * (smoothstep(soft, -soft, nose) * 0.55 + smoothstep(0.008, 0.002, lip) * step(hp.y, -0.066) * 0.25))
    const hair = min(line(side, vec2(0.12, -0.05), vec2(0.29, -0.02)), line(side, vec2(0.12, -0.07), vec2(0.28, -0.09)))
    c = vec3(c + tone(0, 0.3) * smoothstep(0.006, 0.001, hair) * 0.2)

    // The keyboard under its paws.
    const keys = box(vec2(l - vec2(0, 0.025)), vec2(0.27, 0.028), 0.012)
    const cap = step(0.18, fract(l.x * 26)) * step(0.3, fract(l.y * 36 + 0.1))
    const down = exp(-abs(l.x - (sin(type * 7) > 0 ? 0.1 : -0.1)) * 16) * work
    const board = smoothstep(soft, -soft, keys) * (1 - sleep)
    c = vec3(mix(c, vec3(vec3(0.02, 0.02, 0.032) + tone(0.45 * step(0, l.x), 0.9) * cap * (0.12 + 0.3 * work + down * 0.35)), board))

    // Z z when asleep, and a "meo" when startled.
    for (let i = 0; i < 2; i++) {
      const up = fract(drift * 0.16 + i * 0.5)
      const z = vec2((l - vec2(-0.12 + up * 0.2 + 0.03 * sin(up * 9), 0.45 + up * 0.45)) / (0.03 + up * 0.035))
      const zed = min(min(line(z, vec2(-1, 1), vec2(1, 1)), line(z, vec2(1, 1), vec2(-1, -1))), line(z, vec2(-1, -1), vec2(1, -1)))
      c = vec3(c + tone(0, 0.6) * smoothstep(0.34, 0.12, zed) * sleep * sin(up * PI) * 0.5)
    }
    const said = smoothstep(0, 0.12, m.y) * smoothstep(1.7, 1.2, m.y)
    const w = vec2((l - vec2(0.02, 1.33)) / 0.062)
    const bubble = box(w, vec2(4.4, 2), 1.2)
    const beak = max(max(line(w, vec2(3, -1.6), vec2(4.2, -3)) - 0.35, 0), 0)
    const frame = min(bubble, beak)
    // m: a stem and two arches. e: a ring with a bar and a gap. o: a ring.
    const m1 = vec2(w.x + 2.4, w.y)
    const mx = abs(m1.x) - 0.45
    const arch = m1.y > 0.35 ? abs(length(vec2(mx, m1.y - 0.35)) - 0.45) : max(min(abs(abs(m1.x) - 0.9), abs(m1.x)), -0.9 - m1.y)
    const e = vec2(w.x - 0.1, w.y)
    const round = abs(length(e) - 0.85)
    const gap = e.y < 0 && e.y > -0.5 && e.x > 0 ? 9 : round
    const letters = min(min(arch, min(gap, line(e, vec2(-0.8, 0.02), vec2(0.8, 0.02)))), abs(length(vec2(w.x - 2.6, w.y)) - 0.85))
    c = vec3(mix(c, vec3(tone(0.02, 0.8) * 0.05), smoothstep(0.1, -0.1, frame) * said * 0.85))
    c = vec3(c + tone(0.45, 0.9) * (smoothstep(0.22, 0.08, abs(bubble)) * 0.6 + smoothstep(0.3, 0.14, letters) * 0.95) * said)
  }

  for (const press of pointers) {
    if (press.down > 0.5) {
      const reach = press.age * 340
      const off = (length(at - press.at) - reach) / 16
      const fade = max(0, 1 - press.age * 1.15)
      c = vec3(c + tone(0.45, 0.9) * exp(-off * off) * fade * fade * mix(0.5, 0.18, press.over))
    }
  }

  const doze = 1 - 0.35 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.45, 1.7, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, city] })
