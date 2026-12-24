// Draws one scene over one screen. Everything it knows comes in messages from the app.
const canvas = document.getElementById('c')
const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
gl.getExtension('EXT_color_buffer_float')
gl.getExtension('OES_texture_float_linear')
const NAMES = ['hue', 'sat', 'light', 'speed', 'busy', 'tint', 'pulse', 'error']
const FRAME = 1000 / 30
// Scenes are laid out on a page this many points high, whatever the screen.
const PAGE = 760

const HEAD = `#version 300 es
precision highp float;
struct Pointer{vec4 where;vec2 at;vec2 was;float age;float down;float over;float gone;};
struct P{vec2 uv;vec2 point;vec2 cell;vec2 pixel;float px;};
uniform float ${NAMES.map(n => 'v_' + n).join(',')},u_dt,u_time;uniform bool u_first;
uniform vec2 u_size,u_res,u_hands;uniform vec4 u_comp;uniform int u_n;uniform Pointer u_p[5];
uniform sampler2D t_clock,t_wake;out vec4 O;const float PI=3.14159265;
float ss(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
`
const VERTEX = '#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID&1,gl_VertexID>>1)*4.-1.;gl_Position=vec4(p,0,1);}'

const want = { hue: 0.6, sat: 0.8, light: 0.5, speed: 0.5, busy: 0, tint: 0, pulse: 0, error: 0 }
const now = { ...want }
let scene = null, programs = null, buffers = null
let running = true, first = true, time = 0, last = 0, floorAt = 60
let mouse = null, presses = []

function post(message) { window.chrome?.webview?.postMessage(message) }

function compile(kind, source) {
  const shader = gl.createShader(kind)
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader))
  return shader
}

// The desktop layer shows this one colour, #0d0b0c, as a hole: go one step beside it.
const HOLE = 'O.a=1.;if(floor(O.rgb*255.+.5)==vec3(13.,11.,12.))O.b=13./255.;'

function program(source, body, isPicture) {
  const id = gl.createProgram()
  gl.attachShader(id, compile(gl.VERTEX_SHADER, VERTEX))
  gl.attachShader(id, compile(gl.FRAGMENT_SHADER, `${HEAD}${source.fns}
vec4 run(P p)${body}
void main(){P p;p.pixel=gl_FragCoord.xy;p.uv=p.pixel/u_res;p.point=p.uv*u_size;p.cell=floor(p.pixel);p.px=1.;O=run(p);${isPicture ? HOLE : ''}}`))
  gl.linkProgram(id)
  if (!gl.getProgramParameter(id, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(id))
  const at = {}
  return { id, at: name => (name in at ? at[name] : (at[name] = gl.getUniformLocation(id, name))) }
}

function pair(w, h, inner, filter) {
  return [0, 1].map(() => {
    const texture = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texImage2D(gl.TEXTURE_2D, 0, inner, w, h, 0, gl.RGBA, gl.FLOAT, null)
    for (const [k, v] of [[gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v)
    const frame = gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT)
    return { texture, frame, w, h }
  })
}

function reset() {
  for (const one of buffers ? [...buffers.clock, ...buffers.wake] : []) { gl.deleteTexture(one.texture); gl.deleteFramebuffer(one.frame) }
  buffers = { clock: pair(3, 1, gl.RGBA32F, gl.NEAREST), wake: pair(Math.max(1, canvas.width >> 2), Math.max(1, canvas.height >> 2), gl.RGBA16F, gl.LINEAR) }
  first = true
}

function resize() {
  const w = Math.round(innerWidth * devicePixelRatio), h = Math.round(innerHeight * devicePixelRatio)
  if (w < 1 || h < 1 || (w === canvas.width && h === canvas.height && buffers)) return
  canvas.width = w
  canvas.height = h
  reset()
}

function choose(id) {
  if (id === scene || !SCENES.shaders[id]) return
  const source = SCENES.shaders[id]
  const made = {}
  for (const name of ['clock', 'wake', 'picture']) made[name] = program(source, source.pass[name], name === 'picture')
  for (const old of Object.values(programs ?? {})) gl.deleteProgram(old.id)
  programs = made
  scene = id
  reset()
}

function pass(name, target, w, h, dt) {
  const one = programs[name]
  const scale = PAGE / canvas.height
  const size = [canvas.width * scale, PAGE]
  gl.useProgram(one.id)
  for (const key of NAMES) gl.uniform1f(one.at('v_' + key), now[key])
  gl.uniform1f(one.at('u_dt'), dt)
  gl.uniform1f(one.at('u_time'), time)
  gl.uniform1i(one.at('u_first'), first ? 1 : 0)
  gl.uniform2f(one.at('u_size'), ...size)
  gl.uniform2f(one.at('u_res'), w, h)
  const clock = new Date(), minutes = clock.getMinutes() + clock.getSeconds() / 60
  gl.uniform2f(one.at('u_hands'), minutes / 60, ((clock.getHours() % 12) + minutes / 60) / 12)
  // No prompt box: only the height of the ground, just over the taskbar.
  const ground = (floorAt * devicePixelRatio) / canvas.height
  gl.uniform4f(one.at('u_comp'), 0, ground, 0, ground)
  const points = [...(mouse ? [mouse] : []), ...presses].slice(0, 5)
  gl.uniform1i(one.at('u_n'), points.length)
  points.forEach((q, i) => {
    const at = `u_p[${i}].`
    gl.uniform4f(one.at(at + 'where'), q.x, q.y, q.x, q.y)
    gl.uniform2f(one.at(at + 'at'), q.x * size[0], q.y * size[1])
    gl.uniform2f(one.at(at + 'was'), (q.wx ?? q.x) * size[0], (q.wy ?? q.y) * size[1])
    gl.uniform1f(one.at(at + 'age'), q.age)
    gl.uniform1f(one.at(at + 'down'), q.down)
    gl.uniform1f(one.at(at + 'over'), 0)
    gl.uniform1f(one.at(at + 'gone'), 0)
  })
  ;['clock', 'wake'].forEach((key, i) => {
    gl.activeTexture(gl.TEXTURE0 + i)
    gl.bindTexture(gl.TEXTURE_2D, buffers[key][0].texture)
    gl.uniform1i(one.at('t_' + key), i)
  })
  gl.bindFramebuffer(gl.FRAMEBUFFER, target)
  gl.viewport(0, 0, w, h)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
}

function draw(dt) {
  for (const key of NAMES) {
    // Colours and light answer the sliders at once; work comes and goes softly.
    const ease = key === 'pulse' || key === 'error' ? 9 : key === 'busy' || key === 'tint' ? 4 : 14
    now[key] += (want[key] - now[key]) * (1 - Math.exp(-dt * ease))
    if (Math.abs(want[key] - now[key]) < 0.002) now[key] = want[key]
  }
  for (const name of ['clock', 'wake']) {
    const to = buffers[name][1]
    pass(name, to.frame, to.w, to.h, dt)
    buffers[name].reverse()
  }
  pass('picture', null, canvas.width, canvas.height, dt)
  first = false
  time += dt
  if (mouse) { mouse.wx = mouse.x; mouse.wy = mouse.y }
  for (const q of presses) q.age += dt
  presses = presses.filter(q => q.age < 1.2)
}

let frames = 0, since = 0, waiting = 0
function loop(t) {
  waiting = 0
  if (!running) return
  waiting = requestAnimationFrame(loop)
  if (t - last < FRAME - 4) return
  const dt = Math.min(0.05, (t - last) / 1000)
  last = t
  if (scene) { resize(); draw(dt) }
  frames++
  if (t - since > 5000) {
    if (since) post({ t: 'fps', fps: Math.round((frames * 10000) / (t - since)) / 10 })
    since = t
    frames = 0
  }
}
function run(on) {
  running = on
  since = 0
  frames = 0
  if (on && !waiting) waiting = requestAnimationFrame(loop)
}

function take(m) {
  if (m.t === 'look') {
    Object.assign(want, { hue: m.hue / 360, sat: m.sat / 100, light: m.light / 100, speed: m.moving ? m.speed / 100 : 0 })
    floorAt = m.floor
    const changed = m.scene !== scene
    choose(m.scene)
    if (changed) Object.assign(now, want)
    Clock.look(m)
  } else if (m.t === 'work') {
    Object.assign(want, { busy: m.busy, tint: m.tint, pulse: m.pulse, error: m.error })
  } else if (m.t === 'mouse') {
    if (!m.on) mouse = null
    else if (mouse) { mouse.x = m.x; mouse.y = 1 - m.y }
    else mouse = { x: m.x, y: 1 - m.y, age: 0, down: 0 }
  } else if (m.t === 'click') {
    presses.unshift({ x: m.x, y: 1 - m.y, age: 0, down: 1 })
    presses.length = Math.min(presses.length, 4)
  } else if (m.t === 'run') {
    run(m.on)
  }
}

window.chrome?.webview?.addEventListener('message', e => {
  try { take(e.data) } catch (error) { post({ t: 'error', text: String(error) }) }
})
canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); setTimeout(() => location.reload(), 1000) })
resize()
run(true)
post({ t: 'ready' })
