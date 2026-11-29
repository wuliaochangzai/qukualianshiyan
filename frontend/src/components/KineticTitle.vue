<script setup>
import { computed } from 'vue'

const props = defineProps({
  solid: {
    type: String,
    default: 'LEDGER',
  },
  outline: {
    type: String,
    default: 'OBSERVATORY',
  },
})

const solidChars = computed(() => [...props.solid])
const outlineChars = computed(() => [...props.outline])
</script>

<template>
  <h1 class="kinetic-title" :aria-label="`${solid} ${outline}`">
    <span class="title-line title-line-solid" aria-hidden="true">
      <span
        v-for="(char, index) in solidChars"
        :key="`solid-${index}`"
        class="title-char"
        :style="{ '--i': index }"
      >{{ char }}</span>
    </span>
    <span class="title-line title-line-outline" aria-hidden="true">
      <span
        v-for="(char, index) in outlineChars"
        :key="`outline-${index}`"
        class="title-char"
        :style="{ '--i': index + solidChars.length }"
      >{{ char }}</span>
    </span>
  </h1>
</template>

<style scoped>
.kinetic-title {
  position: relative;
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(60px, 7vw, 126px);
  font-weight: 700;
  letter-spacing: -0.055em;
  line-height: 0.84;
  text-transform: uppercase;
}

.title-line {
  display: block;
  white-space: nowrap;
}

.title-line-outline {
  color: transparent;
  -webkit-text-stroke: 1px var(--line-bright);
  text-stroke: 1px var(--line-bright);
}

.title-char {
  display: inline-block;
  animation: title-char-in 0.72s cubic-bezier(0.2, 0.72, 0.26, 1) both;
  animation-delay: calc(var(--i) * 28ms + 80ms);
  transition:
    color 0.22s ease,
    transform 0.22s ease;
  will-change: transform, opacity;
}

.kinetic-title:hover .title-char {
  transform: translateY(-3px);
}

.kinetic-title:hover .title-line-outline .title-char {
  color: var(--text);
  -webkit-text-stroke-color: var(--text);
}

.kinetic-title::after {
  position: absolute;
  top: 2%;
  bottom: 2%;
  left: -12%;
  width: 12%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, 0.42), transparent);
  content: "";
  pointer-events: none;
  transform: skewX(-11deg);
  animation: title-scan 9s ease-in-out infinite;
}

@keyframes title-char-in {
  from {
    opacity: 0;
    transform: translateY(0.22em) rotate(2deg);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes title-scan {
  0%,
  62% {
    left: -12%;
    opacity: 0;
  }

  68% {
    opacity: 1;
  }

  88% {
    left: 108%;
    opacity: 0;
  }

  100% {
    left: 108%;
    opacity: 0;
  }
}

@media (max-width: 900px) {
  .kinetic-title {
    font-size: clamp(58px, 9vw, 92px);
  }
}

@media (max-width: 520px) {
  .kinetic-title {
    font-size: clamp(45px, 13vw, 58px);
  }

  .kinetic-title:hover .title-char {
    transform: none;
  }

  .kinetic-title::after {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .title-char {
    animation: none;
  }

  .kinetic-title::after {
    animation: none;
    display: none;
  }

  .kinetic-title:hover .title-char {
    transform: none;
  }
}
</style>
