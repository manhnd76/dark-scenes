import type { ClientModule } from 'claude-code'

export type SliderProps = {
  label: string
  value: number
  max: number
  unit: string
  /** The colours along the track, left to right. */
  track: string[]
}

/** What a slider posts: where it stands, and whether the person let go. */
export type SliderPost = { value: number; isDone: boolean }

type Held = { value: number; isDown: boolean }

const Slider: ClientModule<SliderProps, Held> = (props, surface) => {
  const { Box, Text } = surface.elements
  const held = surface.state
  const value = held?.isDown ? held.value : props.value

  const send = (next: number, isDone: boolean) => {
    const clean = Math.round(Math.min(props.max, Math.max(0, next)))
    surface.setState({ value: clean, isDown: !isDone })
    surface.post({ value: clean, isDone })
  }

  surface.onPointer(e => {
    const x = e.fine?.x ?? e.x + 0.5
    const next = (x / Math.max(1, surface.columns)) * props.max

    if (e.type === 'down') {
      send(next, false)
    } else if (surface.state?.isDown && e.type === 'move') {
      send(next, false)
    } else if (surface.state?.isDown && e.type === 'up') {
      send(next, true)
    }
  })
  surface.onKey(e => {
    const step = (e.key === 'right' || e.key === 'up' ? 1 : e.key === 'left' || e.key === 'down' ? -1 : 0) * (e.shift ? 10 : 2)

    if (step !== 0) {
      send(value + step, true)
    }
  })

  const at = (value / props.max) * 100

  return (
    <Box flexDirection="column" width="100%">
      <Box flexDirection="row" justifyContent="space-between">
        <Text>{props.label}</Text>
        <Text dimColor tabular>
          {`${value}${props.unit}`}
        </Text>
      </Box>
      <Box height={1} width="100%" flexDirection="row" alignItems="center">
        <Box width="100%" height={0.4} flexDirection="row">
          {props.track.map(color => (
            <Box flexGrow={1} height={0.4} backgroundColor={color} />
          ))}
        </Box>
        <Box position="absolute" top={0} left={0} width="100%" height={1} flexDirection="row">
          <Box width={`${Math.round(at * 0.97)}%`} />
          <Box width="3%" minWidth={1} height={1} backgroundColor="#ffffff" />
        </Box>
      </Box>
    </Box>
  )
}

export default Slider
