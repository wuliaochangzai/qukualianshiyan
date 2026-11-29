<script setup>
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps({
  value: {
    type: [Number, String],
    default: 0,
  },
  pad: {
    type: Number,
    default: 2,
  },
  prefix: {
    type: String,
    default: '',
  },
})

const display = ref(formatValue(props.value))
let frame = 0
let timer = 0
let reduceMedia = null

function isNumeric(value) {
  return value !== null && value !== '' && Number.isFinite(Number(value))
}

function formatValue(value) {
  if (!isNumeric(value)) {
    return '—'
  }

  const numeric = Math.max(0, Math.round(Number(value)))
  return `${props.prefix}${String(numeric).padStart(props.pad, '0')}`
}

const finalLabel = computed(() => formatValue(props.value))

function stop() {
  if (frame) {
    window.cancelAnimationFrame(frame)
    frame = 0
  }

  if (timer) {
    window.clearTimeout(timer)
    timer = 0
  }
}

function animateTo(next) {
  stop()

  if (!isNumeric(next) || reduceMedia?.matches) {
    display.value = formatValue(next)
    return
  }

  const from = isNumeric(display.value.replace(props.prefix, ''))
    ? Number(display.value.replace(props.prefix, ''))
    : Number(next)
  const to = Number(next)
  const start = performance.now()
  const duration = 430

  const tick = (now) => {
    const progress = Math.min(1, (now - start) / duration)
    const eased = 1 - (1 - progress) ** 3
    const current = from + (to - from) * eased
    display.value = formatValue(current)

    if (progress < 1) {
      frame = window.requestAnimationFrame(tick)
    } else {
      display.value = formatValue(to)
      frame = 0
    }
  }

  frame = window.requestAnimationFrame(tick)
}

onBeforeUnmount(stop)

if (typeof window !== 'undefined') {
  reduceMedia = window.matchMedia('(prefers-reduced-motion: reduce)')
  reduceMedia.addEventListener?.('change', () => {
    animateTo(props.value)
  })
}

watch(
  () => props.value,
  (next, previous) => {
    if (!isNumeric(next)) {
      stop()
      display.value = formatValue(next)
      return
    }

    if (!isNumeric(previous)) {
      display.value = formatValue(next)
      return
    }

    animateTo(next)
  },
)
</script>

<template>
  <span class="animated-number" :aria-label="finalLabel">
    <span aria-hidden="true">{{ display }}</span>
    <span class="animated-number-sr">{{ finalLabel }}</span>
  </span>
</template>

<style scoped>
.animated-number {
  display: inline-block;
  font-variant-numeric: tabular-nums;
}

.animated-number-sr {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
</style>
