<script setup>
</script>

<template>
  <div class="cursor-aura" aria-hidden="true">
    <span class="cursor-aura-spot"></span>
    <span class="cursor-aura-ring"></span>
  </div>
</template>

<style scoped>
.cursor-aura {
  position: fixed;
  inset: 0;
  z-index: 1;
  overflow: hidden;
  pointer-events: none;
  opacity: 0;
  transition: opacity 0.45s ease;
}

:global(html.has-pointer) .cursor-aura {
  opacity: 1;
}

.cursor-aura-spot {
  position: absolute;
  top: var(--pointer-y, 50%);
  left: var(--pointer-x, 50%);
  width: 520px;
  height: 520px;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(var(--accent-rgb), 0.18) 0%,
    rgba(43, 125, 118, 0.08) 38%,
    transparent 70%
  );
  filter: blur(10px);
  transform: translate(-50%, -50%);
}

.cursor-aura-ring {
  position: absolute;
  top: var(--pointer-y, 50%);
  left: var(--pointer-x, 50%);
  width: 62px;
  height: 62px;
  border: 1px solid rgba(23, 25, 20, 0.22);
  border-radius: 50%;
  transform: translate(-50%, -50%);
  opacity: 0.55;
}

.cursor-aura-ring::after {
  position: absolute;
  inset: 8px;
  border: 1px dashed rgba(23, 25, 20, 0.18);
  border-radius: 50%;
  content: "";
  animation: aura-orbit 7s linear infinite;
}

@keyframes aura-orbit {
  to {
    transform: rotate(360deg);
  }
}

@media (pointer: coarse), (prefers-reduced-motion: reduce) {
  .cursor-aura {
    display: none;
  }
}
</style>
