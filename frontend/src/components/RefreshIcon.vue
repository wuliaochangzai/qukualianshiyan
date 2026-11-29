<script setup>
defineProps({
  spinning: {
    type: Boolean,
    default: false,
  },
})
</script>

<template>
  <svg
    class="refresh-icon"
    :class="{ 'is-spinning': spinning }"
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
  >
    <path
      d="M20.5 11.5a8.5 8.5 0 1 1-2.2-5.7"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
    />
    <path
      d="M20.5 4v5.5H15"
      stroke="currentColor"
      stroke-width="1.8"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
  </svg>
</template>

<style scoped>
.refresh-icon {
  flex: none;
  transition: transform 0.2s ease;
}

.refresh-icon.is-spinning {
  animation: refresh-spin 0.85s linear infinite;
}

@keyframes refresh-spin {
  to {
    transform: rotate(360deg);
  }
}

@media (prefers-reduced-motion: reduce) {
  .refresh-icon.is-spinning {
    animation-duration: 2.4s;
  }
}
</style>
