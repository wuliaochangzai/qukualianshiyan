import { onBeforeUnmount, onMounted, ref } from 'vue'

export function useScrollProgress() {
  const progress = ref(0)
  const scrolled = ref(false)
  let frame = 0
  let queued = false

  function update() {
    frame = 0
    queued = false

    const root = document.documentElement
    const max = Math.max(1, root.scrollHeight - window.innerHeight)
    const top = window.scrollY || root.scrollTop || 0
    const next = Math.min(100, Math.max(0, (top / max) * 100))

    progress.value = Math.round(next * 10) / 10
    scrolled.value = top > 18
    root.style.setProperty('--scroll-progress', next.toFixed(2))
    root.style.setProperty('--scroll-y', `${top.toFixed(0)}px`)
  }

  function requestUpdate() {
    if (queued) {
      return
    }

    queued = true
    frame = window.requestAnimationFrame(update)
  }

  onMounted(() => {
    update()
    window.addEventListener('scroll', requestUpdate, { passive: true })
    window.addEventListener('resize', requestUpdate, { passive: true })
  })

  onBeforeUnmount(() => {
    window.removeEventListener('scroll', requestUpdate)
    window.removeEventListener('resize', requestUpdate)

    if (frame) {
      window.cancelAnimationFrame(frame)
      frame = 0
    }
  })

  return { progress, scrolled, update }
}
