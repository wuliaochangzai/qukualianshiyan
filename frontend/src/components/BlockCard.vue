<script setup>
import { computed } from 'vue'
import { formatTimestamp } from '../utils/format'

const props = defineProps({
  block: {
    type: Object,
    required: true,
  },
  isLatest: {
    type: Boolean,
    default: false,
  },
})

const paddedIndex = computed(() => String(props.block.index ?? 0).padStart(2, '0'))
const isGenesis = computed(() => Number(props.block.index) === 0)
const formattedTimestamp = computed(() => formatTimestamp(props.block.timestamp))

const dataText = computed(() => {
  const { data } = props.block
  if (typeof data === 'string') {
    return data
  }
  if (data == null) {
    return '—'
  }
  try {
    return JSON.stringify(data)
  } catch {
    return String(data)
  }
})

const nonceText = computed(() => props.block.nonce ?? '—')

const shortHash = computed(() => {
  const hash = String(props.block.hash || '')
  return hash ? `${hash.slice(0, 14)}…` : '无哈希'
})
</script>

<template>
  <article
    v-reveal
    :id="`block-${block.index}`"
    class="ledger-entry"
    :class="{ 'is-genesis': isGenesis, 'is-latest': isLatest }"
  >
    <div class="entry-rail" aria-hidden="true">
      <span class="entry-order">{{ paddedIndex }}</span>
      <span class="entry-node"></span>
      <span class="entry-line"></span>
    </div>

    <div v-tilt class="entry-panel" :data-watermark="paddedIndex">
      <span class="entry-glow" aria-hidden="true"></span>
      <span class="entry-corner corner-tl" aria-hidden="true"></span>
      <span class="entry-corner corner-tr" aria-hidden="true"></span>
      <span class="entry-corner corner-bl" aria-hidden="true"></span>
      <span class="entry-corner corner-br" aria-hidden="true"></span>

      <header class="entry-head">
        <div class="entry-identity">
          <span class="entry-hash">#</span>
          <span class="entry-index">{{ block.index }}</span>
          <span v-if="isGenesis" class="entry-tag">创世</span>
          <span v-if="isLatest" class="entry-tag entry-tag-head">最新</span>
        </div>

        <time class="entry-time" :datetime="String(block.timestamp)">
          {{ formattedTimestamp }}
        </time>
      </header>

      <div class="entry-fields">
        <div class="entry-field field-wide">
          <span class="field-label">区块哈希 <em>SHA-256</em></span>
          <code class="field-value hash-value" :title="block.hash">{{ block.hash || '—' }}</code>
        </div>

        <div class="entry-field field-wide">
          <span class="field-label">前一哈希 <em>链接</em></span>
          <code class="field-value hash-value prev-value" :title="block.previousHash">
            {{ block.previousHash || '—' }}
          </code>
        </div>

        <div class="entry-field data-field">
          <span class="field-label">数据 <em>负载</em></span>
          <span class="field-value data-value">{{ dataText }}</span>
        </div>

        <div class="entry-field nonce-field">
          <span class="field-label">随机数 <em>证明</em></span>
          <span class="field-value nonce-value">{{ nonceText }}</span>
        </div>
      </div>

      <footer class="entry-foot">
        <span>区块 / {{ paddedIndex }}</span>
        <span class="entry-foot-hash">{{ shortHash }}</span>
      </footer>
    </div>
  </article>
</template>

<style scoped>
.ledger-entry {
  display: grid;
  grid-template-columns: 54px minmax(0, 1fr);
  gap: 16px;
  min-width: 0;
  scroll-margin-top: 24px;
}

.ledger-entry.is-reveal-ready {
  opacity: 0;
  transform: translateX(-18px);
}

.ledger-entry.is-revealed {
  opacity: 1;
  transform: none;
  transition:
    opacity 0.7s var(--ease-reveal),
    transform 0.7s var(--ease-reveal);
  transition-delay: var(--reveal-delay, 0ms);
}

.entry-rail {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: 22px;
}

.entry-order {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.14em;
}

.entry-node {
  position: relative;
  z-index: 1;
  width: 9px;
  height: 9px;
  margin-top: 12px;
  background: var(--bg);
  border: 1px solid var(--line-bright);
  box-shadow: 0 0 0 4px rgba(23, 25, 20, 0.08);
  transform: rotate(45deg);
}

.is-genesis .entry-node {
  background: var(--accent);
  border-color: var(--line-bright);
  box-shadow:
    0 0 0 4px rgba(var(--accent-rgb), 0.24),
    0 0 14px rgba(var(--accent-rgb), 0.35);
}

.entry-line {
  width: 1px;
  flex: 1;
  margin-top: 10px;
  background: linear-gradient(to bottom, var(--line-bright), var(--line) 45%, transparent);
}

.ledger-entry:last-child .entry-line {
  display: none;
}

.entry-panel {
  position: relative;
  min-width: 0;
  overflow: hidden;
  background: var(--panel);
  border: 1px solid var(--line-bright);
  border-radius: 0;
  box-shadow: 4px 4px 0 rgba(23, 25, 20, 0.14);
  transform: perspective(900px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition:
    border-color 0.2s ease,
    box-shadow 0.2s ease,
    transform 0.18s ease-out,
    translate 0.18s ease-out,
    background-color 0.2s ease;
}

.entry-corner {
  position: absolute;
  z-index: 3;
  width: 11px;
  height: 11px;
  opacity: 0.55;
  pointer-events: none;
  transition: border-color 0.18s ease, opacity 0.18s ease;
}

.corner-tl {
  top: 6px;
  left: 6px;
  border-top: 2px solid var(--line-bright);
  border-left: 2px solid var(--line-bright);
}

.corner-tr {
  top: 6px;
  right: 6px;
  border-top: 2px solid var(--line-bright);
  border-right: 2px solid var(--line-bright);
}

.corner-bl {
  bottom: 6px;
  left: 6px;
  border-bottom: 2px solid var(--line-bright);
  border-left: 2px solid var(--line-bright);
}

.corner-br {
  right: 6px;
  bottom: 6px;
  border-right: 2px solid var(--line-bright);
  border-bottom: 2px solid var(--line-bright);
}

.entry-panel:hover .entry-corner,
.is-latest .entry-corner {
  border-color: var(--amber);
  opacity: 1;
}

.entry-glow {
  position: absolute;
  inset: 0;
  z-index: 0;
  background: radial-gradient(
    420px circle at var(--glow-x, 50%) var(--glow-y, 50%),
    rgba(var(--accent-rgb), 0.2),
    transparent 56%
  );
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.24s ease;
}

.entry-panel:hover .entry-glow,
.entry-panel.is-tilting .entry-glow {
  opacity: 1;
}

.entry-head,
.entry-fields,
.entry-foot {
  position: relative;
  z-index: 1;
}

.entry-panel::before {
  position: absolute;
  top: -1px;
  left: -1px;
  z-index: 2;
  width: 24px;
  height: 24px;
  border-top: 3px solid var(--accent);
  border-left: 3px solid var(--accent);
  content: "";
}

.entry-panel::after {
  position: absolute;
  right: 14px;
  bottom: -34px;
  color: rgba(20, 22, 17, 0.035);
  font-family: var(--font-display);
  font-size: 148px;
  font-weight: 700;
  letter-spacing: -0.08em;
  line-height: 1;
  pointer-events: none;
  content: attr(data-watermark);
}

.entry-panel:hover {
  background-color: #f7f7ef;
  border-color: var(--line-bright);
  box-shadow: 6px 6px 0 rgba(23, 25, 20, 0.18);
  translate: -1px -1px;
}

.is-genesis .entry-panel {
  border-color: var(--line-bright);
}

.is-latest .entry-panel {
  border-color: var(--line-bright);
  box-shadow:
    6px 6px 0 var(--accent),
    6px 6px 0 1px var(--line-bright);
}

.is-latest .entry-panel:hover {
  box-shadow:
    8px 8px 0 var(--accent),
    8px 8px 0 1px var(--line-bright);
}

.is-latest .entry-node {
  background: var(--accent);
  border-color: var(--line-bright);
  box-shadow:
    0 0 0 4px rgba(var(--accent-rgb), 0.3),
    0 0 16px rgba(var(--accent-rgb), 0.42);
}

.entry-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 20px 24px 18px;
  color: #f1f2e7;
  background: var(--line-bright);
  border-bottom: 1px solid var(--line-bright);
}

.entry-identity {
  display: flex;
  align-items: baseline;
  gap: 8px;
  min-width: 0;
}

.entry-hash {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 20px;
  line-height: 1;
}

.entry-index {
  color: #f4f5e9;
  font-family: var(--font-display);
  font-size: 48px;
  font-weight: 700;
  letter-spacing: -0.05em;
  line-height: 0.78;
}

.entry-tag {
  margin-left: 8px;
  padding: 4px 8px;
  color: var(--accent);
  font-family: var(--font-cn-text);
  font-size: 10.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  border: 1px solid rgba(var(--accent-rgb), 0.5);
  background: rgba(var(--accent-rgb), 0.08);
}

.entry-tag-head {
  color: var(--line-bright);
  background: var(--accent);
  border-color: var(--accent);
}

.entry-time {
  color: #c7ccbd;
  font-family: var(--font-mono);
  font-size: 13px;
  letter-spacing: 0.01em;
  white-space: nowrap;
}

.entry-fields {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 180px;
  background: var(--panel);
}

.entry-field {
  min-width: 0;
  padding: 17px 24px;
  border-bottom: 1px solid var(--line);
}

.field-wide {
  grid-column: 1 / -1;
}

.data-field {
  border-right: 1px solid var(--line);
}

.field-label {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 10px;
  color: var(--text-dim);
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.05em;
  line-height: 1.3;
}

.field-label em {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 8px;
  font-style: normal;
  letter-spacing: 0.06em;
}

.field-value {
  display: block;
  min-width: 0;
  font-size: 14px;
  line-height: 1.55;
}

.hash-value {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: clamp(12.5px, 1.05vw, 14.5px);
  letter-spacing: -0.01em;
  overflow-wrap: anywhere;
}

.prev-value {
  color: #8f4c26;
}

.data-value {
  color: var(--text);
  font-size: 17px;
  font-weight: 600;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}

.nonce-value {
  color: var(--cyan);
  font-family: var(--font-mono);
  font-size: 16px;
  font-variant-numeric: tabular-nums;
}

.entry-foot {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 24px;
  color: var(--muted);
  background: var(--panel-soft);
  border-top: 1px solid var(--line);
  font-family: var(--font-cn-text);
  font-size: 10.5px;
  letter-spacing: 0.06em;
}

.entry-foot-hash {
  color: #70766a;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

@media (max-width: 760px) {
  .ledger-entry {
    grid-template-columns: 34px minmax(0, 1fr);
    gap: 8px;
  }

  .entry-order {
    display: none;
  }

  .entry-head {
    padding: 17px 16px 14px;
  }

  .entry-index {
    font-size: 38px;
  }

  .entry-time {
    font-size: 11px;
  }

  .entry-field {
    padding: 14px 16px;
  }

  .entry-foot {
    padding: 9px 16px;
  }
}

@media (max-width: 560px) {
  .ledger-entry {
    grid-template-columns: 22px minmax(0, 1fr);
    gap: 6px;
  }

  .entry-rail {
    padding-top: 20px;
  }

  .entry-node {
    width: 7px;
    height: 7px;
    margin-top: 10px;
  }

  .entry-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 10px;
  }

  .entry-fields {
    grid-template-columns: 1fr;
  }

  .data-field {
    border-right: 0;
  }

  .entry-time {
    white-space: normal;
  }

  .entry-panel::after {
    font-size: 100px;
    right: 8px;
    bottom: -24px;
  }
}
/* --------------------------------------------------------------------------
   Ledger motion layer
   -------------------------------------------------------------------------- */
.entry-panel::before {
  transition:
    width 0.22s ease,
    height 0.22s ease;
}

.entry-panel:hover::before {
  width: 44px;
  height: 44px;
}

.entry-head {
  position: relative;
  overflow: hidden;
}

.entry-head > * {
  position: relative;
  z-index: 1;
}

.entry-head::after {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -30%;
  z-index: 0;
  width: 22%;
  background: linear-gradient(90deg, transparent, rgba(var(--accent-rgb), 0.18), transparent);
  pointer-events: none;
  content: "";
  transform: skewX(-16deg);
}

.entry-panel:hover .entry-head::after {
  animation: header-sweep 0.7s ease-out;
}

.block-enter-active,
.block-leave-active {
  transition:
    opacity 0.35s ease,
    transform 0.35s cubic-bezier(0.18, 0.8, 0.25, 1);
}

.block-enter-from,
.block-leave-to {
  opacity: 0;
  transform: translateX(-10px);
}

.block-move {
  transition: transform 0.45s cubic-bezier(0.18, 0.8, 0.25, 1);
}

@media (prefers-reduced-motion: reduce) {
  .ledger-entry.is-reveal-ready,
  .ledger-entry.is-revealed {
    opacity: 1;
    transform: none;
    transition: none;
  }

  .entry-panel {
    transform: none;
  }
}

@keyframes header-sweep {
  0% {
    left: -30%;
    opacity: 0;
  }

  18% {
    opacity: 1;
  }

  100% {
    left: 118%;
    opacity: 0;
  }
}
</style>
