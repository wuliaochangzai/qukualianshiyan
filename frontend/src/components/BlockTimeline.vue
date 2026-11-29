<script setup>
import { computed, nextTick, ref, watch } from 'vue'

const props = defineProps({
  blocks: {
    type: Array,
    required: true,
  },
})

defineEmits(['jump'])

const track = ref(null)

const latestIndex = computed(() =>
  props.blocks.reduce((max, block) => Math.max(max, Number(block.index) || 0), 0),
)

function indexLabel(index) {
  return String(index ?? 0).padStart(3, '0')
}

function scrollToLatest(behavior = 'smooth') {
  const element = track.value
  if (!element) {
    return
  }
  element.scrollTo({ left: element.scrollWidth, behavior })
}

watch(
  () => props.blocks.length,
  async () => {
    await nextTick()
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    scrollToLatest(reduced ? 'auto' : 'smooth')
  },
  { flush: 'post' },
)
</script>

<template>
  <nav class="timeline" aria-label="区块快速索引">
    <span class="timeline-label">快速跳转</span>

    <div ref="track" class="timeline-track">
      <button
        v-for="block in blocks"
        :key="block.index"
        type="button"
        class="timeline-pill"
        :class="{ 'is-latest': Number(block.index) === latestIndex }"
        :aria-label="`跳转到区块 ${block.index}`"
        @click="$emit('jump', block.index)"
      >
        <span class="timeline-dot" aria-hidden="true"></span>
        <span class="timeline-number">#{{ indexLabel(block.index) }}</span>
      </button>
    </div>

    <span class="timeline-count">共 {{ blocks.length }} 个</span>
  </nav>
</template>

<style scoped>
.timeline {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 10px 12px 10px 20px;
  margin-bottom: 30px;
  background: var(--bg-gray);
  border-radius: var(--pill);
}

.timeline-label {
  flex: none;
  color: var(--ink-4);
  font-size: 11px;
  letter-spacing: 0.02em;
}

.timeline-track {
  display: flex;
  flex: 1;
  gap: 8px;
  min-width: 0;
  padding: 2px;
  overflow-x: auto;
  scrollbar-width: none;
  scroll-behavior: smooth;
}

.timeline-track::-webkit-scrollbar {
  display: none;
}

.timeline-pill {
  display: inline-flex;
  flex: none;
  align-items: center;
  gap: 7px;
  height: 30px;
  padding: 0 13px;
  color: var(--ink-3);
  font-family: var(--mono);
  font-size: 11px;
  line-height: 1;
  background: #fff;
  border-radius: var(--pill);
  transition:
    color 0.2s var(--ease),
    background-color 0.2s var(--ease),
    box-shadow 0.2s var(--ease);
}

.timeline-pill:hover {
  color: var(--ink);
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
}

.timeline-pill.is-latest {
  color: #f5f5f7;
  background: var(--ink);
}

.timeline-dot {
  width: 5px;
  height: 5px;
  background: var(--green);
  border-radius: 50%;
}

.timeline-pill.is-latest .timeline-dot {
  box-shadow: 0 0 0 3px rgba(48, 209, 88, 0.18);
}

.timeline-number {
  letter-spacing: 0.02em;
}

.timeline-count {
  flex: none;
  padding-right: 8px;
  color: var(--ink-4);
  font-size: 11px;
  white-space: nowrap;
}

@media (max-width: 734px) {
  .timeline {
    padding-left: 14px;
    border-radius: var(--radius);
  }

  .timeline-label,
  .timeline-count {
    display: none;
  }

  .timeline-track {
    gap: 6px;
  }
}
</style>
