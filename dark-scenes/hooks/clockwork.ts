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
// Cell 2: teeth knocked on by presses (eased, then counted), and the pressure.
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
  const spin = a.y + dt * v.speed * (0.35 + v.busy * 1.5) * (1 - v.error)
  const at = vec2(mix(b.xy, aim, b.z < 0.02 ? 1 : ease))
  const knocks = m.z + (since <= 0 ? 1 : 0)
  const knocked = mix(m.x, knocks, 1 - exp(-dt * 9))
  const heat = mix(m.w, v.busy, 1 - exp(-dt * 1.4))
  return p.cell.x > 1.5 ? vec4(knocked, since, knocks, heat) : p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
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

function line(p: vec2, from: vec2, to: vec2): number {
  const way = vec2(to - from)
  const t = clamp(dot(vec2(p - from), way) / dot(way, way), 0, 1)
  return length(p - from - way * t)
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

// Distance to a spoked gear. The phase counts in teeth, a whole turn of it to each.
function cog(q: vec2, r: number, teeth: number, phase: number, arms: number): number {
  const a = atan(q.y, q.x)
  const d = length(q)
  const deep = r / teeth * 2.1
  const rim = d - r - deep * 0.5 * clamp(cos(a * teeth - phase) * 1.7, -1, 1)
  const arm = abs(sin((a - phase / teeth) * arms * 0.5)) * d / arms * 2 - r * 0.085
  const hole = max(max(r * 0.27 - d, d - r * 0.76), -arm)
  return max(max(rim, -hole), r * 0.08 - d)
}

// One gear laid over what is there, with its shadow.
function lay(under: vec3, q: vec2, r: number, teeth: number, phase: number, arms: number, lamp: number): vec3 {
  let c = vec3(under)
  if (dot(q, q) < r * r * 1.7) {
    const d = cog(q, r, teeth, phase, arms)
    const a = atan(q.y, q.x)
    const n = length(q)
    const sweep = 0.5 + 0.5 * cos(a * 2 - 1.9)
    const turned = 0.86 + 0.14 * sin(n * 1.9)
    const step1 = exp(-abs(n - r * 0.8) * 0.8) + exp(-abs(n - r * 0.24) * 0.8)
    const lit = clamp(0.6 + 0.5 * (q.y - q.x) / r, 0.1, 1.2)
    const brass = vec3(tone(0, 0.85) * (0.075 + 0.3 * sweep * sweep * sweep) * turned)
    const shine = vec3(mix(tone(0.01, 0.7), vec3(1), 0.35))
    c = vec3(c * (1 - 0.6 * exp(-max(d, 0) * 0.14)))
    c = vec3(mix(c, vec3((brass + shine * (exp(-abs(d + 1) * 0.9) * 0.55 + step1 * 0.12) * lit) * lamp), smoothstep(0.7, -0.7, d)))
  }
  return c
}

const works = picture(p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  const drift = a.x
  const unit = min(size.x, size.y)
  const at = p.point
  const s = seat()
  const gap = s.w - s.y
  const heat = m.w
  const ledge = max(composer.y * size.y, 26)
  const lit = wake.sample(p.uv).x
  const mouse = vec2(at - b.xy * size)
  const lamp = 0.8 + 0.35 * heat + 0.4 * v.pulse + b.z * exp(-dot(mouse, mouse) / 30000) * 1.3 + lit * 0.5

  // Everything goes one tooth to the tick, and stops with a shiver when something fails.
  const beat = a.y * 5 + m.x
  const tick = floor(beat) + smoothstep(0.5, 1, fract(beat)) + v.error * 0.07 * sin(drift * 60)
  const go = tick * 2 * PI

  // A dark plate, brushed, with great slow wheels behind it.
  const brushed = noise(vec2(at.x * 0.011, at.y * 0.8)) * 0.6 + noise(vec2(at * 0.012)) * 0.4
  let c = vec3(tone(0, 0.7) * (0.008 + 0.02 * brushed))
  c = vec3(lay(c, vec2(at - vec2(size.x * 0.5, size.y * 0.52)), unit * 0.43, 64, go * 0.5, 7, 0.2))
  c = vec3(lay(c, vec2(at - vec2(size.x * 0.06, size.y * 0.3)), unit * 0.3, 48, -go * 0.5, 6, 0.26))
  c = vec3(lay(c, vec2(at - vec2(size.x * 0.97, size.y * 0.34)), unit * 0.34, 52, go * 0.5, 6, 0.26))

  // The clock, open at the front: three wheels in mesh, a ring of hours, two hands.
  const big = clamp(gap * 0.4, unit * 0.06, unit * 0.165)
  const face = vec2(min(s.y + gap * 0.5, size.x - big * 1.25), size.y * 0.68)
  const d = vec2(at - face)
  const n = length(d)
  if (n < big * 1.5) {
    const ang = atan(d.y, d.x)
    c = vec3(c * mix(1, 0.3, smoothstep(big * 1.35, big, n)))
    // Direction from one wheel to the next, and the phase that lets their teeth meet.
    const w1 = vec2(d - vec2(-0.3, 0.2) * big)
    const w2 = vec2(w1 - vec2(cos(-0.75), sin(-0.75)) * 0.72 * big)
    const w3 = vec2(w2 - vec2(cos(1.75), sin(1.75)) * 0.51 * big)
    const f2 = 18 * (-0.75 + PI) + 27 * -0.75 - go - PI
    const f3 = 16 * (1.75 + PI) + 18 * 1.75 - f2 - PI
    c = vec3(lay(c, w3, big * 0.24, 16, f3, 4, lamp * 0.75))
    c = vec3(lay(c, w2, big * 0.27, 18, f2, 4, lamp))
    c = vec3(lay(c, w1, big * 0.44, 27, go, 5, lamp))
    const ring = abs(n - big) - big * 0.085
    const sweep = 0.5 + 0.5 * cos(ang * 2 - 1.9)
    const shine = vec3(mix(tone(0.01, 0.75), vec3(1), 0.35))
    c = vec3(mix(c, vec3((tone(0, 0.85) * (0.07 + 0.26 * sweep * sweep) + shine * exp(-abs(ring + 1) * 0.8) * 0.5) * lamp), smoothstep(0.7, -0.7, ring)))
    const hour = abs(fract(ang / (2 * PI) * 12 + 0.5) - 0.5) / 12 * 2 * PI * n
    const minute = abs(fract(ang / (2 * PI) * 60 + 0.5) - 0.5) / 60 * 2 * PI * n
    const marks = max(smoothstep(2.4, 1.4, hour) * smoothstep(big * 0.07, big * 0.06, abs(n - big)), smoothstep(1, 0.4, minute) * smoothstep(big * 0.03, big * 0.02, abs(n - big * 1.045)))
    c = vec3(mix(c, vec3(tone(0, 0.6) * 0.012), marks * 0.9))
    const t1 = PI / 2 - tick * 2 * PI / 60
    const t2 = PI / 2 - 2.1 - tick * 2 * PI / 720
    const h1 = line(d, vec2(vec2(-cos(t1), -sin(t1)) * big * 0.2), vec2(vec2(cos(t1), sin(t1)) * big * 0.84)) - 1.5
    const h2 = line(d, vec2(0, 0), vec2(vec2(cos(t2), sin(t2)) * big * 0.56)) - 2.8
    const hands = min(min(h1, h2), n - big * 0.06)
    c = vec3(c * (1 - 0.55 * exp(-max(hands, 0) * 0.35)))
    c = vec3(mix(c, vec3(shine * 0.85 * lamp), smoothstep(0.7, -0.7, hands)))
  }

  // The pendulum on the left keeps the same beat.
  const lgap = max(s.x - s.z, 40)
  const pivot = vec2(s.z + lgap * 0.5, size.y * 0.9)
  const long1 = size.y * 0.36
  const swing = min(lgap * 0.3 / long1, 0.26) * sin(beat * PI)
  const bob = vec2(pivot + vec2(sin(swing), -cos(swing)) * long1)
  const rod = line(at, pivot, bob) - 1.8
  const disc = clamp(lgap * 0.13, 14, 34)
  const bq = vec2(at - bob)
  const bn = length(bq)
  const shine = vec3(mix(tone(0.01, 0.75), vec3(1), 0.35))
  c = vec3(mix(c, vec3(shine * 0.42 * lamp), smoothstep(0.7, -0.7, rod)))
  const dome = clamp(0.55 + 0.5 * (bq.y - bq.x) / disc, 0, 1)
  c = vec3(c * (1 - 0.5 * exp(-max(bn - disc, 0) * 0.12)))
  c = vec3(mix(c, vec3((tone(0, 0.9) * (0.05 + 0.4 * dome * dome) + shine * (exp(-abs(bn - disc + 1.5) * 0.8) * 0.5 + exp(-dot(bq + vec2(disc * 0.35, -disc * 0.35), bq + vec2(disc * 0.35, -disc * 0.35)) / disc / 2.4) * 0.6)) * lamp), smoothstep(0.7, -0.7, bn - disc)))
  c = vec3(lay(c, vec2(at - pivot), disc * 0.9, 14, go, 4, lamp))

  // Two trains of wheels come down to the prompt box, one each side.
  const k = clamp(gap * 0.2, 26, 62)
  const r1 = vec2(at - vec2(s.y + gap * 0.66, ledge + k * 1.02))
  const r2 = vec2(r1 - vec2(cos(1.9), sin(1.9)) * k * 1.6)
  const r3 = vec2(r2 - vec2(cos(0.75), sin(0.75)) * k * 1.1)
  const g2 = 15 * (1.9 + PI) + 25 * 1.9 + go - PI
  c = vec3(lay(c, r3, k * 0.5, 12, 12 * (0.75 + PI) + 15 * 0.75 - g2 - PI, 3, lamp * 0.8))
  c = vec3(lay(c, r2, k * 0.6, 15, g2, 4, lamp * 0.9))
  c = vec3(lay(c, r1, k, 25, -go, 5, lamp))
  const e = clamp(lgap * 0.2, 24, 58)
  const l1 = vec2(at - vec2(s.x - lgap * 0.3, ledge + e * 1.02))
  const l2 = vec2(l1 - vec2(cos(2.3), sin(2.3)) * e * 1.68)
  c = vec3(lay(c, l2, e * 0.68, 17, 17 * (2.3 + PI) + 25 * 2.3 - go - PI, 4, lamp * 0.85))
  c = vec3(lay(c, l1, e, 25, go, 5, lamp))

  // A pressure gauge right beside the box: it climbs while Claude works.
  const dial = clamp(gap * 0.13, 18, 34)
  const q = vec2(at - vec2(s.y + dial + 14, ledge + dial + 2))
  const qn = length(q)
  if (qn < dial * 1.6) {
    c = vec3(c * (1 - 0.7 * exp(-max(qn - dial, 0) * 0.16)))
    const plate = smoothstep(0.7, -0.7, qn - dial)
    c = vec3(mix(c, vec3(tone(0, 0.35) * (0.035 + 0.1 * heat) * (1.3 - qn / dial * 0.7)), plate))
    const from = atan(q.x, q.y) / 2.2
    const scale = smoothstep(1.02, 1, abs(from))
    const notch = abs(fract(from * 5 + 0.5) - 0.5) / 5 * 2.2 * qn
    c = vec3(c + mix(shine, vec3(1, 0.16, 0.08), step(0.62, from)) * smoothstep(1.3, 0.6, notch) * smoothstep(dial * 0.1, dial * 0.08, abs(qn - dial * 0.72)) * scale * 0.75)
    const aim = (-0.85 + 1.35 * heat + 0.4 * v.error + 0.035 * sin(drift * 17) * heat) * 2.2
    const hand = line(q, vec2(vec2(-sin(aim), -cos(aim)) * dial * 0.15), vec2(vec2(sin(aim), cos(aim)) * dial * 0.66)) - 0.9
    c = vec3(mix(c, vec3(1, 0.4, 0.18), smoothstep(0.7, -0.7, min(hand, qn - dial * 0.09))))
    const bezel = abs(qn - dial) - dial * 0.09
    c = vec3(mix(c, vec3((tone(0, 0.85) * 0.2 + shine * clamp(0.3 + 0.5 * (q.y - q.x) / dial, 0.03, 1)) * lamp), smoothstep(0.7, -0.7, bezel)))
  }

  // The prompt box in a riveted brass frame.
  const edge = besideBox(at)
  const around = step(0.05, composer.z - composer.x) * step(0, edge)
  const band = abs(edge - 5) - 3.4
  const gloss = 0.3 + 0.7 * noise(vec2(at.x * 0.013, 4.5)) + 0.9 * exp(-abs(fract(at.x / size.x * 1.2 - a.y * 0.35) - 0.5) * 16) * (0.35 + v.busy)
  const rivet = length(vec2((fract(at.x / 58) - 0.5) * 58, edge - 5))
  c = vec3(mix(c, vec3((tone(0, 0.85) * 0.17 * gloss + shine * exp(-abs(band + 0.6) * 1.3) * 0.32) * lamp), smoothstep(0.6, -0.6, band) * around))
  c = vec3(c + shine * smoothstep(2.6, 1.2, rivet) * 0.42 * around)
  c = vec3(c + tone(0, 0.9) * exp(-max(edge, 0) / 24) * (0.05 + 0.13 * heat) * around)

  // Sparks fly where a press lands, and from the jammed wheels.
  for (const press of pointers) {
    if (press.down > 0.5) {
      const w = vec2(at - press.at)
      const cell = atan(w.y, w.x) / (2 * PI) * 14
      const h = hash(vec2(floor(cell), 3.5))
      const run = press.age * (120 + 210 * h)
      const fly = length(vec2((length(w) - run) * 0.22, (fract(cell) - 0.5) / 14 * 2 * PI * max(length(w), 4)))
      const fade = max(0, 1 - press.age * (1.3 + h))
      c = vec3(c + vec3(1, 0.62, 0.25) * exp(-fly * 0.9) * fade * mix(1.6, 0.5, press.over))
    }
  }
  if (v.error > 0.01) {
    const w = vec2(at - face)
    const cell = atan(w.y, w.x) / (2 * PI) * 18
    const h = hash(vec2(floor(cell), floor(drift * 2.4)))
    const run = fract(drift * 2.4) * big * (1 + 1.6 * h)
    const fly = length(vec2((length(w) - run) * 0.2, (fract(cell) - 0.5) / 18 * 2 * PI * max(length(w), 4)))
    c = vec3(c + vec3(1, 0.5, 0.2) * exp(-fly * 0.8) * step(0.45, h) * (1 - fract(drift * 2.4)) * 1.6 * v.error)
  }

  const doze = 1 - 0.35 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.6, 2.2, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, works] })
