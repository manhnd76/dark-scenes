import {
  abs, buffer, clamp, composer, dot, dt, exp, first, floor, fract, length, max, min, mix,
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
// Cell 2: where the last press landed, and seconds since.
const clock: Buffer = buffer({ size: [3, 1], float: 32, filter: 'nearest' }, p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const m = clock.at(vec2(2, 0))
  let last = vec3(m.xy, first ? 9 : min(m.z + dt, 9))
  let rest = a.z + dt
  let seen = 0
  let aim = vec2(b.xy)
  for (const q of pointers) {
    if (q.down > 0.5) {
      rest = 0
      if (q.age <= 0) {
        last = vec3(q.where.xy, 0)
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
  return p.cell.x > 1.5 ? vec4(last, 1) : p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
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

function specks(p: vec2, cell: number, drift: number): number {
  const g = vec2(p / cell)
  const id = vec2(floor(g))
  const h = hash(id)
  const at = vec2(0.5 + 0.3 * sin(drift * (0.3 + h * 0.4) + h * 60), 0.5 + 0.3 * sin(drift * (0.2 + h * 0.3) + h * 91))
  const d = length(fract(g) - at) * cell
  return exp(-d * d * (0.25 + h * 0.5)) * step(0.35, h) * h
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

const sea = picture(p => {
  const a = clock.at(vec2(0, 0))
  const drift = a.x
  const swim = a.y
  const press = clock.at(vec2(2, 0))
  const unit = min(size.x, size.y)
  const lit = wake.sample(p.uv).x

  // Water bends where the pointer has been.
  const slope = vec2(wake.sample(vec2(p.uv + vec2(0.012, 0))).x - lit, wake.sample(vec2(p.uv + vec2(0, 0.012))).x - lit)
  const at = vec2(p.point + slope * 60)
  const uv = vec2(at / size)
  const n = vec2(at / unit)

  // Depth, and slow light falling from the surface.
  let c = vec3(mix(vec3(tone(0.03, 0.9) * 0.012), vec3(tone(0, 0.85) * 0.12), uv.y * uv.y))
  const slant = n.x + (1 - uv.y) * 0.35
  const beam = noise(vec2(slant * 5 + drift * 0.05, drift * 0.09)) * noise(vec2(slant * 11 - drift * 0.04, 7 + drift * 0.07))
  c = vec3(c + tone(-0.04, 0.6) * smoothstep(0.16, 0.7, beam) * uv.y * uv.y * 0.42)
  const murk = noise(vec2(n.x * 2.2 + drift * 0.03, n.y * 3 - drift * 0.05))
  c = vec3(c + tone(0.05, 0.9) * murk * murk * 0.035)

  // Plankton, brighter in the wake.
  const small = specks(vec2(at + vec2(drift * 3, drift * 2)), 17, drift)
  const large = specks(vec2(at + vec2(drift * -2, drift * 5)), 46, drift + 30)
  c = vec3(c + tone(-0.05, 0.75) * (small * (0.1 + lit * 3.2) + large * (0.28 + lit * 1.8) + lit * 0.17))

  const s = seat()

  // Jellyfish, in the gaps beside the conversation. Busy ones climb faster and burn brighter.
  for (let i = 0; i < 5; i++) {
    const k = fract(i * 0.618 + 0.13)
    const from = i < 2 ? s.z : s.y
    const gap = max((i < 2 ? s.x : s.w) - from, 60)
    const big = min(unit * (0.045 + 0.045 * fract(i * 0.37 + 0.2)), gap * 0.28)
    const climb = fract(i * 0.29 + 0.1 + swim * (0.016 + 0.008 * k))
    const edge = from + big * 1.4 + (gap - big * 2.8) * fract(k * 3.7 + i * 0.21)
    const beat = sin(swim * (1.5 + k) + i * 2.1)
    const spot = vec2(edge + sin(swim * 0.3 + i * 2) * big * 0.7, mix(-big * 3, size.y + big * 4, climb) + beat * big * 0.1)
    const l = vec2((at - spot) / big)
    if (abs(l.x) < 2.2 && l.y > -4.5 && l.y < 2) {
      const away = length(press.xy * size - spot) / unit
      const scare = exp(-away * away * 14) * max(0, 1 - press.z)
      const wide = 1 + beat * 0.1 - scare * 0.22
      const tall = 0.86 - beat * 0.08 + scare * 0.14
      const dome = length(vec2(l.x / wide, l.y / tall))
      const skirt = -0.12 - 0.07 * abs(sin(l.x * 7 / wide))
      const above = smoothstep(skirt - 0.06, skirt + 0.04, l.y)
      const body = smoothstep(1.03, 0.95, dome) * above
      const rim = exp(-abs(dome - 0.95) * 13) * above
      const ribs = 0.6 + 0.4 * sin(l.x / wide * 15 / max(0.35, sqrt(max(0, 1 - l.y * l.y))))
      const heart = exp(-dot(vec2(l.x * 1.8, (l.y - 0.22) * 2.6), vec2(l.x * 1.8, (l.y - 0.22) * 2.6)) * 2)
      let arms = 0
      const down = max(0, -l.y)
      for (let j = 0; j < 4; j++) {
        const root = (j - 1.5) * 0.42 * wide
        const sway = sin(l.y * 2.2 + swim * 1.7 + j * 1.3 + i) * 0.17 * down * (1 - scare * 0.5)
        const thin = j === 2 ? 6 : 13
        arms += exp(-abs(l.x - root * (1 - down * 0.08) - sway) * thin * 1.5) * smoothstep(3.6 - abs(j - 1.5) * 0.6, 0.2, down)
      }
      arms = arms * smoothstep(0.02, 0.2, down)
      const glow = exp(-dot(l, l) * 0.55) * 0.13 * smoothstep(2.2, 1.3, abs(l.x)) * smoothstep(2, 1.2, l.y)
      const power = (0.5 + 0.6 * v.busy + 0.25 * v.pulse + scare * 0.8) * mix(0.55, 1, k)
      const skin = tone(i % 2 === 0 ? 0.02 : 0.2, 0.75)
      c = vec3(c * (1 - body * 0.35) + skin * power * (body * (0.2 + 0.12 * ribs) + rim * 0.75 + arms * 0.34 + glow))
      c = vec3(c + mix(skin, vec3(1), 0.5) * heart * body * power * 0.55)
    }
  }

  // The prompt box: light lapping round it like the edge of a shallow pool.
  const lap = besideBox(vec2(p.point + sin(vec2(p.point.y, p.point.x) / 21 + vec2(swim, swim * 1.3)) * 2.5))
  const pool = step(0.05, composer.z - composer.x) * step(0, besideBox(p.point))
  const swell = 0.55 + 0.45 * noise(vec2(p.point.x / 60 + swim * 0.3, p.point.y / 40))
  c = vec3(c + tone(-0.03, 0.75) * pool * swell * (exp(-abs(lap - 5) / 3.5) * 0.5 + exp(-max(lap, 0) / 32) * 0.2) * (0.75 + 0.5 * v.busy + 0.3 * v.pulse))

  for (const tap of pointers) {
    if (tap.down > 0.5) {
      const reach = tap.age * 380
      const off = (length(at - tap.at) - reach) / 24
      const fade = max(0, 1 - tap.age * 1.15)
      c = vec3(c + tone(-0.04, 0.6) * exp(-off * off) * fade * fade * mix(0.45, 0.17, tap.over))
    }
  }

  const doze = 1 - 0.4 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.45, 1.7, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, sea] })
