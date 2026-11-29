<script setup>
import { onBeforeUnmount, onMounted, ref } from 'vue'

const WIDTH = 1600
const HEIGHT = 1000
const COLS = 132
const ROWS = 82

const active = ref(false)
const paths = ref([])

let started = false
let observer = null
let startTimer = 0
let fallbackTimer = 0
let reduceQuery = null

const hills = [
  { x: 1.12, y: 0.15, sx: 0.54, sy: 0.5, power: 1.0, rotate: -0.2 },
  { x: 0.83, y: 0.3, sx: 0.26, sy: 0.24, power: 0.95, rotate: 0.32 },
]

function terrainAt(x, y) {
  const warpX = x + 0.04 * Math.sin(y * 6.6 + 1.2) + 0.02 * Math.sin((x + y) * 11.1)
  const warpY = y + 0.032 * Math.cos(x * 5.8 - 0.8) + 0.016 * Math.cos((x - y) * 9.7)
  let value = 0

  for (const hill of hills) {
    const dx = warpX - hill.x
    const dy = warpY - hill.y
    const cos = Math.cos(hill.rotate)
    const sin = Math.sin(hill.rotate)
    const rx = dx * cos - dy * sin
    const ry = dx * sin + dy * cos
    value += hill.power * Math.exp(-((rx / hill.sx) ** 2 + (ry / hill.sy) ** 2))
  }

  value += 0.045 * Math.sin(x * 6.3 + y * 3.7)
  value += 0.025 * Math.cos(y * 7.2 - x * 2.4)
  return value
}

function buildField() {
  const field = []
  let min = Infinity
  let max = -Infinity

  for (let row = 0; row <= ROWS; row += 1) {
    const line = []
    const y = row / ROWS

    for (let col = 0; col <= COLS; col += 1) {
      const value = terrainAt(col / COLS, y)
      line.push(value)
      if (value < min) min = value
      if (value > max) max = value
    }

    field.push(line)
  }

  const span = max - min || 1
  return field.map((line) => line.map((value) => (value - min) / span))
}

function lerpPoint(a, b, level, x1, y1, x2, y2) {
  const delta = b - a
  const t = Math.abs(delta) < 1e-9 ? 0.5 : (level - a) / delta
  return [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]
}

function keyOf(point) {
  return `${Math.round(point[0] * 10)},${Math.round(point[1] * 10)}`
}

function appendSegments(segments, level, field) {
  const cellW = WIDTH / COLS
  const cellH = HEIGHT / ROWS

  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLS; col += 1) {
      const x1 = col * cellW
      const x2 = (col + 1) * cellW
      const y1 = row * cellH
      const y2 = (row + 1) * cellH

      const a = field[row][col]
      const b = field[row][col + 1]
      const c = field[row + 1][col + 1]
      const d = field[row + 1][col]

      const index =
        (a > level ? 8 : 0) |
        (b > level ? 4 : 0) |
        (c > level ? 2 : 0) |
        (d > level ? 1 : 0)

      if (index === 0 || index === 15) continue

      const top = () => lerpPoint(a, b, level, x1, y1, x2, y1)
      const right = () => lerpPoint(b, c, level, x2, y1, x2, y2)
      const bottom = () => lerpPoint(d, c, level, x1, y2, x2, y2)
      const left = () => lerpPoint(a, d, level, x1, y1, x1, y2)

      switch (index) {
        case 1:
        case 14:
          segments.push([left(), bottom()])
          break
        case 2:
        case 13:
          segments.push([bottom(), right()])
          break
        case 3:
        case 12:
          segments.push([left(), right()])
          break
        case 4:
        case 11:
          segments.push([top(), right()])
          break
        case 6:
        case 9:
          segments.push([top(), bottom()])
          break
        case 7:
        case 8:
          segments.push([left(), top()])
          break
        case 5:
          segments.push([left(), top()])
          segments.push([bottom(), right()])
          break
        case 10:
          segments.push([top(), right()])
          segments.push([left(), bottom()])
          break
      }
    }
  }
}

function chainSegments(segments) {
  const links = new Map()

  segments.forEach((segment, index) => {
    for (const point of segment) {
      const key = keyOf(point)
      if (!links.has(key)) links.set(key, [])
      links.get(key).push(index)
    }
  })

  const used = new Set()
  const curves = []

  const takeNext = (point) => {
    const candidates = links.get(keyOf(point)) || []
    return candidates.find((index) => !used.has(index))
  }

  for (let index = 0; index < segments.length; index += 1) {
    if (used.has(index)) continue

    const first = segments[index]
    used.add(index)
    const points = [first[0], first[1]]
    let end = first[1]

    while (true) {
      const next = takeNext(end)
      if (next === undefined) break

      const segment = segments[next]
      used.add(next)
      const nextPoint = keyOf(segment[0]) === keyOf(end) ? segment[1] : segment[0]
      points.push(nextPoint)
      end = nextPoint

      if (keyOf(end) === keyOf(points[0])) break
    }

    let start = points[0]

    while (keyOf(start) !== keyOf(end)) {
      const previous = takeNext(start)
      if (previous === undefined) break

      const segment = segments[previous]
      used.add(previous)
      const previousPoint = keyOf(segment[0]) === keyOf(start) ? segment[1] : segment[0]
      points.unshift(previousPoint)
      start = previousPoint
    }

    if (points.length < 3) continue
    if (points.length >= 3) curves.push(points)
  }

  return curves
}

function pathData(points, closed) {
  const chunks = points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
  return `M${chunks.join('L')}${closed ? 'Z' : ''}`
}

const START_X = WIDTH * 0.58
const START_Y = HEIGHT * 0.42

function orientPoints(points, closed) {
  const distance = (point) => (point[0] - START_X) ** 2 + (point[1] - START_Y) ** 2

  if (!closed) {
    return distance(points[0]) <= distance(points[points.length - 1])
      ? points
      : [...points].reverse()
  }

  const body = points.slice(0, -1)
  let nearest = 0

  body.forEach((point, index) => {
    if (distance(point) < distance(body[nearest])) nearest = index
  })

  const rotated = [...body.slice(nearest), ...body.slice(0, nearest)]
  rotated.push(rotated[0])
  return rotated
}

function buildContours() {
  const field = buildField()
  const contours = []
  const levels = Array.from({ length: 13 }, (_, index) => 0.08 + index * 0.075)

  levels.forEach((level, levelIndex) => {
    const segments = []
    appendSegments(segments, level, field)
    const visibleCurves = chainSegments(segments)
      .filter((points) => {
        const isClosed = keyOf(points[0]) === keyOf(points[points.length - 1])
        return !isClosed && Math.max(...points.map((point) => point[0])) > WIDTH * 0.52
      })
      .sort((a, b) => b.length - a.length)

    const points = visibleCurves[0]

    if (!points || points.length < 3) return

    const closed = keyOf(points[0]) === keyOf(points[points.length - 1])
    const oriented = orientPoints(points, closed)

    contours.push({
      d: pathData(oriented, closed),
      major: false,
      delay: 0,
      level,
    })
  })

  const selected = contours.sort((a, b) => b.level - a.level).slice(0, 12)
  selected.forEach((contour, index) => {
    contour.delay = index * 72
    contour.major = index % 3 === 0
  })

  paths.value = selected
}

function start() {
  if (started) return
  started = true
  active.value = true
}

function scheduleStart(delay = 60) {
  if (started) return
  window.clearTimeout(startTimer)
  startTimer = window.setTimeout(start, delay)
}

function watchReveal() {
  reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)')

  if (reduceQuery.matches) {
    start()
    return
  }

  const app = document.querySelector('.app')

  if (!app) {
    scheduleStart(60)
    return
  }

  const startWithHero = () => {
    if (!app.classList.contains('is-signal-ready')) return
    observer?.disconnect()
    window.clearTimeout(fallbackTimer)
    scheduleStart(60)
  }

  if (app.classList.contains('is-signal-ready')) {
    scheduleStart(60)
    return
  }

  observer = new MutationObserver(startWithHero)
  observer.observe(app, { attributes: true, attributeFilter: ['class'] })
  fallbackTimer = window.setTimeout(startWithHero, 5000)
}

onMounted(() => {
  buildContours()
  watchReveal()
})

onBeforeUnmount(() => {
  observer?.disconnect()
  window.clearTimeout(startTimer)
  window.clearTimeout(fallbackTimer)
  reduceQuery = null
})

defineExpose({
  pulse() {},
})
</script>

<template>
  <div class="ambient-field" :class="{ 'is-active': active }" aria-hidden="true">
    <svg
      class="topo-canvas"
      :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      <defs>
        <linearGradient id="topo-side-fade" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stop-color="#000" />
          <stop offset="0.38" stop-color="#000" />
          <stop offset="0.56" stop-color="#555" />
          <stop offset="0.72" stop-color="#fff" />
          <stop offset="1" stop-color="#fff" />
        </linearGradient>
        <radialGradient id="topo-soft-hole">
          <stop offset="0" stop-color="#000" />
          <stop offset="1" stop-color="#000" stop-opacity="0" />
        </radialGradient>
        <mask id="topo-mask" maskUnits="userSpaceOnUse" x="0" y="0" :width="WIDTH" :height="HEIGHT">
          <rect :width="WIDTH" :height="HEIGHT" fill="url(#topo-side-fade)" />
          <ellipse cx="470" cy="420" rx="430" ry="235" fill="url(#topo-soft-hole)" opacity="0.72" />
          <ellipse cx="1040" cy="730" rx="255" ry="115" fill="url(#topo-soft-hole)" opacity="0.5" />
          <ellipse cx="1470" cy="420" rx="150" ry="180" fill="url(#topo-soft-hole)" opacity="0.5" />
        </mask>
      </defs>

      <g mask="url(#topo-mask)">
        <g transform="translate(24 -8) scale(1.06)">
          <path
            v-for="(contour, index) in paths"
            :key="`${index}-${contour.delay}`"
            class="topo-line"
            :class="{ 'is-major': contour.major }"
            :d="contour.d"
            :style="{ '--contour-delay': `${contour.delay}ms` }"
            pathLength="1"
          />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.ambient-field {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
}

.topo-canvas {
  display: block;
  width: 100%;
  height: 100%;
}

.topo-line {
  fill: none;
  stroke: rgba(22, 22, 22, 0.23);
  stroke-width: 0.9;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  opacity: 0;
  transition:
    stroke-dashoffset 1.9s cubic-bezier(0.18, 0.02, 0.14, 1) var(--contour-delay, 0ms),
    opacity 0.6s ease var(--contour-delay, 0ms);
  vector-effect: non-scaling-stroke;
}

.topo-line.is-major {
  stroke: rgba(22, 22, 22, 0.32);
  stroke-width: 1.05;
}

.ambient-field.is-active .topo-line {
  stroke-dashoffset: 0;
  opacity: 1;
}

@media (prefers-reduced-motion: reduce) {
  .topo-line {
    stroke-dashoffset: 0;
    opacity: 1;
    transition: none;
  }
}
</style>
