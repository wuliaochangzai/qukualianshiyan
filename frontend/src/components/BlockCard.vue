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

const indexLabel = computed(() => String(props.block.index ?? 0).padStart(3, '0'))

const dataText = computed(() => {
  const data = props.block.data
  if (data == null || data === '') {
    return '空区块'
  }
  if (typeof data === 'string') {
    return data
  }
  try {
    return JSON.stringify(data)
  } catch {
    return String(data)
  }
})

const previousHash = computed(() => String(props.block.previousHash ?? ''))

const isoTime = computed(() => {
  const date = new Date(props.block.timestamp)
  return Number.isNaN(date.getTime()) ? '' : date.toISOString()
})

const shortPrevious = computed(() => {
  const value = previousHash.value
  if (!value) {
    return '—'
  }
  if (value.length <= 26) {
    return value
  }
  return `${value.slice(0, 14)}…${value.slice(-8)}`
})
</script>

<template>
  <article
    :id="`block-${block.index}`"
    class="block-card"
    :class="{ 'is-latest': isLatest }"
    :aria-labelledby="`block-title-${block.index}`"
  >
    <header class="block-top">
      <span class="block-label">
        BLOCK <span class="block-index">{{ indexLabel }}</span>
        <span v-if="isLatest" class="block-flag">最新</span>
      </span>
      <time class="block-time" :datetime="isoTime || undefined">
        {{ formatTimestamp(block.timestamp) }}
      </time>
    </header>

    <h3 :id="`block-title-${block.index}`" class="block-data">{{ dataText }}</h3>

    <div class="hash-field">
      <span class="field-label">区块哈希</span>
      <code class="hash-code">{{ block.hash || '—' }}</code>
    </div>

    <dl class="block-meta">
      <div class="meta-wide">
        <dt>前序哈希</dt>
        <dd>
          <code :title="previousHash">{{ shortPrevious }}</code>
        </dd>
      </div>
      <div>
        <dt>随机数</dt>
        <dd>{{ block.nonce ?? '—' }}</dd>
      </div>
      <div>
        <dt>算法</dt>
        <dd>SHA-256</dd>
      </div>
    </dl>
  </article>
</template>

<style scoped>
.block-card {
  display: flex;
  flex-direction: column;
  height: 100%;
  padding: 30px;
  background: #fff;
  border: 1px solid var(--line-soft);
  border-radius: var(--radius);
  scroll-margin-top: 124px;
  transition:
    transform 0.35s var(--ease),
    box-shadow 0.35s var(--ease);
}

.block-card:hover {
  transform: translateY(-2px);
  box-shadow: 0 16px 38px rgba(0, 0, 0, 0.07);
}

.block-card.is-latest {
  color: #f5f5f7;
  background: var(--ink);
  border-color: transparent;
  box-shadow: 0 20px 48px rgba(0, 0, 0, 0.16);
}

.block-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
}

.block-label {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-3);
  font-family: var(--mono);
  font-size: 10px;
  letter-spacing: 0.08em;
}

.is-latest .block-label {
  color: #a1a1a6;
}

.block-index {
  color: var(--ink);
  font-family: var(--mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.is-latest .block-index {
  color: #f5f5f7;
}

.block-flag {
  padding: 2px 8px;
  color: #fff;
  font-family: var(--font);
  font-size: 10px;
  font-weight: 500;
  letter-spacing: 0;
  background: var(--blue-strong);
  border-radius: var(--pill);
}

.block-time {
  flex: none;
  color: var(--ink-4);
  font-size: 11px;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.is-latest .block-time {
  color: #86868b;
}

.block-data {
  display: -webkit-box;
  overflow: hidden;
  margin: 24px 0 0;
  color: var(--ink);
  font-size: 24px;
  font-weight: 600;
  line-height: 1.25;
  letter-spacing: -0.02em;
  overflow-wrap: anywhere;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
}

.is-latest .block-data {
  color: #f5f5f7;
}

.hash-field {
  display: grid;
  gap: 5px;
  margin-top: 22px;
  padding: 12px 14px;
  background: var(--bg-gray);
  border-radius: 10px;
}

.is-latest .hash-field {
  background: rgba(255, 255, 255, 0.08);
}

.field-label {
  color: var(--ink-4);
  font-family: var(--mono);
  font-size: 9px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.is-latest .field-label {
  color: #86868b;
}

.hash-code {
  display: block;
  color: var(--ink-2);
  font-family: var(--mono);
  font-size: 10.5px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}

.is-latest .hash-code {
  color: #d2d2d7;
}

.block-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 16px;
  padding-top: 20px;
  margin: auto 0 0;
  border-top: 1px solid var(--line-soft);
}

.block-meta > div {
  min-width: 0;
}

.block-meta .meta-wide {
  grid-column: 1 / -1;
}

.block-meta dt {
  margin-bottom: 3px;
  color: var(--ink-4);
  font-size: 10px;
  letter-spacing: 0.02em;
}

.block-meta dd {
  overflow: hidden;
  margin: 0;
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 500;
  line-height: 1.4;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.block-meta code {
  font-size: 11px;
}

.is-latest .block-meta {
  border-top-color: rgba(255, 255, 255, 0.12);
}

.is-latest .block-meta dt {
  color: #86868b;
}

.is-latest .block-meta dd {
  color: #d2d2d7;
}

@media (max-width: 734px) {
  .block-card {
    padding: 24px;
  }

  .block-data {
    font-size: 22px;
  }

  .block-top {
    align-items: flex-start;
    flex-direction: column;
    gap: 8px;
  }

  .block-time {
    order: -1;
  }
}
</style>
