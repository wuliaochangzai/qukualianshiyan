<script setup>
defineProps({
  solid: {
    type: String,
    default: 'LEDGER',
  },
  outline: {
    type: String,
    default: 'OBSERVATORY',
  },
  title: {
    type: String,
    default: '链上观测台',
  },
  en: {
    type: String,
    default: 'CHAIN OBSERVATORY',
  },
  sub: {
    type: String,
    default: '链上账本',
  },
})
</script>

<template>
  <div class="hero-heading">
    <div class="hero-heading-main">
      <h1 class="hero-heading-en" :aria-label="`${solid} ${outline}`">
        <span class="hero-heading-line is-solid">{{ solid }}</span>
        <span class="hero-heading-line is-outline">{{ outline }}</span>
      </h1>
      <span class="hero-heading-cn" aria-hidden="true">{{ title }}</span>
    </div>

    <div class="hero-heading-foot">
      <span class="hero-heading-rule" aria-hidden="true"></span>
      <span class="hero-heading-en-label">{{ en }}</span>
      <span class="hero-heading-divider" aria-hidden="true"></span>
      <span class="hero-heading-sub">{{ sub }}</span>
    </div>
  </div>
</template>

<style scoped>
.hero-heading {
  position: relative;
  min-width: 0;
}

.hero-heading-main {
  display: flex;
  align-items: flex-end;
  gap: clamp(16px, 2vw, 28px);
  min-width: 0;
}

.hero-heading-en {
  flex: 0 0 auto;
  margin: 0;
  color: var(--line-bright);
  font-family: var(--font-display);
  font-size: clamp(52px, 8.35vw, 132px);
  font-weight: 800;
  line-height: 0.82;
  letter-spacing: -0.05em;
  text-transform: uppercase;
  white-space: nowrap;
}

.hero-heading-line {
  display: block;
  animation: title-line 1.15s var(--ease-reveal) 0s both;
}

.hero-heading-line.is-solid {
  color: var(--line-bright);
}

.hero-heading-line.is-outline {
  margin-top: -0.015em;
  color: transparent;
  font-weight: 700;
  letter-spacing: -0.015em;
  -webkit-text-fill-color: transparent;
  -webkit-text-stroke: 1.5px var(--line-bright);
  animation-delay: 0s;
  transition:
    color 0.28s ease,
    -webkit-text-fill-color 0.28s ease,
    -webkit-text-stroke-color 0.28s ease;
}

.hero-heading:hover .hero-heading-line.is-outline {
  color: var(--accent-deep);
  -webkit-text-fill-color: var(--accent-deep);
  -webkit-text-stroke-color: var(--accent-deep);
}

.hero-heading-cn {
  margin-bottom: 0.4em;
  padding-left: 0;
  color: var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: clamp(12px, 1.18vw, 17px);
  font-weight: 700;
  letter-spacing: 0.22em;
  line-height: 1.2;
  white-space: nowrap;
  writing-mode: vertical-rl;
  animation: title-cn 1.05s var(--ease-reveal) 0s both;
}

.hero-heading-foot {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px 12px;
  margin-top: clamp(16px, 2.2vw, 28px);
}

.hero-heading-rule {
  width: clamp(52px, 6vw, 84px);
  height: 5px;
  background: var(--accent);
  border: 1px solid var(--line-bright);
  box-shadow: 3px 3px 0 var(--line-bright);
}

.hero-heading-en-label {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.18em;
  white-space: nowrap;
}

.hero-heading-divider {
  width: 1px;
  height: 12px;
  background: var(--line);
}

.hero-heading-sub {
  color: var(--text);
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.16em;
  white-space: nowrap;
}

@keyframes title-line {
  from {
    opacity: 0;
    transform: translate3d(0, 0.22em, 0);
  }

  to {
    opacity: 1;
    transform: translate3d(0, 0, 0);
  }
}

@keyframes title-cn {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: translateY(0);
  }
}

@media (max-width: 640px) {
  .hero-heading-main {
    display: block;
  }

  .hero-heading-en {
    font-size: clamp(46px, 12.4vw, 64px);
    letter-spacing: -0.055em;
  }

  .hero-heading-cn {
    display: block;
    width: fit-content;
    margin: 10px 0 0;
    padding: 0;
    border-left: 0;
    font-size: 11px;
    letter-spacing: 0.28em;
    writing-mode: horizontal-tb;
  }

  .hero-heading-foot {
    gap: 8px 9px;
    margin-top: 14px;
  }

  .hero-heading-en-label {
    font-size: 8px;
    letter-spacing: 0.12em;
  }

  .hero-heading-sub {
    font-size: 11px;
  }

  .hero-heading-line.is-outline {
    -webkit-text-stroke-width: 1px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-heading-line,
  .hero-heading-cn {
    animation: none;
    opacity: 1;
    transform: none;
  }
}
</style>
