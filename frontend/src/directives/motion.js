const finePointer = window.matchMedia('(pointer: fine)')
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)')
const cleanups = new WeakMap()

function motionAllowed() {
  return finePointer.matches && !reduceMotion.matches
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function listen(el, type, handler, options) {
  el.addEventListener(type, handler, options)
  return () => el.removeEventListener(type, handler, options)
}

/* --------------------------------------------------------------------------
   Card tilt
   -------------------------------------------------------------------------- */

export const tilt = {
  mounted(el, binding) {
    if (!motionAllowed()) {
      return
    }

    const strength = typeof binding.value === 'number' ? binding.value : 2.4
    let frame = 0
    let target = null

    const paint = () => {
      frame = 0

      if (!target) {
        return
      }

      const rect = el.getBoundingClientRect()
      const x = (target.x - rect.left) / Math.max(1, rect.width)
      const y = (target.y - rect.top) / Math.max(1, rect.height)

      el.style.setProperty('--tilt-x', `${(-(y - 0.5) * 2 * strength).toFixed(2)}deg`)
      el.style.setProperty('--tilt-y', `${((x - 0.5) * 2 * strength).toFixed(2)}deg`)
      el.style.setProperty('--glow-x', `${(x * 100).toFixed(1)}%`)
      el.style.setProperty('--glow-y', `${(y * 100).toFixed(1)}%`)
      el.classList.add('is-tilting')
    }

    const onMove = (event) => {
      target = { x: event.clientX, y: event.clientY }

      if (!frame) {
        frame = window.requestAnimationFrame(paint)
      }
    }

    const reset = () => {
      target = null

      if (frame) {
        window.cancelAnimationFrame(frame)
        frame = 0
      }

      el.style.setProperty('--tilt-x', '0deg')
      el.style.setProperty('--tilt-y', '0deg')
      el.style.setProperty('--glow-x', '50%')
      el.style.setProperty('--glow-y', '50%')
      el.classList.remove('is-tilting')
    }

    const offMove = listen(el, 'pointermove', onMove, { passive: true })
    const offLeave = listen(el, 'pointerleave', reset, { passive: true })
    const offCancel = listen(el, 'pointercancel', reset, { passive: true })
    const offBlur = listen(el, 'blur', reset, true)

    cleanups.set(el, () => {
      offMove()
      offLeave()
      offCancel()
      offBlur()
      reset()
    })
  },

  unmounted(el) {
    cleanups.get(el)?.()
    cleanups.delete(el)
  },
}

/* --------------------------------------------------------------------------
   Magnetic primary actions
   -------------------------------------------------------------------------- */

export const magnetic = {
  mounted(el, binding) {
    if (!motionAllowed()) {
      return
    }

    const strength = typeof binding.value === 'number' ? binding.value : 4
    let frame = 0
    let target = null

    const paint = () => {
      frame = 0

      if (!target) {
        return
      }

      const rect = el.getBoundingClientRect()
      const x = clamp(((target.x - rect.left) / Math.max(1, rect.width) - 0.5) * strength * 2, -strength, strength)
      const y = clamp(((target.y - rect.top) / Math.max(1, rect.height) - 0.5) * strength * 2, -strength, strength)

      el.style.setProperty('--magnet-x', `${x.toFixed(2)}px`)
      el.style.setProperty('--magnet-y', `${y.toFixed(2)}px`)
      el.classList.add('is-magnetized')
    }

    const onMove = (event) => {
      target = { x: event.clientX, y: event.clientY }

      if (!frame) {
        frame = window.requestAnimationFrame(paint)
      }
    }

    const reset = () => {
      target = null

      if (frame) {
        window.cancelAnimationFrame(frame)
        frame = 0
      }

      el.style.setProperty('--magnet-x', '0px')
      el.style.setProperty('--magnet-y', '0px')
      el.classList.remove('is-magnetized')
    }

    const offMove = listen(el, 'pointermove', onMove, { passive: true })
    const offLeave = listen(el, 'pointerleave', reset, { passive: true })
    const offCancel = listen(el, 'pointercancel', reset, { passive: true })
    const offBlur = listen(el, 'blur', reset, true)
    const offClick = listen(el, 'click', reset)

    cleanups.set(el, () => {
      offMove()
      offLeave()
      offCancel()
      offBlur()
      offClick()
      reset()
    })
  },

  unmounted(el) {
    cleanups.get(el)?.()
    cleanups.delete(el)
  },
}

/* --------------------------------------------------------------------------
   Reveal on scroll
   -------------------------------------------------------------------------- */

let revealObserver = null
const revealDelays = new WeakMap()

function revealElement(el) {
  const delay = revealDelays.get(el) || 0

  el.style.setProperty('--reveal-delay', `${delay}ms`)
  el.classList.add('is-revealed')
  revealObserver?.unobserve(el)
  revealDelays.delete(el)
}

function getRevealObserver() {
  if (revealObserver || !('IntersectionObserver' in window)) {
    return revealObserver
  }

  revealObserver = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) {
          continue
        }

        revealElement(entry.target)
      }
    },
    {
      threshold: 0.08,
      rootMargin: '0px 0px -6% 0px',
    },
  )

  return revealObserver
}

const onReducedMotionChange = (event) => {
  if (!event.matches) {
    return
  }

  document.querySelectorAll('.is-reveal-ready:not(.is-revealed)').forEach((el) => {
    el.classList.add('is-revealed')
    revealObserver?.unobserve(el)
  })
}

reduceMotion.addEventListener?.('change', onReducedMotionChange)

export const reveal = {
  mounted(el, binding) {
    const delay = typeof binding.value === 'number' ? binding.value : 0
    revealDelays.set(el, delay)
    el.style.setProperty('--reveal-delay', `${delay}ms`)
    el.classList.add('is-reveal-ready')

    if (reduceMotion.matches || !('IntersectionObserver' in window)) {
      el.classList.add('is-revealed')
      return
    }

    getRevealObserver()?.observe(el)
  },

  unmounted(el) {
    revealObserver?.unobserve(el)
    revealDelays.delete(el)
  },
}
