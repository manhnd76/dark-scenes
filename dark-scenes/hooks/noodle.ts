import {
  abs, buffer, clamp, composer, cos, dot, dt, exp, first, floor, fract, length, max, min, mix, picture,
  pointers, shader, sin, size, smoothstep, sqrt, step, values, vec2, vec3, vec4,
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
// Cell 2: the heat of the kitchen, seconds since a press, seconds since a bowl was served.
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
  const heat = mix(m.x, v.busy, 1 - exp(-dt * 1.8))
  const served = first ? 99 : v.pulse > 0.5 && m.z > 3 ? 0 : min(m.z + dt, 99)
  return p.cell.x > 1.5 ? vec4(heat, since, served, 1) : p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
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

// Old roofs in a row: rgb is their light, a is where they stand.
function roofs(q: vec2, wide: number, base: number, tall: number, seed: number): vec4 {
  const col = floor(q.x / wide)
  const h = hash(vec2(col + seed, seed * 3.7))
  const lx = fract(q.x / wide)
  const eave = base + tall * h
  const top = eave + (0.5 - abs(lx - 0.5)) * wide * (0.3 + 0.3 * hash(vec2(col, seed)))
  const solid = step(q.y, top)
  const pane = vec2(lx * 4, (eave - q.y) / 46)
  const f = vec2(fract(pane))
  const on = step(0.8, hash(vec2(floor(pane.x) + col * 5, floor(pane.y) + seed))) * step(q.y, eave - 8)
  const cross = step(0.07, abs(f.x - 0.5)) * step(0.05, abs(f.y - 0.5))
  const window = on * step(0.2, f.x) * step(f.x, 0.8) * step(0.25, f.y) * step(f.y, 0.75) * cross
  return vec4(vec3(tone(0.03, 0.75) * window * 0.2 + tone(0.55, 0.7) * exp(-abs(q.y - top) * 0.35) * 0.07 + tone(0.55, 0.6) * 0.008), solid)
}

// Steam rising from a point, in units of its own width.
function plume(q: vec2, drift: number): number {
  const bend = 0.35 * sin(q.y * 1.1 - drift * 1.3) * min(q.y, 1.5)
  const wide = 0.45 + max(q.y, 0) * 0.32
  const x = (q.x + bend) / wide
  const curl = noise(vec2(q.x * 1.5 + bend, q.y * 0.9 - drift * 1.5)) * 0.65 + noise(vec2(q.x * 3.4, q.y * 2.1 - drift * 2.4)) * 0.35
  return exp(-x * x) * smoothstep(0.32, 0.8, curl) * smoothstep(0, 0.4, q.y) * exp(-max(q.y, 0) * 0.34)
}

const alley = picture(p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  const drift = a.x
  const heat = m.x
  const unit = min(size.x, size.y)
  const at = p.point
  const uv = p.uv
  const s = seat()
  const gap = s.w - s.y
  const lgap = max(s.x - s.z, 40)
  const lit = wake.sample(uv).x
  const ledge = max(composer.y * size.y, 26)
  const room = clamp(gap * 0.78, 115, 280)
  const home = vec2(min(s.y + gap * 0.5, size.x - room * 0.6), ledge)
  const flash = exp(-m.y * 5) * 0.8 + exp(-abs(m.y - 0.32) * 16) * 0.35
  const buzz = 0.86 + 0.14 * step(0.06, fract(drift * 0.23)) + 0.2 * v.pulse

  // Rain clouds over the roofs, with the stall's own warmth on them.
  const cloud = noise(vec2(at.x / unit * 2.2 + drift * 0.03, at.y / unit * 3.4))
  let c = vec3(tone(0.55, 0.65) * (0.012 + 0.05 * cloud * cloud) * (0.7 + 0.6 * uv.y))
  const warm = vec2((at - home - vec2(0, room * 0.5)) / unit)
  c = vec3(c + tone(0, 0.9) * exp(-dot(warm, warm) * 7) * (0.1 + 0.1 * heat))
  c = vec3(c + tone(0.55, 0.25) * flash * (0.1 + 0.2 * cloud))
  const back = roofs(vec2(at.x + b.x * 8, at.y), 190, size.y * 0.3, size.y * 0.26, 4)
  c = vec3(mix(c, vec3(back.rgb * 0.8), back.a * 0.9))
  const near = roofs(vec2(at.x + b.x * 18 + 60, at.y), 270, size.y * 0.12, size.y * 0.24, 9)
  c = vec3(mix(c, near.rgb, near.a * 0.96))
  // Wires across the alley.
  for (let i = 0; i < 2; i++) {
    const x = uv.x - 0.45 - i * 0.1
    const wire = abs(at.y - size.y * (0.86 - i * 0.05 + x * x * 0.16) - sin(drift * 0.9 + i) * 2)
    c = vec3(mix(c, vec3(tone(0.55, 0.5) * 0.045), smoothstep(1.4, 0.4, wire)))
  }

  // A tall neon sign on the left, reading MÌ over a bowl.
  const u = clamp(lgap * 0.13, 15, 34)
  const post = vec2(s.z + lgap * 0.5, size.y * 0.6)
  const g = vec2((at - post) / u)
  if (abs(g.x) < 7 && abs(g.y) < 9) {
    const frame1 = abs(box(g, vec2(1.75, 4.3), 0.35))
    const m1 = min(min(line(g, vec2(-0.9, 1.4), vec2(-0.9, 3.2)), line(g, vec2(0.9, 1.4), vec2(0.9, 3.2))), min(line(g, vec2(-0.9, 3.2), vec2(0, 2.1)), line(g, vec2(0.9, 3.2), vec2(0, 2.1))))
    const i1 = min(line(g, vec2(0, -1.3), vec2(0, 0.1)), line(g, vec2(-0.4, 0.95), vec2(0.15, 0.5)))
    const bq = vec2(g - vec2(0, -2.15))
    const dish = min(max(abs(length(bq) - 1), bq.y), line(bq, vec2(-1.15, 0), vec2(1.15, 0)))
    c = vec3(mix(c, vec3(0.006, 0.006, 0.012), smoothstep(0.1, -0.1, box(g, vec2(1.75, 4.3), 0.35)) * 0.75))
    c = vec3(c + tone(0.5, 0.95) * (exp(-frame1 * 13) * 0.75 + exp(-frame1 * 1.3) * 0.1) * buzz)
    const word = min(m1, i1)
    c = vec3(c + tone(-0.03, 1) * (smoothstep(0.17, 0.07, word) * 0.95 + exp(-word * 1.9) * 0.2) * buzz)
    c = vec3(c + tone(0.05, 0.9) * (smoothstep(0.14, 0.05, dish) * 0.8 + exp(-dish * 2.2) * 0.13) * buzz)
  }

  // The stall, in units of its own width, its foot level with the prompt box.
  const l = vec2((at - home) / room)
  const soft = 0.8 / room
  if (abs(l.x) < 0.75 && l.y > -0.02 && l.y < 1.3) {
    const inside = smoothstep(soft, -soft, box(vec2(l - vec2(0, 0.45)), vec2(0.44, 0.24), 0.004))
    const bulb = length(vec2(l.x * 0.8, l.y - 0.66))
    let r = vec3(tone(0.03, 0.75) * (0.34 + 1.1 * exp(-bulb * 3.4)) * (0.85 + 0.4 * heat))
    // Shelves with bowls and bottles.
    const shelf = vec2(l.x * 17, (l.y - 0.42) * 8.5)
    const jar = hash(vec2(floor(shelf)))
    const sf = vec2(fract(shelf))
    const jars = step(0.2, sf.x) * step(sf.x, 0.8) * step(sf.y, 0.3 + 0.5 * jar) * step(0.42, l.y)
    r = vec3(r * (1 - 0.62 * jars) + tone(jar * 0.12 - 0.04, 0.9) * jars * 0.07)
    r = vec3(r * (1 - 0.8 * step(sf.y, 0.09) * step(0.41, l.y)))

    // The cook, leaning over a pot and stirring.
    const stir = sin(a.y * 6)
    const cx = -0.03 + 0.012 * sin(drift * 0.9) + 0.012 * stir * heat
    const head = length(l - vec2(cx, 0.515)) - 0.043
    const trunk = oval(vec2(l - vec2(cx - 0.015, 0.36)), vec2(0.085, 0.125))
    const spoon = vec2(0.17 + 0.03 * stir, 0.415)
    const arm = line(l, vec2(cx + 0.045, 0.42), vec2(spoon.x - 0.02, 0.45)) - 0.02
    const man = join(join(head, trunk, 0.03), arm, 0.015)
    r = vec3(mix(r, vec3(tone(0.02, 0.6) * (0.03 + 0.16 * exp(-abs(man) * 90) + 0.22 * heat * smoothstep(0, 0.12, l.x - cx) * exp(-abs(man) * 40))), smoothstep(soft, -soft, man)))
    const wrap = max(head - 0.003, abs(l.y - 0.532 - (l.x - cx) * 0.12) - 0.01)
    r = vec3(mix(r, vec3(tone(0, 0.15) * 0.62), smoothstep(soft, -soft, wrap)))
    r = vec3(mix(r, vec3(0.05, 0.04, 0.04), smoothstep(soft, -soft, line(l, spoon, vec2(spoon.x - 0.025, 0.49)) - 0.005)))
    const pot = box(vec2(l - vec2(0.17, 0.36)), vec2(0.085, 0.043), 0.012)
    r = vec3(mix(r, vec3(tone(0.02, 0.3) * (0.06 + 0.32 * exp(-abs(l.x - 0.13) * 40) + 0.25 * step(0.392, l.y))), smoothstep(soft, -soft, pot)))
    // Fire licks up round the pot when there is work.
    const lick = noise(vec2(l.x * 44, l.y * 26 - drift * 5))
    const flame = smoothstep(0.02, 0.1, lick * 0.15 * (0.25 + heat) - (l.y - 0.3) - abs(l.x - 0.17) * 0.35 + 0.02)
    r = vec3(r + mix(vec3(1, 0.24, 0.05), vec3(1, 0.75, 0.3), flame) * flame * (0.12 + 1.1 * heat))
    c = vec3(mix(c, r, inside))

    // Front boards, two stools, and the counter with its lit edge.
    const boards = smoothstep(soft, -soft, box(vec2(l - vec2(0, 0.12)), vec2(0.45, 0.13), 0.003))
    const plank = smoothstep(0.03, 0.09, abs(fract(l.x * 9) - 0.5)) * (0.7 + 0.5 * noise(vec2(l.x * 60, l.y * 5)))
    c = vec3(mix(c, vec3(tone(0, 0.8) * 0.11 * plank * (0.5 + 3.4 * l.y)), boards))
    const seatAt = vec2(abs(l.x + 0.02) - 0.2, l.y)
    const stool = min(box(vec2(seatAt - vec2(0, 0.135)), vec2(0.05, 0.011), 0.01), min(line(seatAt, vec2(-0.03, 0.13), vec2(-0.045, 0)), line(seatAt, vec2(0.03, 0.13), vec2(0.045, 0))) - 0.005)
    c = vec3(mix(c, vec3(tone(-0.02, 0.9) * (0.08 + 0.5 * smoothstep(0.13, 0.146, l.y))), smoothstep(soft, -soft, stool)))
    const board = box(vec2(l - vec2(0, 0.262)), vec2(0.485, 0.02), 0.004)
    c = vec3(mix(c, vec3(tone(0.02, 0.75) * (0.1 + 0.5 * smoothstep(0.262, 0.282, l.y))), smoothstep(soft, -soft, board)))
    const poles = abs(abs(l.x) - 0.452) - 0.012
    c = vec3(mix(c, vec3(tone(0.01, 0.7) * 0.07), smoothstep(soft, -soft, max(poles, abs(l.y - 0.36) - 0.36))))

    // The bowl, slid over the counter when an answer is done.
    const served = smoothstep(0, 0.7, m.z) * smoothstep(14, 12, m.z)
    const w = vec2(l - vec2(mix(0.08, -0.22, smoothstep(0, 0.7, m.z)), 0.342))
    const dish = max(oval(w, vec2(0.075, 0.062)), w.y)
    const food = max(oval(w, vec2(0.066, 0.024)), -w.y)
    const sticks = min(line(w, vec2(0.01, 0.01), vec2(0.105, 0.07)), line(w, vec2(0, 0.012), vec2(0.09, 0.085))) - 0.0035
    c = vec3(mix(c, vec3(1, 0.72, 0.3), smoothstep(soft, -soft, food) * served * (0.6 + 0.4 * step(0.5, fract(w.x * 60)))))
    c = vec3(mix(c, vec3(0.5, 0.3, 0.16), smoothstep(soft, -soft, sticks) * served))
    c = vec3(mix(c, vec3(mix(vec3(0.85, 0.82, 0.76), tone(-0.02, 1), smoothstep(0.012, 0.006, abs(w.y + 0.02)))) * (0.75 + 0.25 * clamp(-w.x * 12, -1, 1)), smoothstep(soft, -soft, dish) * served))

    // Curtain in four flaps, each with a pale ring.
    const flap = (l.x + 0.44) / 0.22
    const fx = fract(flap) - 0.5
    const blow = 0.012 * sin(drift * 1.5 + floor(flap) * 1.7) + b.z * 0.02 * exp(-dot(vec2(b.xy * size - at), vec2(b.xy * size - at)) / 9000)
    const hem = 0.565 + blow + 0.008 * cos(fx * 9 + drift)
    const cloth = step(hem, l.y) * step(l.y, 0.7) * step(abs(l.x), 0.44) * smoothstep(0.49, 0.475, abs(fx))
    const ringAt = abs(length(vec2(fx * 0.22, l.y - 0.625 - blow * 0.6)) - 0.026)
    const fold = 0.65 + 0.35 * cos(fx * 16 + drift * 0.7)
    c = vec3(mix(c, vec3(tone(-0.02, 1) * (0.38 + 0.25 * heat) * fold + tone(0, 0.15) * smoothstep(0.008, 0.004, ringAt) * 0.5), cloth * 0.94))

    // The roof: tiles in rows, a bright eave, a ridge on top.
    const rise = (l.y - 0.69) / 0.17
    const slope = 0.6 - 0.2 * rise + 0.05 * rise * rise
    const roof = max(max(abs(l.x) - slope, 0.69 - l.y - 0.03 * smoothstep(0.4, 0.6, abs(l.x)) * -1), l.y - 0.86)
    const tile = abs(sin((l.x / slope) * 40)) * (0.55 + 0.45 * smoothstep(0, 0.25, fract(rise * 4)))
    c = vec3(mix(c, vec3(tone(0.55, 0.45) * (0.03 + 0.12 * tile + 0.25 * flash) + tone(0, 0.9) * exp(-rise * 5) * 0.12), smoothstep(soft, -soft, roof)))
    c = vec3(c + tone(0.02, 0.9) * exp(-abs(l.y - 0.69) * 170) * step(abs(l.x), 0.6) * 0.4)
    c = vec3(mix(c, vec3(tone(0.55, 0.4) * 0.08), smoothstep(soft, -soft, box(vec2(l - vec2(0, 0.868)), vec2(0.42, 0.014), 0.01))))

    // The house sign: a neon bowl with two sticks.
    const n = vec2((l - vec2(0, 0.99)) / 0.1)
    const cup = min(max(abs(length(n) - 0.86), n.y), line(n, vec2(-1.02, 0), vec2(1.02, 0)))
    const rods = min(line(n, vec2(0.05, 0.1), vec2(1.05, 0.95)), line(n, vec2(-0.15, 0.1), vec2(0.75, 1.1)))
    const wisp = max(abs(n.x + 0.45 + 0.14 * sin(n.y * 6 - drift * 2)), abs(n.y - 0.55) - 0.35)
    c = vec3(c + tone(0.5, 0.95) * (exp(-cup * 16) * 0.95 + exp(-cup * 2.2) * 0.15) * buzz * smoothstep(-1.3, -1.1, n.y))
    c = vec3(c + tone(-0.03, 1) * (exp(-min(rods, wisp) * 18) * 0.8 + exp(-min(rods, wisp) * 2.6) * 0.1) * buzz)
  }

  // Paper lanterns at the eaves.
  for (let i = 0; i < 2; i++) {
    const swing = 0.012 * sin(drift * 1.1 + i * 2) + 0.03 * sin(m.y * 8) * exp(-m.y * 1.8)
    const q = vec2(l - vec2((i * 2 - 1) * 0.535 + swing, 0.545))
    const paper = oval(q, vec2(0.048, 0.064))
    const ribs = 0.72 + 0.28 * abs(sin(q.y * 190))
    const shade = 1 - q.x * q.x * 260
    c = vec3(mix(c, vec3(tone(-0.02, 1) * ribs * (0.45 + 0.4 * shade) * (0.85 + 0.45 * heat) * buzz + vec3(1, 0.7, 0.4) * exp(-dot(q, q) * 1400) * 0.4), smoothstep(soft, -soft, paper)))
    c = vec3(mix(c, vec3(0.012, 0.01, 0.01), smoothstep(soft, -soft, box(vec2(q.x, abs(q.y) - 0.064), vec2(0.022, 0.007), 0.002))))
    c = vec3(c + tone(-0.01, 1) * exp(-max(paper, 0) * 13) * 0.16 * (0.7 + 0.6 * heat) * buzz)
  }

  // The wet street and what it mirrors.
  const ground = smoothstep(ledge + 1, ledge - 1, at.y)
  const ripple = noise(vec2(at.x * 0.025, at.y * 0.22 - drift * 0.7))
  const glow = vec3(tone(0.01, 0.95) * exp(-abs(at.x - home.x + ripple * 24 - 12) / (room * 0.4)) * (0.35 + 0.25 * heat))
  const cold = vec3(tone(0.5, 0.9) * exp(-abs(at.x - post.x + ripple * 24 - 12) / (u * 2)) * 0.3)
  c = vec3(mix(c, vec3(vec3(0.007, 0.007, 0.012) + (glow + cold) * ripple * ripple * 1.6), ground))

  // Steam: thin at rest, thick at work, and the pointer pushes it aside.
  const aside = vec2(at - b.xy * size)
  const shove = b.z * exp(-dot(aside, aside) / 7000) * clamp(aside.x / 40, -1, 1)
  const st = vec2(l.x - 0.17 - shove * 0.09, l.y - 0.41)
  if (abs(l.x) < 1 && l.y > 0.3 && l.y < 1.7) {
    const fromPot = plume(vec2(st / 0.12), drift) * (0.3 + 0.6 * heat)
    const fromBowl = plume(vec2((l.x + 0.22 - shove * 0.09) / 0.06, (l.y - 0.37) / 0.06), drift) * 0.35 * smoothstep(0.5, 1.2, m.z) * smoothstep(13, 9, m.z)
    c = vec3(c + mix(tone(0.03, 0.3), vec3(1), 0.3) * (fromPot + fromBowl))
  }

  // Rain, brighter in the pointer's wake.
  for (let i = 0; i < 2; i++) {
    const wide = 14 + i * 12
    const rx = (at.x + at.y * 0.1) / wide
    const lane = hash(vec2(floor(rx), i * 17 + 2))
    const fall = fract((at.y / size.y + drift * (0.55 + lane * 0.35)) * 1.7 + lane * 9)
    const drop = exp(-abs(fract(rx) - 0.5) * wide * 1.5) * smoothstep(0.2, 0, fall) * step(0.25, lane)
    c = vec3(c + tone(0.52, 0.35) * drop * (0.12 + lit * 1.1 + flash * 0.4))
  }

  // Lightning comes down to where the press was.
  for (const press of pointers) {
    if (press.down > 0.5) {
      const up = at.y - press.at.y
      const path = sin(at.y * 0.017 + press.at.x) * 34 + abs(fract(at.y * 0.013 + press.at.x * 0.1) - 0.5) * 66 - 16 + abs(fract(at.y * 0.047) - 0.5) * 22
      const off = abs(at.x - press.at.x - path * smoothstep(0, 120, up))
      const fade = max(0, 1 - press.age * 2.6)
      c = vec3(c + mix(tone(0.55, 0.5), vec3(1), 0.4) * (exp(-off * 0.7) * 1.1 + exp(-off * 0.05) * 0.12) * step(0, up) * fade * mix(1, 0.3, press.over))
      const w = vec2(at.x - press.at.x, (at.y - press.at.y) * 2.4)
      const wave = (length(w) - press.age * 130) / 5
      c = vec3(c + tone(0.52, 0.5) * exp(-wave * wave) * max(0, 1 - press.age * 1.2) * 0.35)
    }
  }

  // The prompt box under a string of small bulbs.
  const edge = besideBox(at)
  const around = step(0.05, composer.z - composer.x) * step(0, edge)
  const spot = at.x / 34
  const lampAt = length(vec2((fract(spot) - 0.5) * 34, edge - 7))
  const chase = 0.5 + 0.5 * sin(floor(spot) * 0.9 - a.y * 9)
  const power = mix(0.62, 0.35 + 0.95 * chase, v.busy) + 0.4 * v.pulse
  c = vec3(c + tone(0.02, 0.9) * around * (exp(-abs(edge - 3.5) * 1.2) * 0.35 + exp(-max(edge, 0) / 22) * (0.1 + 0.08 * heat)))
  c = vec3(c + (mix(tone(0.02, 0.8), vec3(1), 0.4) * smoothstep(3.2, 1.8, lampAt) + tone(0.02, 0.9) * exp(-lampAt * 0.2) * 0.4) * power * around)

  const doze = 1 - 0.35 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.45, 1.7, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, alley] })
