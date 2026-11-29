import { onBeforeUnmount, onMounted } from 'vue'

const state = {
  x: 0,
  y: 0,
  nx: 0.5,
  ny: 0.5,
  vx: 0,
  vy: 0,
  active: false,
  fine: true,
}

let started = false
let mediaQuery = null
let frame = 0
let pending = null

function writeVariables() {
  if (!state.active) {
    return
  }

  const root = document.documentElement
  root.style.setProperty('--pointer-x', `${state.x}px`)
  root.style.setProperty('--pointer-y', `${state.y}px`)
  root.style.setProperty('--pointer-nx', state.nx.toFixed(4))
  root.style.setProperty('--pointer-ny', state.ny.toFixed(4))
  root.style.setProperty(
    '--pointer-speed',
    Math.min(1, Math.hypot(state.vx, state.vy) / 34).toFixed(3),
  )
}

function flush() {
  frame = 0

  if (!pending) {
    return
  }

  const next = pending
  pending = null
  const vx = next.x - state.x
  const vy = next.y - state.y

  state.x = next.x
  state.y = next.y
  state.vx = vx
  state.vy = vy
  state.nx = next.x / Math.max(1, window.innerWidth)
  state.ny = next.y / Math.max(1, window.innerHeight)
  state.active = true

  document.documentElement.classList.add('has-pointer')
  writeVariables()
}

function onPointerMove(event) {
  if (!state.fine) {
    return
  }

  pending = { x: event.clientX, y: event.clientY }

  if (!frame) {
    frame = window.requestAnimationFrame(flush)
  }
}

function onPointerLeave() {
  state.active = false
  state.vx = 0
  state.vy = 0
  document.documentElement.classList.remove('has-pointer')
}

function onMediaChange(event) {
  state.fine = event.matches

  if (!state.fine) {
    onPointerLeave()
  }
}

export function usePointer() {
  onMounted(() => {
    if (started) {
      return
    }

    started = true
    mediaQuery = window.matchMedia('(pointer: fine)')
    state.fine = mediaQuery.matches
    state.x = window.innerWidth / 2
    state.y = window.innerHeight / 2
    state.nx = 0.5
    state.ny = 0.5
    state.active = false

    mediaQuery.addEventListener?.('change', onMediaChange)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerdown', onPointerMove, { passive: true })
    window.addEventListener('pointerleave', onPointerLeave, { passive: true })
  })

  onBeforeUnmount(() => {
    if (!started) {
      return
    }

    started = false
    mediaQuery?.removeEventListener?.('change', onMediaChange)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerdown', onPointerMove)
    window.removeEventListener('pointerleave', onPointerLeave)

    if (frame) {
      window.cancelAnimationFrame(frame)
      frame = 0
    }

    pending = null
    state.active = false
    document.documentElement.classList.remove('has-pointer')
  })

  return state
}
