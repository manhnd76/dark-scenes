export type SceneId = 'space' | 'sea' | 'cat' | 'ink' | 'clockwork' | 'noodle'

/** One scene's own colour: hue in degrees, saturation 0 to 100. */
export type Tone = { hue: number; sat: number }

export type SceneSettings = {
  scene: SceneId
  tones: Record<SceneId, Tone>
  /** Each 0 to 100. */
  light: number
  glass: number
  speed: number
  isMoving: boolean
}

export type Activity = {
  isBusy: boolean
  /** Hue shift for the kind of tool at work, -1 to 1. */
  tint: number
  pulse: 'none' | 'done' | 'error'
}

declare module 'claude-code' {
  interface PluginState {
    'dark-scenes': {
      settings: Shaped<SceneSettings>
      activity: Shaped<Activity>
    }
  }
}
