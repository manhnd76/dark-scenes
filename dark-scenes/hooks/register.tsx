import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Activity, SceneId, SceneSettings } from '../types'
import { DEFAULTS, hex, lookOf, PRESETS, SCENES, still } from './look'
import type { SliderPost, SliderProps } from './slider'

const PLUGIN = 'dark-scenes'
const PANE = 'dark-scenes-controls'
const TITLE = 'Nền động'
const REST: Activity = { isBusy: false, tint: 0, pulse: 'none' }

const settings = atom({ plugin: 'dark-scenes', key: 'settings' } as const, DEFAULTS, { shape: 'settings-2' })
const activity = atom({ plugin: 'dark-scenes', key: 'activity' } as const, REST, { shape: 'activity-1' })

type SliderKey = 'hue' | 'sat' | 'light' | 'glass' | 'speed'
const SLIDERS: readonly SliderKey[] = ['hue', 'sat', 'light', 'glass', 'speed']

/** The colour of the work: cool to read, warm to write, far off to run. */
const TINTS: Record<string, number> = {
  Read: -0.4, Grep: -0.4, Glob: -0.4, WebFetch: -0.7, WebSearch: -0.7,
  Edit: 0.5, Write: 0.5, NotebookEdit: 0.5,
  Bash: 1, PowerShell: 1,
}

function clean(stored: unknown): SceneSettings {
  if (typeof stored !== 'object' || stored === null) {
    return DEFAULTS
  }
  const from = stored as Partial<SceneSettings>
  const level = (value: unknown, fallback: number, max = 100) =>
    typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : fallback
  const toneOf = (id: SceneId) => ({
    hue: level(from.tones?.[id]?.hue, DEFAULTS.tones[id].hue, 360),
    sat: level(from.tones?.[id]?.sat, DEFAULTS.tones[id].sat),
  })

  return {
    scene: SCENES.find(one => one.id === from.scene)?.id ?? DEFAULTS.scene,
    tones: {
      space: toneOf('space'), sea: toneOf('sea'), cat: toneOf('cat'),
      ink: toneOf('ink'), clockwork: toneOf('clockwork'), noodle: toneOf('noodle'),
    },
    light: level(from.light, DEFAULTS.light),
    glass: level(from.glass, DEFAULTS.glass),
    speed: level(from.speed, DEFAULTS.speed),
    isMoving: from.isMoving !== false,
  }
}

function valueOf(now: SceneSettings, key: SliderKey): number {
  return key === 'hue' || key === 'sat' ? now.tones[now.scene][key] : now[key]
}

function withValue(now: SceneSettings, key: SliderKey, value: number): SceneSettings {
  return key === 'hue' || key === 'sat'
    ? { ...now, tones: { ...now.tones, [now.scene]: { ...now.tones[now.scene], [key]: value } } }
    : { ...now, [key]: value }
}

function sliderOf(now: SceneSettings, key: SliderKey): SliderProps {
  const { hue, sat } = now.tones[now.scene]
  const along = (count: number, color: (t: number) => string) =>
    Array.from({ length: count }, (_, i) => color(i / (count - 1)))
  const value = valueOf(now, key)

  switch (key) {
    case 'hue':
      return { label: 'Tông màu', value, max: 360, unit: '°', track: along(24, t => hex(t * 360, 75, 55)) }
    case 'sat':
      return { label: 'Độ đậm màu', value, max: 100, unit: '%', track: along(12, t => hex(hue, t * 100, 55)) }
    case 'light':
      return { label: 'Sáng tối', value, max: 100, unit: '%', track: along(12, t => hex(hue, sat * 0.5, 8 + t * 72)) }
    case 'glass':
      return { label: 'Độ mờ khung chữ', value, max: 100, unit: '%', track: along(12, t => hex(hue, sat * 0.3, 62 - t * 48)) }
    case 'speed':
      return { label: 'Tốc độ chuyển động', value, max: 100, unit: '%', track: along(12, t => hex(hue, sat * 0.6, 22 + t * 36)) }
  }
}

async function paint($: EngineInterface, now: SceneSettings): Promise<void> {
  const look = lookOf(now)
  const { sound: _, ...quiet } = look
  const { style: __, ...plain } = quiet

  // A build that refuses the sound or the frames refuses the whole look: try with less.
  for (const one of [look, quiet, plain]) {
    try {
      await $.theme.set(one)

      return
    } catch (error) {
      $.ui.log(String(error))
    }
  }
}

// Only the last of several pulses may end one.
let pulses = 0

async function change($: EngineInterface, fn: (now: SceneSettings) => SceneSettings): Promise<void> {
  await update($, settings, fn)
  const now = await read($, settings)
  await $.store.set('settings', now)
  await paint($, now)
}

async function pulse($: EngineInterface, kind: 'done' | 'error'): Promise<void> {
  const mine = ++pulses
  await update($, activity, now => ({ ...now, pulse: kind }))
  $.clock.after(kind === 'done' ? 1400 : 2600, () => {
    if (mine === pulses) {
      void update($, activity, now => ({ ...now, pulse: 'none' as const }))
    }
  })
}

// The desktop wallpaper that goes with this mod listens on this computer; it is told
// only whether Claude is at work and the kind of tool, never what is said or done.
const DESKTOP = 'http://localhost:47613/'
const me = `claude-${Math.random().toString(36).slice(2)}`
let told = { isBusy: false, tint: 0 }

async function tell($: EngineInterface, now: { isBusy: boolean; tint: number }, pulse: 'none' | 'done' | 'error' = 'none', isBye = false): Promise<void> {
  told = now
  try {
    await $.http.fetch(DESKTOP, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-dark-scenes': '1' },
      body: JSON.stringify({ id: me, busy: now.isBusy, tint: now.tint, pulse, bye: isBye }),
      timeoutMs: 1500,
    })
  } catch {
    // The wallpaper is not running: nothing to tell.
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await $.command.register({ name: 'scene', description: 'Mở bảng chỉnh nền động: đổi cảnh, màu, sáng tối' })
    const stored = await $.store.get('settings')
    const now = clean(stored)
    await update($, settings, () => now)
    await update($, activity, () => REST)
    await paint($, now)
    // Said again while the work lasts, so that a session that dies is not taken for a busy one.
    $.clock.every(20_000, () => {
      if (told.isBusy) {
        void tell($, told)
      }
    })

    if (stored === undefined) {
      await $.store.set('settings', now)
      void $.ui.open({ id: PANE, title: TITLE })
    }

    return next(e)
  })

  on('command.run', { command: 'scene' }, async $ => {
    await $.ui.open({ id: PANE, title: TITLE })

    return { text: 'Đã mở bảng chỉnh nền động.' }
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, activity, now => ({ ...now, isBusy: true, tint: 0 }))
      void tell($, { isBusy: true, tint: 0 })
    }

    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const tint = TINTS[e.tool] ?? 0.25
    await update($, activity, now => ({ ...now, tint }))

    if (told.isBusy && told.tint !== tint) {
      void tell($, { isBusy: true, tint })
    }

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, activity, now => ({ ...now, isBusy: false, tint: 0 }))
      void tell($, { isBusy: false, tint: 0 }, e.reason === 'aborted' ? 'none' : e.reason === 'answer' ? 'done' : 'error')

      if (e.reason !== 'aborted') {
        await pulse($, e.reason === 'answer' ? 'done' : 'error')
      }
    }

    return next(e)
  })

  on('session.end', async ($, e, next) => {
    await tell($, { isBusy: false, tint: 0 }, 'none', true)

    return next(e)
  })

  on('ui.message', async ($, e, next) => {
    const key = SLIDERS.find(one => one === e.element)
    const post = e.data as Partial<SliderPost> | null

    if (key === undefined || typeof post?.value !== 'number') {
      return next(e)
    }
    const value = post.value

    // While it is dragged only the scene follows; the app's own colours are set on release.
    if (post.isDone === true) {
      await change($, now => withValue(now, key, value))
    } else {
      await update($, settings, now => withValue(now, key, value))
    }

    return {}
  })

  on('ui.render', { component: 'Backdrop' }, async ($, e, next) => {
    if ((e.surface !== 'desktop' && e.surface !== 'mobile') || e.props.plugin !== PLUGIN) {
      return next(e)
    }
    const { Shader, Svg } = $.ui.resolve(e)
    const now = await read($, settings)
    const work = await read($, activity)
    const tone = now.tones[now.scene]
    const values = {
      hue: tone.hue / 360,
      sat: tone.sat / 100,
      light: now.light / 100,
      speed: now.isMoving ? now.speed / 100 : 0,
      busy: work.isBusy ? 1 : 0,
      tint: work.tint,
      pulse: work.pulse === 'done' ? 1 : 0,
      error: work.pulse === 'error' ? 1 : 0,
    }
    const name = SCENES.find(one => one.id === e.props.scene)?.name ?? TITLE

    // Each module path has to be written out: the engine reads it off the source.
    switch (e.props.scene) {
      case 'sea':
        return <Shader module="./sea.ts" values={values}><Svg source={still('sea', tone)} alt={name} /></Shader>
      case 'cat':
        return <Shader module="./cat.ts" values={values}><Svg source={still('cat', tone)} alt={name} /></Shader>
      case 'ink':
        return <Shader module="./ink.ts" values={values}><Svg source={still('ink', tone)} alt={name} /></Shader>
      case 'clockwork':
        return <Shader module="./clockwork.ts" values={values}><Svg source={still('clockwork', tone)} alt={name} /></Shader>
      case 'noodle':
        return <Shader module="./noodle.ts" values={values}><Svg source={still('noodle', tone)} alt={name} /></Shader>
      default:
        return <Shader module="./space.ts" values={values}><Svg source={still('space', tone)} alt={name} /></Shader>
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const now = await read($, settings)
    const { Box, Text, Button } = $.ui.resolve(e)
    const drawn = e.surface === 'desktop' || e.surface === 'terminal' ? $.ui.resolve(e) : undefined
    const Client = drawn !== undefined && 'Client' in drawn ? drawn.Client : undefined

    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column" gap="xs">
          <Text weight="semibold">Cảnh</Text>
          <Box flexDirection="row" flexWrap="wrap" gap="xs">
            {SCENES.map(one => (
              <Button
                key={`scene-${one.id}`}
                label={one.name}
                variant={one.id === now.scene ? 'primary' : 'secondary'}
                onPress={() => change($, was => ({ ...was, scene: one.id }))}
              />
            ))}
          </Box>
        </Box>
        <Box flexDirection="column" gap="xs">
          <Text weight="semibold">Bộ màu</Text>
          <Box flexDirection="row" flexWrap="wrap" gap="xs">
            {PRESETS.map(one => (
              <Button
                key={`tone-${one.id}`}
                label={one.name}
                onPress={() => change($, was => ({ ...was, tones: { ...was.tones, [was.scene]: one.tone } }))}
              />
            ))}
          </Box>
        </Box>
        {SLIDERS.map(key => {
          const slider = sliderOf(now, key)

          return Client !== undefined ? (
            <Client key={key} module="./slider.tsx" props={slider} width="100%" height={2} />
          ) : (
            <Box flexDirection="row" justifyContent="space-between" alignItems="center">
              <Text>{`${slider.label}: ${slider.value}${slider.unit}`}</Text>
              <Box flexDirection="row" gap="xs">
                {[-1, 1].map(way => (
                  <Button
                    key={`${key}-${way < 0 ? 'less' : 'more'}`}
                    label={way < 0 ? '−' : '+'}
                    onPress={() =>
                      change($, was =>
                        withValue(was, key, Math.min(slider.max, Math.max(0, valueOf(was, key) + (way * slider.max) / 10))),
                      )
                    }
                  />
                ))}
              </Box>
            </Box>
          )
        })}
        <Box flexDirection="row" flexWrap="wrap" gap="xs">
          <Button
            key="motion"
            label={now.isMoving ? 'Dừng chuyển động' : 'Bật chuyển động'}
            onPress={() => change($, was => ({ ...was, isMoving: !was.isMoving }))}
          />
          <Button key="reset" label="Về mặc định" onPress={() => change($, was => ({ ...DEFAULTS, scene: was.scene }))} />
        </Box>
        <Text dimColor size="footnote">
          Di chuột và click lên nền để tương tác. Mở lại bảng này bằng lệnh /scene.
        </Text>
      </Box>
    )
  })
}
