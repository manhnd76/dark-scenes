import type { ThemeSetArgs, ThemeSound, ThemeStyle } from 'claude-code'

import type { SceneId, SceneSettings, Tone } from '../types'
import { makeColors } from './make-colors.js'

export const SCENES: { id: SceneId; name: string }[] = [
  { id: 'space', name: 'Vũ trụ' },
  { id: 'sea', name: 'Biển đêm' },
  { id: 'cat', name: 'Mèo neon' },
  { id: 'ink', name: 'Thủy mặc' },
  { id: 'clockwork', name: 'Đồng hồ' },
  { id: 'noodle', name: 'Tiệm mì' },
]

export const DEFAULTS: SceneSettings = {
  scene: 'space',
  tones: {
    space: { hue: 225, sat: 80 }, sea: { hue: 195, sat: 80 }, cat: { hue: 180, sat: 85 },
    ink: { hue: 40, sat: 30 }, clockwork: { hue: 36, sat: 75 }, noodle: { hue: 16, sat: 85 },
  },
  light: 50,
  glass: 62,
  speed: 50,
  isMoving: true,
}

export const PRESETS: { id: string; name: string; tone: Tone }[] = [
  { id: 'ice', name: 'Băng', tone: { hue: 200, sat: 70 } },
  { id: 'violet', name: 'Tím', tone: { hue: 265, sat: 80 } },
  { id: 'pink', name: 'Hồng', tone: { hue: 325, sat: 85 } },
  { id: 'ember', name: 'Lửa', tone: { hue: 22, sat: 90 } },
  { id: 'gold', name: 'Vàng', tone: { hue: 42, sat: 80 } },
  { id: 'jade', name: 'Ngọc', tone: { hue: 155, sat: 70 } },
  { id: 'gray', name: 'Xám', tone: { hue: 220, sat: 8 } },
]

/** Hue in degrees, saturation and lightness 0 to 100. */
export function hex(hue: number, sat: number, light: number): `#${string}` {
  const s = Math.min(100, Math.max(0, sat)) / 100
  const l = Math.min(100, Math.max(0, light)) / 100
  const part = (n: number) => {
    const k = (n + (((hue % 360) + 360) % 360) / 30) % 12
    const c = l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))

    return Math.round(c * 255)
      .toString(16)
      .padStart(2, '0')
  }

  return `#${part(0)}${part(8)}${part(4)}`
}

/** The app's own colours for one tone: always dark, from near black to dusk. */
export function palette({ hue, sat }: Tone, light: number) {
  const base = 3.5 + light * 0.075
  const tint = sat * 0.32

  return makeColors({
    label: 'Dark scenes',
    only: 'dark',
    roles: {
      accent: hex(hue, 35 + sat * 0.5, 64),
      danger: '#e5645a',
      success: '#5fb98a',
      warning: '#d9a441',
      pro: hex(hue + 60, 30 + sat * 0.4, 68),
    },
    dark: {
      gray: {
        anchors: {
          'surface-0': hex(hue, tint, base),
          'surface-1': hex(hue, tint, base + 2),
          'surface-2': hex(hue, tint, base + 3.6),
          'surface-3': hex(hue, tint, base + 5),
          'text-primary': hex(hue, sat * 0.25, 94),
          'text-secondary': hex(hue, sat * 0.18, 82),
          'text-muted': hex(hue, sat * 0.14, 71),
        },
      },
    },
  })
}

// Quiet, and silent until the person turns the theme's sound on in the app.
const SOUNDS: Record<SceneId, ThemeSound> = {
  space: {
    ambience: {
      layers: [
        { wave: 'brown', drone: true, gain: 0.16 },
        { wave: 'sine', notes: ['A1', 'E2'], drone: true, gain: 0.1 },
      ],
    },
    cues: { click: { layers: [{ wave: 'bell', notes: ['A3', 'E4', 'A4'], gain: 0.12 }] } },
  },
  sea: {
    ambience: { layers: [{ wave: 'brown', drone: true, gain: 0.28 }] },
    cues: { click: { layers: [{ wave: 'sine', notes: ['D4', 'F4', 'A4'], glide: 5, gain: 0.12 }] } },
  },
  cat: {
    ambience: {
      layers: [
        { wave: 'pink', drone: true, gain: 0.1 },
        { wave: 'crackle', drone: true, gain: 0.14 },
      ],
    },
    cues: { click: { layers: [{ wave: 'triangle', notes: ['E5', 'G5'], glide: -4, gain: 0.1 }] } },
  },
  ink: {
    ambience: { layers: [{ wave: 'pink', drone: true, gain: 0.12 }] },
    cues: { click: { layers: [{ wave: 'triangle', notes: ['D4', 'G4', 'A4'], glide: -2, gain: 0.12 }] } },
  },
  clockwork: {
    ambience: { layers: [{ wave: 'brown', drone: true, gain: 0.14 }] },
    cues: { click: { layers: [{ wave: 'bell', notes: ['E5', 'B5'], gain: 0.09 }] } },
  },
  noodle: {
    ambience: {
      layers: [
        { wave: 'pink', drone: true, gain: 0.16 },
        { wave: 'crackle', drone: true, gain: 0.08 },
      ],
    },
    cues: { click: { layers: [{ wave: 'bell', notes: ['G4', 'C5'], gain: 0.1 }] } },
  },
}

/** The conversation's own frames, cut to suit each scene. */
export function framesOf(scene: SceneId, { hue, sat }: Tone, light: number): ThemeStyle {
  const base = 6 + light * 0.075
  const ink = hex(hue, sat * 0.25, 94)
  const paper = hex(hue, sat * 0.4, base)
  const raised = hex(hue, sat * 0.55, base + 6)
  const line = hex(hue, sat * 0.6, 30)
  const lit = hex(hue, 35 + sat * 0.5, 62)
  const words = { color: ink, paddingX: 18, paddingY: 14 }

  if (scene === 'space') {
    // A smooth capsule under a faint star glow.
    return {
      UserMessage: {
        ...words,
        backgroundColor: raised,
        fill: { gradient: { angle: 120, stops: [raised, hex(hue + 28, sat * 0.6, base + 9)] } },
        radius: 22,
        borderColor: lit,
        shadow: { blur: 22, color: `${lit}66` },
      },
      AssistantMessage: { ...words, backgroundColor: paper, radius: 18, borderColor: line, shadow: { blur: 14, color: `${lit}26` } },
      ToolUse: { color: hex(hue, sat * 0.2, 80), backgroundColor: paper, radius: 12, paddingX: 10, paddingY: 4 },
    }
  }

  if (scene === 'sea') {
    // Drops of water: round, with one corner drawn to a point, lighter at the top.
    return {
      UserMessage: {
        ...words,
        backgroundColor: raised,
        fill: { gradient: { angle: 180, stops: [hex(hue - 8, sat * 0.6, base + 12), raised] } },
        radius: [26, 26, 4, 26],
        borderColor: lit,
        shadow: { y: 4, blur: 20, color: `${lit}4d` },
      },
      AssistantMessage: {
        ...words,
        backgroundColor: paper,
        fill: { gradient: { angle: 180, stops: [hex(hue, sat * 0.45, base + 4), paper] } },
        radius: [4, 26, 26, 26],
        borderColor: line,
      },
      ToolUse: { color: hex(hue, sat * 0.2, 80), backgroundColor: paper, radius: 16, paddingX: 12, paddingY: 4 },
    }
  }

  if (scene === 'ink') {
    // The person's words in a brushed frame with a red seal; the replies on a hanging scroll.
    const wash = hex(hue, sat * 0.3, 70)
    const brush = 'M7 5C30 2 62 6 90 3L93 7C91 34 95 64 92 90L88 93C62 90 34 95 6 92L3 88C6 62 1 32 4 8Z'

    return {
      UserMessage: {
        ...words,
        paddingX: 22,
        fill: {
          vector: {
            viewBox: 96,
            slice: 24,
            paths: [
              { d: brush, color: raised },
              { d: brush, strokeWidth: 2.5, color: wash },
              { d: 'M6 9C32 5 60 9 88 6M90 12C88 36 92 62 89 87', strokeWidth: 0.8, color: wash },
              { d: 'M79 79H91V91H79Z', color: '#c03a28' },
              { d: 'M81.5 84V88.5H88.5V84M85 81.5V88.5', strokeWidth: 1.1, color: '#f4e6d8' },
            ],
          },
        },
        backgroundColor: raised,
      },
      AssistantMessage: {
        ...words,
        paddingX: 22,
        paddingY: 18,
        fill: {
          vector: {
            viewBox: 96,
            slice: 20,
            paths: [
              { d: 'M6 5H90V91H6Z', color: paper },
              { d: 'M9 10V86M87 10V86', strokeWidth: 0.8, color: line },
              { d: 'M5 3.5H91V8H5ZM5 88H91V92.5H5Z', color: line },
              { d: 'M0 2.5H5V9H0ZM91 2.5H96V9H91ZM0 87H5V93.5H0ZM91 87H96V93.5H91Z', color: wash },
            ],
          },
        },
        backgroundColor: paper,
      },
      ToolUse: { color: hex(hue, sat * 0.2, 80), backgroundColor: paper, borderColor: line, radius: [2, 10, 2, 10], paddingX: 12, paddingY: 4 },
    }
  }

  if (scene === 'clockwork') {
    // Brass plates: scooped corners and rivets for the person, a screwed-down panel for the replies.
    const dim = hex(hue, 25 + sat * 0.4, 42)
    const plate = 'M15 2H81A13 13 0 0 0 94 15V81A13 13 0 0 0 81 94H15A13 13 0 0 0 2 81V15A13 13 0 0 0 15 2Z'
    const dot = (x: number, y: number, r: number) => `M${x - r} ${y}A${r} ${r} 0 1 0 ${x + r} ${y}A${r} ${r} 0 1 0 ${x - r} ${y}Z`

    return {
      UserMessage: {
        ...words,
        paddingX: 24,
        paddingY: 16,
        fill: {
          vector: {
            viewBox: 96,
            slice: 22,
            paths: [
              { d: plate, color: raised },
              { d: plate, strokeWidth: 2.5, color: lit },
              { d: 'M19 6.5H77A15 15 0 0 0 89.5 19V77A15 15 0 0 0 77 89.5H19A15 15 0 0 0 6.5 77V19A15 15 0 0 0 19 6.5Z', strokeWidth: 0.8, color: dim },
              { d: dot(4.5, 4.5, 3) + dot(91.5, 4.5, 3) + dot(4.5, 91.5, 3) + dot(91.5, 91.5, 3), color: lit },
            ],
          },
        },
        backgroundColor: raised,
      },
      AssistantMessage: {
        ...words,
        paddingX: 24,
        paddingY: 18,
        fill: {
          vector: {
            viewBox: 96,
            slice: 20,
            paths: [
              { d: 'M5 1H91L95 5V91L91 95H5L1 91V5Z', color: paper },
              { d: 'M5 1H91L95 5V91L91 95H5L1 91V5Z', strokeWidth: 1.2, color: dim },
              { d: dot(9, 9, 3.6) + dot(87, 9, 3.6) + dot(9, 87, 3.6) + dot(87, 87, 3.6), color: dim },
              { d: 'M7 7L11 11M85 11L89 7M7 89L11 85M85 85L89 89', strokeWidth: 1.2, color: paper },
            ],
          },
        },
        backgroundColor: paper,
      },
      ToolUse: { color: hex(hue, sat * 0.25, 82), backgroundColor: raised, borderColor: dim, radius: 3, paddingX: 12, paddingY: 4 },
    }
  }

  if (scene === 'noodle') {
    // The person's words in a paper lantern, dark caps above and below; the replies on a hung menu board.
    const paperLit = hex(hue - 6, sat * 0.72, base + 9)
    const wood = hex(hue + 10, sat * 0.4, 34)
    const shell = 'M20 5H76Q93 5 93 26V70Q93 91 76 91H20Q3 91 3 70V26Q3 5 20 5Z'

    return {
      UserMessage: {
        ...words,
        paddingX: 24,
        paddingY: 18,
        fill: {
          vector: {
            viewBox: 96,
            slice: 28,
            paths: [
              { d: shell, color: paperLit },
              { d: shell, strokeWidth: 1.6, color: lit },
              { d: 'M24 1H72V6.5H24ZM24 89.5H72V95H24Z', color: wood },
            ],
          },
        },
        backgroundColor: paperLit,
        shadow: { blur: 22, color: `${lit}59` },
      },
      AssistantMessage: {
        ...words,
        paddingX: 22,
        paddingTop: 24,
        fill: {
          vector: {
            viewBox: 96,
            slice: 24,
            paths: [
              { d: 'M3 10H93V94H3Z', color: paper },
              { d: 'M3 10H93V94H3Z', strokeWidth: 2.4, color: wood },
              { d: 'M14 10V1M82 10V1', strokeWidth: 1.6, color: wood },
              { d: 'M11 7H17V13H11ZM79 7H85V13H79Z', color: lit },
            ],
          },
        },
        backgroundColor: paper,
      },
      ToolUse: { color: hex(hue + 10, sat * 0.3, 82), backgroundColor: paper, borderColor: wood, radius: 4, paddingX: 12, paddingY: 4 },
    }
  }

  // The person's bubble has a cat's ears; the replies are plates with two cut corners.
  const pink = hex(hue + 162, 40 + sat * 0.5, 62)

  return {
    UserMessage: {
      ...words,
      backgroundColor: raised,
      paddingTop: 30,
      fill: {
        vector: {
          viewBox: 96,
          slice: 40,
          paths: [
            { d: 'M2 26Q2 18 9 18L13 2L30 18H66L83 2L87 18Q94 18 94 26V86Q94 94 86 94H10Q2 94 2 86Z', color: raised },
            { d: 'M14 17L15.5 8L24 17ZM72 17L80.5 8L82 17Z', color: pink },
            { d: 'M2 26Q2 18 9 18L13 2L30 18H66L83 2L87 18Q94 18 94 26V86Q94 94 86 94H10Q2 94 2 86Z', strokeWidth: 1.5, color: pink },
          ],
        },
      },
      shadow: { blur: 16, color: `${pink}66` },
    },
    AssistantMessage: {
      ...words,
      backgroundColor: paper,
      fill: {
        vector: {
          viewBox: 96,
          slice: 32,
          paths: [
            { d: 'M16 1H95V80L80 95H1V16Z', color: paper },
            { d: 'M16 1H95V80L80 95H1V16Z', strokeWidth: 1, color: line },
            { d: 'M1 30V16L16 1H30M95 66V80L80 95H66', strokeWidth: 2.5, color: lit },
          ],
        },
      },
    },
    ToolUse: { color: hex(hue, sat * 0.2, 80), backgroundColor: paper, borderColor: line, radius: 2, paddingX: 10, paddingY: 4 },
  }
}

export function lookOf(settings: SceneSettings): ThemeSetArgs {
  const tone = settings.tones[settings.scene]
  const glass = settings.glass / 100

  return {
    colors: palette(tone, settings.light).theme,
    overrideColorScheme: 'dark',
    backdrop: {
      scene: settings.scene,
      glass: {
        blur: Math.round(4 + glass * 20),
        tint: hex(tone.hue, tone.sat * 0.32, 3.5 + settings.light * 0.075),
        opacity: Math.round((0.2 + glass * 0.75) * 100) / 100,
      },
    },
    sound: SOUNDS[settings.scene],
    style: framesOf(settings.scene, tone, settings.light),
  }
}

/** A finished still of each scene, for reduced motion and devices with no shaders. */
export function still(scene: SceneId, { hue, sat }: Tone): string {
  const c = (shift: number, light: number) => hex(hue + shift, sat, light)
  const open = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice">'

  if (scene === 'space') {
    let stars = ''
    for (let i = 0; i < 140; i++) {
      stars += `<circle cx="${(i * 617) % 1600}" cy="${(i * 383 + ((i * i) % 97)) % 1000}" r="${0.7 + (i % 5) * 0.25}" opacity="${0.3 + (i % 4) * 0.15}"/>`
    }

    return `${open}<defs><radialGradient id="n"><stop offset="0" stop-color="${c(0, 24)}"/><stop offset="1" stop-color="${c(0, 24)}" stop-opacity="0"/></radialGradient></defs><rect width="1600" height="1000" fill="${c(0, 3)}"/><ellipse cx="500" cy="300" rx="700" ry="420" fill="url(#n)" opacity="0.7"/><g fill="#fff">${stars}</g><g transform="translate(1205 340) rotate(-9) scale(0.66)" fill="none" stroke="${c(5, 72)}"><ellipse rx="290" ry="52" stroke-width="26" opacity="0.35"/><ellipse rx="230" ry="40" stroke-width="14" opacity="0.6"/><circle r="84" fill="#000" stroke-width="7"/><path d="M-230 0A230 40 0 0 0 230 0" stroke-width="14" opacity="0.8"/></g></svg>`
  }

  if (scene === 'sea') {
    const jelly = (x: number, y: number, k: number, color: string) =>
      `<g transform="translate(${x} ${y}) scale(${k})" fill="none" stroke="${color}" stroke-width="3"><path d="M-60 0C-60 -90 60 -90 60 0Q45 12 30 0Q15 12 0 0Q-15 12 -30 0Q-45 12 -60 0Z" fill="${color}" fill-opacity="0.25"/><path d="M-38 8Q-70 80 -30 150T-40 230M-13 8Q10 90 -15 160T0 250M13 8Q-10 80 20 150T10 240M38 8Q70 90 30 160T45 230" opacity="0.5"/></g>`

    return `${open}<defs><linearGradient id="w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c(0, 15)}"/><stop offset="1" stop-color="${c(8, 2)}"/></linearGradient></defs><rect width="1600" height="1000" fill="url(#w)"/><path d="M100 0H260L0 700V260ZM560 0H680L380 700H290Z" fill="${c(-14, 40)}" opacity="0.14"/>${jelly(1215, 260, 1.1, c(7, 66))}${jelly(300, 560, 1, c(72, 66))}${jelly(1150, 660, 0.8, c(72, 60))}</svg>`
  }

  if (scene === 'ink') {
    const hills = (d: string, light: number, id: string) =>
      `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${hex(hue, sat * 0.3, light)}"/><stop offset="0.8" stop-color="${hex(hue, sat * 0.3, 4)}"/></linearGradient></defs><path d="${d}V1000H0Z" fill="url(#${id})"/>`

    return `${open}<rect width="1600" height="1000" fill="${hex(hue, sat * 0.3, 4)}"/><g fill="none" stroke="${hex(hue, sat * 0.4, 84)}"><path d="M1262 214A98 98 0 1 0 1290 268" stroke-width="13" stroke-linecap="round" opacity="0.85"/></g>${hills('M0 560Q120 420 230 500T480 470T760 590T1010 480T1240 540T1430 430T1600 520', 34, 'h1')}${hills('M0 720Q160 600 330 690T700 740T1050 650T1330 720T1600 620', 26, 'h2')}<rect y="850" width="1600" height="150" fill="${hex(hue, sat * 0.3, 4)}"/><g stroke="${hex(hue, sat * 0.4, 70)}" fill="none"><path d="M330 1000Q340 500 300 120" stroke-width="9" opacity="0.6"/><path d="M320 420l-70 -46M322 480l72 -40M315 330l70 -52M312 270l-66 -34" stroke-width="7" stroke-linecap="round" opacity="0.7"/><path d="M1080 896Q1160 924 1240 896" stroke-width="13" stroke-linecap="round"/><path d="M1110 900Q1140 850 1176 902M1208 900V872M1210 880L1282 836V910" stroke-width="3"/></g><path d="M1192 872L1208 858L1226 872Z" fill="${hex(hue, sat * 0.4, 84)}"/><rect x="1300" y="370" width="30" height="30" rx="3" fill="#b8321f"/></svg>`
  }

  if (scene === 'clockwork') {
    const wheel = (x: number, y: number, r: number, teeth: number, light: number) =>
      `<g transform="translate(${x} ${y})" fill="none" stroke="${c(0, light)}"><circle r="${r}" stroke-width="${r * 0.12}" stroke-dasharray="${((Math.PI * r) / teeth).toFixed(2)}"/><circle r="${r * 0.86}" stroke-width="${r * 0.2}"/><circle r="${r * 0.2}" stroke-width="${r * 0.16}"/><path d="M0 ${-r * 0.8}V${r * 0.8}M${-r * 0.8} 0H${r * 0.8}" stroke-width="${r * 0.12}"/></g>`

    return `${open}<rect width="1600" height="1000" fill="${hex(hue, sat * 0.5, 4)}"/>${wheel(800, 480, 430, 64, 7)}${wheel(100, 700, 300, 48, 9)}${wheel(1550, 660, 340, 52, 9)}${wheel(1205, 320, 60, 24, 34)}${wheel(1290, 400, 40, 16, 28)}<circle cx="1235" cy="340" r="130" fill="none" stroke="${c(0, 46)}" stroke-width="20"/><path d="M1235 340V236M1235 340L1180 372" stroke="${c(0, 80)}" stroke-width="5" stroke-linecap="round"/><path d="M330 100L380 470" stroke="${c(0, 40)}" stroke-width="4"/><circle cx="380" cy="470" r="30" fill="${c(0, 40)}"/>${wheel(1265, 850, 62, 25, 38)}${wheel(330, 860, 54, 25, 34)}</svg>`
  }

  if (scene === 'noodle') {
    let rain = ''
    for (let i = 0; i < 90; i++) {
      rain += `M${(i * 617) % 1600} ${(i * 383) % 900}l-5 46`
    }

    return `${open}<rect width="1600" height="1000" fill="${hex(hue + 198, sat * 0.4, 5)}"/><path d="M0 560L130 500L260 560V520L420 450L560 520V600L720 540L880 600V500L1050 430L1200 500V560L1400 480L1600 560V1000H0Z" fill="${hex(hue + 198, sat * 0.4, 3)}"/><g fill="none" stroke-width="4"><rect x="300" y="280" width="84" height="210" rx="9" stroke="${c(180, 58)}"/><path d="M320 350V305L342 332L364 305V350M342 376V412M332 358L346 368M318 440H366A24 24 0 0 1 318 440Z" stroke="${c(-10, 62)}"/></g><g transform="translate(1235 930)"><rect x="-125" y="-200" width="250" height="140" fill="${c(10, 34)}"/><circle cx="-10" cy="-146" r="13" fill="#0c0706"/><ellipse cx="-14" cy="-100" rx="25" ry="36" fill="#0c0706"/><rect x="26" y="-112" width="50" height="24" rx="4" fill="#1b1210"/><rect x="-130" y="-76" width="260" height="76" fill="${c(0, 7)}"/><rect x="-140" y="-82" width="280" height="11" fill="${c(6, 40)}"/><path d="M-125 -200H125V-164H-125Z" fill="${c(-6, 32)}"/><path d="M-174 -200L-116 -250H116L174 -200Z" fill="${hex(hue + 198, sat * 0.3, 11)}"/><g fill="${c(-6, 50)}"><ellipse cx="-154" cy="-158" rx="14" ry="19"/><ellipse cx="154" cy="-158" rx="14" ry="19"/></g><path d="M-28 -284H28A28 26 0 0 1 -28 -284ZM4 -288L32 -314" fill="none" stroke="${c(180, 60)}" stroke-width="4"/></g><path d="M0 930H1600" stroke="${c(0, 26)}" stroke-width="2"/><path d="${rain}" stroke="${c(190, 70)}" stroke-width="1.5" opacity="0.25"/></svg>`
  }

  let towers = ''
  for (let i = 0; i < 20; i++) {
    const top = 420 + ((i * 137) % 260)
    towers += `<path d="M${i * 82} ${top}h78V910h-78Z" fill="${c(0, 4 + (i % 3))}"/>`
    for (let k = 0; k < 9; k++) {
      towers += `<path d="M${i * 82 + 10 + ((k * 29) % 58)} ${top + 24 + ((k * 53) % 200)}h6v8h-6Z" fill="${c(k % 3 === 0 ? 162 : 0, 45)}" opacity="0.6"/>`
    }
  }

  return `${open}<rect width="1600" height="1000" fill="${hex(hue + 162, sat * 0.5, 4)}"/>${towers}<rect y="910" width="1600" height="90" fill="#050509"/><path d="M0 910H1600" stroke="${c(0, 40)}" stroke-width="2"/><g fill="none" stroke="${c(162, 60)}" stroke-width="4"><circle cx="1205" cy="320" r="52"/><path d="M1177 306h56M1177 334h56"/></g><rect x="285" y="290" width="42" height="210" rx="7" fill="none" stroke="${c(0, 60)}" stroke-width="4"/><g transform="translate(1150 910)" stroke-width="3"><path d="M40 -14C120 -10 120 -60 112 -110" fill="none" stroke="${c(162, 40)}" stroke-width="16" stroke-linecap="round"/><ellipse cy="-62" rx="52" ry="66" fill="#0a0910" stroke="${c(0, 40)}"/><path d="M-46 -160L-38 -212L-12 -186H12L38 -212L46 -160A46 40 0 0 1 -46 -160Z" fill="#0a0910" stroke="${c(0, 45)}"/><g fill="${c(0, 65)}"><circle cx="-19" cy="-152" r="11"/><circle cx="19" cy="-152" r="11"/></g><path d="M-19 -160v16M19 -160v16" stroke="#000" stroke-width="6"/></g></svg>`
}
