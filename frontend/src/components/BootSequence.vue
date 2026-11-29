<script setup>
import { computed } from 'vue'

const props = defineProps({
  progress: {
    type: Number,
    default: 0,
  },
  leaving: {
    type: Boolean,
    default: false,
  },
})

const progressText = computed(() => Math.max(0, Math.min(100, Math.round(props.progress))))
</script>

<template>
  <div
    class="boot-screen"
    :class="{ 'is-leaving': leaving }"
    :style="{ '--boot-progress': `${progressText}%` }"
    aria-hidden="true"
    @wheel.prevent
    @touchmove.prevent
  >
    <div class="boot-bg"></div>
    <div class="boot-grid"></div>

    <div class="boot-rail"><span></span></div>

    <div class="boot-counter">
      <span class="boot-kicker">UPDATING / 正在载入</span>
      <div class="boot-value">{{ progressText }}<small>%</small></div>
      <span class="boot-deco">CHAIN OBSERVATORY // BOOT</span>
    </div>

    <div class="boot-brand">
      <span class="boot-mark"><i></i></span>
      <div class="boot-brand-copy">
        <strong>OBSIDIAN</strong>
        <small>黑曜 / 链上观测台</small>
      </div>
    </div>

    <div class="boot-bottom">
      <span class="boot-rule"></span>
      <span class="boot-slogan">OVER THE FRONTIER / INTO THE LEDGER</span>
      <span class="boot-triangle"></span>
    </div>
  </div>
</template>

<style scoped>
.boot-screen {
  position: fixed;
  inset: 3px 0 0;
  z-index: 200;
  overflow: hidden;
  color: #f2f2e9;
  background: #141414;
  font-family: var(--font-sans);
  pointer-events: none;
}

.boot-screen::before {
  position: absolute;
  inset: 14px;
  z-index: 3;
  border: 1px solid rgba(255, 255, 255, 0.1);
  content: "";
  pointer-events: none;
}

.boot-screen::after {
  position: absolute;
  inset: 0;
  z-index: 4;
  background: var(--accent);
  content: "";
  pointer-events: none;
  transform: scaleX(0);
  transform-origin: left;
}

.boot-bg {
  position: absolute;
  inset: -12%;
  background:
    radial-gradient(circle at 70% 35%, rgba(242, 239, 0, 0.1), transparent 28%),
    radial-gradient(circle at 28% 72%, rgba(43, 125, 118, 0.08), transparent 32%),
    radial-gradient(circle at 78% 78%, rgba(180, 81, 30, 0.08), transparent 30%),
    #141414;
  filter: blur(22px);
}

.boot-grid {
  position: absolute;
  inset: 0;
  background-image:
    linear-gradient(rgba(255, 255, 255, 0.035) 1px, transparent 1px),
    linear-gradient(90deg, rgba(255, 255, 255, 0.035) 1px, transparent 1px);
  background-size: 52px 52px;
  opacity: 0.48;
  mask-image: radial-gradient(circle at 64% 38%, #000 0, transparent 72%);
}

.boot-rail {
  position: absolute;
  top: 0;
  bottom: 0;
  left: 20px;
  width: 8px;
  background: #2b2b2b;
}

.boot-rail span {
  display: block;
  width: 100%;
  height: var(--boot-progress);
  background: var(--accent);
  transition: height 0.1s linear;
}

.boot-counter {
  position: absolute;
  top: 15%;
  left: clamp(52px, 4.4vw, 64px);
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
}

.boot-counter::before {
  width: 8px;
  height: 36px;
  margin-bottom: 4px;
  background: var(--accent);
  border-radius: 2px;
  content: "";
}

.boot-kicker,
.boot-deco {
  color: #828277;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: 0.14em;
  line-height: 1.2;
}

.boot-value {
  color: var(--accent);
  font-family: var(--font-display);
  font-size: clamp(64px, 6.4vw, 92px);
  font-weight: 700;
  letter-spacing: -0.02em;
  line-height: 0.78;
  font-variant-numeric: tabular-nums;
}

.boot-value small {
  margin-left: 0.08em;
  font-family: var(--font-mono);
  font-size: 0.38em;
  letter-spacing: 0;
}

.boot-brand {
  position: absolute;
  top: 36%;
  left: 64.45%;
  display: flex;
  align-items: center;
  gap: clamp(16px, 1.6vw, 24px);
  transform: translateY(-50%);
}

.boot-mark {
  position: relative;
  display: block;
  width: clamp(72px, 6.4vw, 94px);
  height: clamp(72px, 6.4vw, 94px);
  border: 2px solid #f2f2e9;
}

.boot-mark::before {
  position: absolute;
  inset: 10px;
  border: 1px solid rgba(242, 242, 233, 0.55);
  content: "";
}

.boot-mark::after {
  position: absolute;
  top: -8px;
  left: 50%;
  width: 1px;
  height: calc(100% + 16px);
  background: var(--accent);
  content: "";
  transform: rotate(45deg);
}

.boot-mark i {
  position: absolute;
  right: 8px;
  bottom: 8px;
  width: 12px;
  height: 12px;
  background: var(--accent);
}

.boot-brand-copy {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.boot-brand-copy strong {
  color: #f2f2e9;
  font-family: var(--font-display);
  font-size: clamp(42px, 4vw, 62px);
  font-weight: 800;
  letter-spacing: 0.04em;
  line-height: 0.9;
}

.boot-brand-copy small {
  color: #a7a79c;
  font-family: var(--font-cn-text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.16em;
}

.boot-bottom {
  position: absolute;
  bottom: 52px;
  left: 64.45%;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 12px;
  width: min(430px, 36vw);
}

.boot-rule {
  width: 100%;
  height: 1px;
  background: linear-gradient(90deg, rgba(255, 255, 255, 0.48), rgba(255, 255, 255, 0));
}

.boot-slogan {
  color: #ddddd2;
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
}

.boot-triangle {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 14px;
  height: 14px;
  background: var(--accent);
  clip-path: polygon(0 0, 100% 100%, 0 100%);
}

.boot-screen.is-leaving {
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.25s ease 0.9s;
}

.boot-screen.is-leaving::after {
  transform: scaleX(1);
  transition: transform 0.6s cubic-bezier(1, 0, 0.7, 1);
}

@media (max-width: 760px) {
  .boot-screen::before {
    inset: 10px;
  }

  .boot-rail {
    top: auto;
    right: 24px;
    bottom: 56px;
    left: 24px;
    width: auto;
    height: 6px;
  }

  .boot-rail span {
    width: var(--boot-progress);
    height: 100%;
    transition: width 0.1s linear;
  }

  .boot-counter {
    top: auto;
    bottom: 82px;
    left: 24px;
    flex-direction: row;
    align-items: flex-end;
    gap: 12px;
  }

  .boot-counter::before {
    width: 28px;
    height: 6px;
    margin: 0 0 12px;
    border-radius: 0;
  }

  .boot-kicker {
    display: none;
  }

  .boot-value {
    font-size: 54px;
  }

  .boot-deco {
    margin-bottom: 8px;
    font-size: 8px;
  }

  .boot-brand {
    top: 36%;
    left: 50%;
    flex-direction: column;
    gap: 16px;
    transform: translate(-50%, -50%);
    text-align: center;
  }

  .boot-mark {
    width: 74px;
    height: 74px;
  }

  .boot-brand-copy {
    align-items: center;
    gap: 5px;
  }

  .boot-brand-copy strong {
    font-size: 36px;
  }

  .boot-brand-copy small {
    font-size: 10px;
  }

  .boot-bottom {
    right: 24px;
    bottom: 22px;
    left: 24px;
    width: auto;
    gap: 8px;
    text-align: center;
    align-items: center;
  }

  .boot-slogan {
    font-size: 8px;
    letter-spacing: 0.08em;
  }

  .boot-triangle {
    display: none;
  }
}

@media (prefers-reduced-motion: reduce) {
  .boot-screen {
    display: none;
  }
}
</style>
