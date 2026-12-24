import { expect, mock, test } from 'claude-code/testing'

import { lookOf, DEFAULTS, still } from '../hooks/look'

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as const
const PANE = {
  plugin: 'dark-scenes',
  component: 'Pane',
  requestId: 'dark-scenes-controls',
  props: {
    title: 'Nền động', isFocused: false, bodyColumns: 40, placement: 'dock',
    scroll: { offset: 0, bodyRows: 40 }, view: {},
  },
} as const

test('a scene is set, switched, coloured and kept', async ($, on) => {
  const looks: unknown[] = []
  const opened: string[] = []
  mock.store(on)
  mock.clock(on)
  on('command.register', () => ({ value: { command: 'scene' } }))
  on('ui.open', (_, e) => {
    opened.push(e.id)

    return { value: { isPlaced: true as const } }
  })
  on('theme.set', (_, e) => {
    looks.push(e.backdrop)

    return { value: { isDrawn: true as const, requestId: 'x' } }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start(START)
  expect(opened).toEqual(['dark-scenes-controls'])
  expect((looks.at(-1) as { scene: string }).scene).toBe('space')

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await ui.press({ key: 'scene-cat' })
  expect((looks.at(-1) as { scene: string }).scene).toBe('cat')

  const before = looks.length
  await ui.pointer({ type: 'down', x: 0, y: 1, button: 'left', in: 'light' })
  expect(looks.length).toBe(before)
  await ui.pointer({ type: 'up', x: 0, y: 1, button: 'left', in: 'light' })
  expect(looks.length).toBe(before + 1)
  await ui.unmount()

  // A second session finds the scene again and does not open the pane by itself.
  await $.session.start(START)
  expect((looks.at(-1) as { scene: string }).scene).toBe('cat')
  expect(opened.length).toBe(1)
})

test('the pane draws where there are no sliders', async $ => {
  for (const surface of ['terminal', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...PANE, surface })
    expect(await ui.find({ key: 'scene-sea' })).toBeDefined()
    await ui.unmount()
  }
})

test('the backdrop knows work from rest', async ($, on) => {
  mock.clock(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }))
  const scene = { plugin: 'dark-scenes', component: 'Backdrop', requestId: 'b', surface: 'desktop' } as const

  for (const id of ['space', 'sea', 'cat', 'ink', 'clockwork', 'noodle']) {
    const ui = await $.ui.mount({ ...scene, props: { scene: id, plugin: 'dark-scenes', glass: false } })
    const values = async () => (await ui.find({ type: 'Shader' }))?.props.values as Record<string, number>
    expect((await values()).busy).toBe(0)
    await $.turn.start({ text: 'hi', turnId: 't' })
    expect((await values()).busy).toBe(1)
    await $.tool.call({ tool: 'Bash', command: 'ls' })
    expect((await values()).tint).toBe(1)
    await $.turn.complete({ turnId: 't', reason: 'aborted' } as never)
    expect((await values()).busy).toBe(0)
    await ui.unmount()
  }
})

test('the desktop wallpaper is told of work, and never of words', async ($, on) => {
  const sent: Record<string, unknown>[] = []
  mock.clock(on)
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('tool.call', () => ({ result: {} }))
  on('http.fetch', (_, e) => {
    expect(e.url).toBe('http://localhost:47613/')
    sent.push(JSON.parse(String(e.init?.body)) as Record<string, unknown>)

    return { value: { status: 204, ok: true, headers: {}, text: '' } }
  })

  await $.turn.start({ text: 'a secret', turnId: 't' })
  await $.tool.call({ tool: 'Bash', command: 'ls' })
  await $.turn.complete({ turnId: 't', reason: 'answer' } as never)
  expect(sent.map(one => [one.busy, one.tint, one.pulse])).toEqual([[true, 0, 'none'], [true, 1, 'none'], [false, 0, 'done']])
  expect(Object.keys(sent[0] ?? {}).sort()).toEqual(['busy', 'bye', 'id', 'pulse', 'tint'])
})

test('looks and stills are whole', () => {
  for (const scene of ['space', 'sea', 'cat', 'ink', 'clockwork', 'noodle'] as const) {
    expect(lookOf({ ...DEFAULTS, scene }).colors).toBeDefined()
    expect(still(scene, { hue: 10, sat: 50 }).endsWith('</svg>')).toBe(true)
  }
})

test('a look that is refused is set again with less', async ($, on) => {
  const tried: string[][] = []
  mock.store(on)
  mock.clock(on)
  on('command.register', () => ({ value: { command: 'scene' } }))
  on('ui.open', () => ({ value: { isPlaced: true as const } }))
  on('ui.log', () => ({ value: undefined }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('theme.set', (_, e) => {
    tried.push(Object.keys(e))
    if (e.sound !== undefined) {
      throw new Error('no sound here')
    }

    return { value: { isDrawn: true as const, requestId: 'x' } }
  })

  await $.session.start(START)
  expect(tried.at(-1)?.includes('style')).toBe(true)
  expect(tried.at(-1)?.includes('sound')).toBe(false)
})
