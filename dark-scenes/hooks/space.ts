import {
  PI, abs, atan, buffer, clamp, composer, cos, dot, dt, exp, floor, fract, length, log, max, min, mix,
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
const clock: Buffer = buffer({ size: [2, 1], float: 32, filter: 'nearest' }, p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  let rest = a.z + dt
  let seen = 0
  let aim = vec2(b.xy)
  for (const q of pointers) {
    if (q.down > 0.5) {
      rest = 0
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
  return p.cell.x < 0.5 ? vec4(drift, spin, rest, 1) : vec4(at, mix(b.z, seen, 1 - exp(-dt * 3)), 1)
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

function stars(p: vec2, cell: number, rare: number, drift: number): number {
  const g = vec2(p / cell)
  const id = vec2(floor(g))
  const h = hash(id)
  const at = vec2(0.2 + 0.6 * hash(vec2(id.x + 31, id.y + 7)), 0.2 + 0.6 * hash(vec2(id.x + 5, id.y + 53)))
  const d = length(fract(g) - at) * cell
  const beat = 0.75 + 0.25 * sin(drift * (0.5 + h) + h * 40)
  return h > rare ? exp(-d * d * 0.7) * beat * (0.35 + (h - rare) / (1 - rare)) : 0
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

const sky = picture(p => {
  const a = clock.at(vec2(0, 0))
  const b = clock.at(vec2(1, 0))
  const drift = a.x
  const spin = a.y
  const unit = min(size.x, size.y)
  const s = seat()
  const gap = s.w - s.y
  const rs = clamp(gap * 0.165, unit * 0.04, unit * 0.075)
  const hole = vec2(min(s.y + gap * 0.5, size.x - rs * 1.5), size.y * 0.66)
  const d = vec2(p.point - hole)
  const r = max(length(d), 1)

  // Light bends round the hole, and the dust leans toward the pointer.
  const mouse = vec2(b.xy * size)
  const lean = vec2(mouse - p.point)
  const near = b.z * exp(-dot(lean, lean) / 26000)
  const q = vec2(p.point - d * min(1.6 * rs * rs / (r * r), 1.5) - lean * near * 0.3)

  // Clouds.
  const n = vec2(q / unit * 2.2 + vec2(drift * 0.012, drift * 0.004))
  const warp = noise(vec2(n * 1.3 + 4))
  const cloud = noise(vec2(n + warp * 1.4)) * 0.66 + noise(vec2(n * 2.3 + warp)) * 0.34
  const veil = smoothstep(0.38, 0.86, cloud)
  let c = vec3(tone(0, 0.8) * 0.018 + 0.004)
  c = vec3(c + tone(0.02, 0.85) * veil * 0.2 + tone(-0.07, 0.95) * veil * warp * warp * 0.2)

  // Stars.
  const far = stars(vec2(q + vec2(drift * 1.2, 0)), 26, 0.72, drift)
  const close = stars(vec2(q + vec2(drift * 2.6, 9)), 74, 0.7, drift + 9)
  c = vec3(c + mix(vec3(1), tone(0.02, 1), 0.35) * (far * 0.55 + close * 1.1))

  // The disk, seen nearly edge on, with its far side lifted over the hole.
  const tilt = 0.16
  const flat = vec2(d.x * cos(tilt) + d.y * sin(tilt), d.y * cos(tilt) - d.x * sin(tilt))
  const e = vec2(flat.x, flat.y / 0.2)
  const er = max(length(e), 1)
  const turned = atan(e.y, e.x) + spin + log(er / rs) * 1.8
  const grain = noise(vec2(vec2(cos(turned), sin(turned)) * (er / rs) * 1.7 + 20))
  const band = smoothstep(1.45, 2.1, er / rs) * smoothstep(4.6, 2.2, er / rs)
  const side = 1 - 0.45 * flat.x / er
  const power = (0.95 + 0.85 * v.busy) * (1 + 0.35 * v.pulse)
  const disk = band * (0.3 + 0.9 * grain) * side * power
  const halo = exp(-abs(r / rs - 1.32) * 7) * (0.55 + 0.45 * noise(vec2(d / rs * 1.4 + spin))) * power
  const inside = smoothstep(1.06, 0.98, r / rs)
  const front = smoothstep(0.02, -0.05, flat.y / rs)
  const hot = vec3(mix(tone(0.02, 0.9), vec3(1, 0.95, 0.88), 0.45))
  c = vec3(c * (1 - inside))
  c = vec3(c + hot * (halo * 0.7 + disk * mix(1 - inside, 1, front)))
  c = vec3(c + tone(0.03, 0.9) * exp(-r / rs * 0.62) * 0.3 * power * (1 - inside))

  // Dust lit by the pointer.
  const lit = wake.sample(p.uv).x
  const dust = stars(vec2(q + vec2(drift * 4, drift * 2)), 13, 0.45, drift * 2)
  c = vec3(c + tone(-0.03, 0.75) * lit * (0.2 + dust * 2.6))

  // The prompt box: a thin orbit with a comet running round it.
  const box = besideBox(p.point)
  const turn = atan((p.point.y / size.y - (composer.y + composer.w) * 0.5) / max(composer.w - composer.y, 0.02) * 2, (p.point.x / size.x - (composer.x + composer.z) * 0.5) / max(composer.z - composer.x, 0.05) * 2)
  const lapse = fract(turn / (2 * PI) + spin * 0.09)
  const chase = lapse * smoothstep(1, 0.93, lapse)
  const orbit = step(0.05, composer.z - composer.x) * step(0, box)
  c = vec3(c + tone(0.01, 0.8) * orbit * (exp(-box / 7) * (0.22 + chase * chase * chase * 1.1) + exp(-box / 34) * (0.06 + chase * chase * 0.16)) * power)

  for (const press of pointers) {
    if (press.down > 0.5) {
      const reach = press.age * 420
      const off = (length(p.point - press.at) - reach) / 20
      const fade = max(0, 1 - press.age * 1.15)
      c = vec3(c + tone(0.01, 0.7) * exp(-off * off) * fade * fade * mix(0.55, 0.2, press.over))
    }
  }

  const doze = 1 - 0.4 * smoothstep(50, 170, a.z)
  c = vec3(c * mix(0.45, 1.7, v.light) * doze)
  return vec4(vec3(c / (1 + c * 0.35)), 1)
})

export default shader({ fps: 30, passes: [clock, wake, sky] })
