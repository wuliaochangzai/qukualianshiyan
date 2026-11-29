<script setup>
import { computed } from 'vue'

const props = defineProps({
  progress: {
    type: Number,
    default: 0,
  },
})

const fill = computed(() => `${Math.min(100, Math.max(0, props.progress))}%`)
const readout = computed(() =>
  String(Math.round(Math.min(100, Math.max(0, props.progress)))).padStart(2, '0'),
)
</script>

<template>
  <div class="scroll-progress" aria-hidden="true">
    <span class="scroll-progress-readout">{{ readout }}</span>
    <span class="scroll-progress-track">
      <i class="scroll-progress-fill" :style="{ height: fill }"></i>
    </span>
  </div>
</template>

<style scoped>
.scroll-progress {
  position: fixed;
  top: 34%;
  right: 14px;
  z-index: 4;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  pointer-events: none;
}

.scroll-progress-track {
  position: relative;
  display: block;
  width: 2px;
  height: 110px;
  background: rgba(23, 25, 20, 0.14);
  overflow: hidden;
}

.scroll-progress-fill {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  background: var(--accent);
  box-shadow: 0 0 8px rgba(var(--accent-rgb), 0.55);
  transition: height 0.08s linear;
}

.scroll-progress-readout {
  writing-mode: vertical-rl;
  transform: rotate(180deg);
}

@media (max-width: 760px) {
  .scroll-progress {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .scroll-progress-fill {
    transition: none;
  }
}
</style>
