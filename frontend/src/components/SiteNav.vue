<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  sections: {
    type: Array,
    required: true,
  },
  activeSection: {
    type: String,
    default: 'overview',
  },
  currentP2p: {
    type: String,
    default: '—',
  },
  connected: {
    type: Boolean,
    default: false,
  },
})

const buildChars = computed(() => '构建 01'.split(''))

const emit = defineEmits(['navigate'])
const menuOpen = ref(false)
const menuRef = ref(null)
const menuButtonRef = ref(null)

function go(id) {
  emit('navigate', id)
}

async function openMenu() {
  menuOpen.value = true
  document.documentElement.classList.add('menu-open')
  await nextTick()
  menuRef.value?.showModal()
}

function closeMenu() {
  menuOpen.value = false
  document.documentElement.classList.remove('menu-open')
  if (menuRef.value?.open) {
    menuRef.value.close()
  }
  menuButtonRef.value?.focus()
}

function onDialogClose() {
  menuOpen.value = false
  document.documentElement.classList.remove('menu-open')
}

function choose(id) {
  go(id)
  closeMenu()
}

onBeforeUnmount(() => {
  document.documentElement.classList.remove('menu-open')
})
</script>

<template>
  <aside class="site-rail" aria-label="章节导航">
    <button class="rail-logo" type="button" aria-label="回到顶部" @click="go('overview')">
      <span class="logo-square" aria-hidden="true"></span>
    </button>

    <nav class="rail-nav">
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        class="rail-item"
        :class="{ 'is-active': activeSection === section.id }"
        :aria-current="activeSection === section.id ? 'true' : undefined"
        :aria-label="`${section.label} / ${section.en}`"
        @click="go(section.id)"
      >
        <span class="rail-index">{{ section.index }}</span>
        <span class="rail-icon" aria-hidden="true">
          <svg v-if="section.id === 'overview'" viewBox="0 0 24 24">
            <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z" />
          </svg>
          <svg v-else-if="section.id === 'nodes'" viewBox="0 0 24 24">
            <circle cx="6" cy="7" r="2.5" />
            <circle cx="18" cy="7" r="2.5" />
            <circle cx="12" cy="17" r="2.5" />
            <path d="M8.5 7h7M7.4 9.2l3.2 5.6M16.6 9.2l-3.2 5.6" />
          </svg>
          <svg v-else-if="section.id === 'sync'" viewBox="0 0 24 24">
            <path d="M5 9a7 7 0 0 1 11.8-3L19 8" />
            <path d="M19 4v4h-4M19 15a7 7 0 0 1-11.8 3L5 16" />
            <path d="M5 20v-4h4" />
          </svg>
          <svg v-else-if="section.id === 'ledger'" viewBox="0 0 24 24">
            <path d="M4 5h16M4 10h16M4 15h10M4 20h7" />
            <path d="M18 14l2 2-2 2" />
          </svg>
          <svg v-else viewBox="0 0 24 24">
            <path d="M12 5v14M5 12h14" />
          </svg>
        </span>
        <span class="rail-text">
          <span class="rail-label">{{ section.label }}</span>
          <span class="rail-en">{{ section.en }}</span>
        </span>
      </button>
    </nav>

    <div class="rail-foot">
      <div class="foot-live-block">
        <span class="rail-foot-line" aria-hidden="true"></span>
        <span class="rail-live">
          <i :class="{ 'is-on': connected }" aria-hidden="true"></i>
          实时
        </span>
      </div>
      <div class="foot-vertical">
        <span class="rail-build">
          <span
            v-for="(char, index) in buildChars"
            :key="`build-${index}`"
            class="foot-char"
            :style="{ '--char-index': index }"
          >{{ char === ' ' ? '\u00a0' : char }}</span>
        </span>
      </div>
      <div class="foot-horizontal" aria-hidden="true">
        <span>构建 01</span>
      </div>
    </div>
  </aside>

  <header class="mobile-bar">
    <button class="mobile-logo" type="button" aria-label="回到顶部" @click="go('overview')">
      <span class="logo-square" aria-hidden="true"></span>
      <span>黑曜</span>
    </button>

    <div class="mobile-actions">
      <span class="mobile-p2p">P2P / {{ currentP2p }}</span>
      <button class="mobile-ledger" type="button" @click="go('ledger')">区块账本</button>
      <button
        ref="menuButtonRef"
        class="mobile-menu-button"
        type="button"
        aria-label="打开章节菜单"
        :aria-expanded="menuOpen"
        @click="openMenu"
      >
        <span></span><span></span><span></span>
      </button>
    </div>
  </header>

  <dialog ref="menuRef" class="mobile-dialog" aria-label="章节菜单" @close="onDialogClose">
    <div class="mobile-dialog-head">
      <span class="mobile-dialog-brand">黑曜 / 链上控制台</span>
      <button type="button" class="mobile-close" aria-label="关闭菜单" @click="closeMenu">×</button>
    </div>

    <nav class="mobile-dialog-nav">
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        class="mobile-dialog-item"
        :class="{ 'is-active': activeSection === section.id }"
        @click="choose(section.id)"
      >
        <span class="mobile-dialog-index">{{ section.index }}</span>
        <span class="mobile-dialog-label">{{ section.label }}</span>
        <span class="mobile-dialog-en">{{ section.en }}</span>
        <span class="mobile-dialog-arrow" aria-hidden="true">↗</span>
      </button>
    </nav>

    <div class="mobile-dialog-foot">
      <span>当前节点 / P2P {{ currentP2p }}</span>
      <span :class="{ 'is-on': connected }">{{ connected ? '已连接' : '未连接' }}</span>
    </div>
  </dialog>
</template>

<style scoped>
.site-rail {
  position: fixed;
  inset: 3px auto 0 0;
  z-index: 55;
  display: flex;
  flex-direction: column;
  width: 64px;
  overflow: hidden;
  color: var(--text);
  background: var(--panel);
  border-right: 1px solid var(--line-bright);
  box-shadow: 0 0 0 rgba(23, 25, 20, 0);
  transition:
    width 0.38s cubic-bezier(0.22, 1, 0.36, 1),
    box-shadow 0.3s ease;
}

.site-rail:hover {
  width: 248px;
  box-shadow: 14px 0 32px rgba(23, 25, 20, 0.14);
}

.rail-logo {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  width: 100%;
  padding: 14px 0 12px;
  color: var(--text);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}

.logo-square {
  position: relative;
  display: block;
  width: 30px;
  height: 30px;
  background: var(--panel);
  border: 1px solid var(--line-bright);
}

.logo-square::before,
.logo-square::after {
  position: absolute;
  content: "";
}

.logo-square::before {
  inset: 5px;
  border: 1px solid var(--line-bright);
}

.logo-square::after {
  top: 50%;
  left: 0;
  width: 100%;
  height: 1px;
  background: var(--line-bright);
  transform: rotate(-45deg);
}

.rail-nav {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: stretch;
  padding-top: 8px;
}

.rail-item {
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 4px;
  min-height: 64px;
  padding: 7px 0 6px;
  overflow: hidden;
  color: var(--muted);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
  transition: color 0.18s ease, background 0.18s ease;
}

.rail-item::before {
  position: absolute;
  inset: 0 auto 0 0;
  width: 0;
  background: var(--accent);
  content: "";
  transition: width 0.18s ease;
}

.rail-item:hover {
  color: var(--text);
  background: var(--panel-soft);
}

.rail-item.is-active {
  color: var(--accent);
  background: var(--line-bright);
}

.rail-item.is-active::before {
  width: 3px;
}

.rail-index {
  position: absolute;
  top: 5px;
  left: 5px;
  font-family: var(--font-mono);
  font-size: 7px;
  letter-spacing: 0.04em;
  opacity: 0.65;
}

.rail-icon {
  display: grid;
  flex: none;
  width: 20px;
  height: 20px;
  margin-top: 7px;
  margin-left: 22px;
  place-items: center;
}

.rail-icon svg {
  width: 100%;
  height: 100%;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
  stroke-linecap: square;
  stroke-linejoin: miter;
}

.rail-icon svg path:first-child:not(:only-child) {
  fill: none;
}

.rail-text {
  position: absolute;
  top: 50%;
  left: 54px;
  display: flex;
  flex-direction: column;
  gap: 3px;
  width: 170px;
  pointer-events: none;
  text-align: left;
  opacity: 0;
  transform: translate(-7px, -50%);
  transition:
    opacity 0.18s ease 0.06s,
    transform 0.3s cubic-bezier(0.22, 1, 0.36, 1);
}

.site-rail:hover .rail-text {
  opacity: 1;
  transform: translate(0, -50%);
}

.rail-label {
  max-width: none;
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  line-height: 1.2;
  text-align: left;
  white-space: nowrap;
}

.rail-en {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 8.5px;
  letter-spacing: 0.12em;
  line-height: 1;
  white-space: nowrap;
  transition: color 0.18s ease;
}

.rail-item:hover .rail-en,
.rail-item:focus-visible .rail-en {
  color: var(--muted);
}

.rail-item.is-active .rail-en {
  color: var(--accent);
}

.rail-foot {
  position: relative;
  flex: 0 0 150px;
  width: 100%;
  height: 150px;
  overflow: hidden;
  border-top: 1px solid var(--line);
  font-family: var(--font-cn-text);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.foot-live-block {
  position: absolute;
  top: 9px;
  left: 18px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 5px;
  transform: translateY(0);
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

.site-rail:hover .foot-live-block {
  transform: translateY(92px);
}

.rail-foot-line {
  width: 20px;
  height: 2px;
  background: var(--accent);
}

.rail-live {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--text);
  font-family: var(--font-cn-text);
  font-size: 10.5px;
  font-weight: 700;
  white-space: nowrap;
}

.rail-live i {
  width: 5px;
  height: 5px;
  background: var(--muted);
  border-radius: 50%;
}

.rail-live i.is-on {
  background: var(--cyan);
  box-shadow: 0 0 8px rgba(43, 125, 118, 0.6);
}

.foot-vertical {
  position: absolute;
  top: 42px;
  left: 18px;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 7px;
  transform: translateY(0);
  transition: transform 0.55s cubic-bezier(0.22, 1, 0.36, 1);
}

.site-rail:hover .foot-vertical {
  transform: translateY(92px);
}

.foot-char {
  display: inline-block;
  transition:
    opacity 0.1s ease,
    transform 0.16s ease;
}

.site-rail:hover .foot-vertical .foot-char {
  opacity: 0;
  transform: translateY(4px);
  transition-delay: calc(var(--char-index) * 14ms);
}

.rail-p2p {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 7px;
  writing-mode: vertical-rl;
}

.rail-build {
  color: var(--muted-deep);
  font-family: var(--font-cn-text);
  font-size: 7.5px;
  writing-mode: vertical-rl;
}

.foot-horizontal {
  position: absolute;
  top: 104px;
  left: 58px;
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--muted);
  font-size: 8.5px;
  white-space: nowrap;
  opacity: 0;
  clip-path: inset(0 100% 0 0);
  transform: translateX(-8px);
  transition:
    opacity 0.16s ease,
    clip-path 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.3s,
    transform 0.45s cubic-bezier(0.22, 1, 0.36, 1) 0.3s;
}

.site-rail:hover .foot-horizontal {
  opacity: 1;
  clip-path: inset(0 0 0 0);
  transform: translateX(0);
}

.foot-horizontal span:last-child {
  color: var(--muted-deep);
}

.mobile-bar {
  display: none;
}

.mobile-dialog {
  width: 100%;
  max-width: none;
  height: 100%;
  max-height: none;
  margin: 0;
  padding: 0;
  color: var(--text);
  background: var(--panel);
  border: 0;
}

.mobile-dialog::backdrop {
  background: rgba(18, 19, 15, 0.72);
}

.mobile-dialog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: 58px;
  padding: 0 20px;
  color: var(--accent);
  background: var(--line-bright);
  border-bottom: 3px solid var(--accent);
}

.mobile-dialog-brand {
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.12em;
}

.mobile-close {
  width: 38px;
  height: 38px;
  color: var(--accent);
  background: transparent;
  border: 1px solid rgba(242, 239, 0, 0.4);
  font-size: 25px;
  line-height: 1;
  cursor: pointer;
}

.mobile-dialog-nav {
  display: flex;
  flex-direction: column;
  padding: 12px 20px;
}

.mobile-dialog-item {
  display: grid;
  grid-template-columns: 38px 1fr auto 22px;
  gap: 8px;
  align-items: center;
  padding: 17px 0;
  color: var(--text);
  text-align: left;
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
}

.mobile-dialog-item.is-active {
  color: var(--line-bright);
}

.mobile-dialog-item.is-active .mobile-dialog-index {
  color: var(--line-bright);
  background: var(--accent);
}

.mobile-dialog-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 30px;
  height: 24px;
  font-family: var(--font-mono);
  font-size: 10px;
  background: var(--panel-soft);
}

.mobile-dialog-label {
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.03em;
}

.mobile-dialog-en {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.mobile-dialog-arrow {
  font-size: 17px;
}

.mobile-dialog-foot {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin: 12px 20px;
  padding-top: 12px;
  color: var(--muted);
  border-top: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 10px;
}

.mobile-dialog-foot .is-on {
  color: var(--cyan);
}

@media (max-width: 1179px) {
  .site-rail {
    display: none;
  }

  .mobile-bar {
    position: sticky;
    top: 0;
    z-index: 55;
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 52px;
    padding: 0 12px 0 16px;
    background: rgba(247, 244, 234, 0.97);
    border-bottom: 1px solid var(--line-bright);
  }

  .mobile-logo {
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 0;
    color: var(--text);
    background: transparent;
    border: 0;
    font-family: var(--font-display);
    font-size: 13px;
    font-weight: 700;
    letter-spacing: 0.16em;
    cursor: pointer;
  }

  .mobile-logo .logo-square {
    width: 26px;
    height: 26px;
  }

  .mobile-actions {
    display: flex;
    align-items: center;
    gap: 9px;
  }

  .mobile-p2p {
    color: var(--muted);
    font-family: var(--font-mono);
    font-size: 9px;
    letter-spacing: 0.04em;
  }

  .mobile-ledger {
    height: 30px;
    padding: 0 10px;
    color: var(--accent);
    background: var(--line-bright);
    border: 1px solid var(--line-bright);
    font-family: var(--font-mono);
    font-size: 10px;
    font-weight: 700;
    cursor: pointer;
  }

  .mobile-menu-button {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 4px;
    width: 34px;
    height: 30px;
    padding: 0 5px;
    background: transparent;
    border: 1px solid var(--line-bright);
    cursor: pointer;
  }

  .mobile-menu-button span {
    display: block;
    width: 100%;
    height: 2px;
    background: var(--line-bright);
  }
}

@media (max-width: 520px) {
  .mobile-p2p {
    display: none;
  }

  .mobile-bar {
    height: 48px;
  }

  .mobile-dialog-label {
    font-size: 19px;
  }
}
</style>
