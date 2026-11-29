<script setup>
import { computed } from 'vue'

const props = defineProps({
  blocks: {
    type: Array,
    default: () => [],
  },
})

const emit = defineEmits(['jump'])

const entries = computed(() =>
  props.blocks.map((block, index) => ({
    ...block,
    ordinal: String(index).padStart(2, '0'),
    shortDate: shortDate(block.timestamp),
    isHead: index === props.blocks.length - 1,
  })),
)

function shortDate(timestamp) {
  const date = new Date(Number(timestamp))
  if (Number.isNaN(date.getTime())) return '--.--'
  return `${String(date.getMonth() + 1).padStart(2, '0')}.${String(date.getDate()).padStart(2, '0')}`
}
</script>

<template>
  <div class="block-timeline" aria-label="区块时间轴">
    <div class="timeline-head">
      <span class="timeline-kicker">只追加 / 账本索引</span>
      <span class="timeline-range">
        <b>{{ String(blocks.length).padStart(2, '0') }}</b>
        <span>区块</span>
      </span>
    </div>

    <div class="timeline-track" role="list">
      <button
        v-for="(entry, index) in entries"
        :key="entry.index"
        type="button"
        class="timeline-item"
        :class="{ 'is-head': entry.isHead }"
        :aria-label="`跳到区块 ${entry.index}，${entry.shortDate}`"
        :aria-current="entry.isHead ? 'true' : undefined"
        role="listitem"
        @click="emit('jump', entry.index)"
      >
        <span class="timeline-node" aria-hidden="true"></span>
        <span class="timeline-index">{{ String(index).padStart(2, '0') }}</span>
        <span class="timeline-date">{{ entry.shortDate }}</span>
        <span v-if="entry.isHead" class="timeline-now">最新</span>
      </button>
    </div>
  </div>
</template>

<style scoped>
.block-timeline {
  position: relative;
  z-index: 3;
  margin: 0 0 22px;
  padding: 0 0 10px;
  border-bottom: 1px solid var(--line);
}

.timeline-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 9px;
}

.timeline-kicker {
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.06em;
}

.timeline-range {
  display: flex;
  align-items: baseline;
  gap: 5px;
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.timeline-range b {
  color: var(--amber);
  font-size: 12px;
}

.timeline-track {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.timeline-track::before {
  position: absolute;
  top: 8px;
  right: 0;
  left: 0;
  z-index: 0;
  height: 1px;
  background: var(--line);
  content: "";
  pointer-events: none;
}

.timeline-track::-webkit-scrollbar {
  display: none;
}

.timeline-item {
  position: relative;
  z-index: 1;
  display: flex;
  flex: 0 0 100px;
  flex-direction: column;
  align-items: flex-start;
  gap: 3px;
  min-width: 84px;
  padding: 3px 9px 7px 10px;
  color: var(--muted);
  text-align: left;
  background: transparent;
  border: 0;
  border-left: 1px solid var(--line);
  cursor: pointer;
}

.timeline-item:first-child {
  border-left: 0;
}

.timeline-item::before {
  position: absolute;
  top: -1px;
  right: 8px;
  left: 10px;
  height: 1px;
  background: transparent;
  content: "";
  transition: background 0.16s ease;
}

.timeline-item:hover {
  color: var(--text);
  background: rgba(247, 244, 234, 0.5);
}

.timeline-item:hover::before {
  background: var(--line-bright);
}

.timeline-node {
  width: 5px;
  height: 5px;
  margin-bottom: 2px;
  background: var(--muted);
}

.timeline-index {
  color: var(--text);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.timeline-date {
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.timeline-now {
  position: absolute;
  top: 1px;
  right: 6px;
  padding: 2px 4px;
  color: var(--line-bright);
  background: var(--accent);
  font-family: var(--font-cn-text);
  font-size: 7px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.timeline-item.is-head {
  color: var(--line-bright);
  background: var(--accent);
}

.timeline-item.is-head .timeline-node {
  width: 9px;
  height: 9px;
  margin-top: -2px;
  margin-left: -2px;
  background: var(--line-bright);
  border: 1px solid var(--line-bright);
  transform: rotate(45deg);
}

.timeline-item.is-head .timeline-index,
.timeline-item.is-head .timeline-date {
  color: var(--line-bright);
}

@media (max-width: 760px) {
  .block-timeline {
    margin-bottom: 14px;
    padding-bottom: 7px;
  }

  .timeline-head {
    margin-bottom: 6px;
  }

  .timeline-kicker {
    font-size: 8px;
  }

  .timeline-item {
    flex-basis: 80px;
    min-width: 72px;
    padding: 3px 6px 5px 7px;
  }

  .timeline-item::before {
    left: 7px;
    right: 5px;
  }

  .timeline-index {
    font-size: 9px;
  }

  .timeline-date {
    font-size: 8px;
  }

  .timeline-now {
    right: 4px;
  }
}

@media (max-width: 520px) {
  .timeline-item {
    flex: 1 1 0;
    min-width: 0;
    flex-basis: 0;
    padding: 3px 4px 5px 5px;
  }

  .timeline-item::before {
    right: 3px;
    left: 5px;
  }

  .timeline-date {
    font-size: 7.5px;
  }

  .timeline-now {
    right: 2px;
    font-size: 5.5px;
  }
}
</style>
