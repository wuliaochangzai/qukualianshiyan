<script setup>
import { nextTick, onBeforeUnmount, ref } from 'vue'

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

const emit = defineEmits(['navigate'])
const menuOpen = ref(false)
const menuRef = ref(null)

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
}

function onDialogClose() {
  menuOpen.value = false
  document.documentElement.classList.remove('menu-open')
}

function choose(id) {
  go(id)
  closeMenu()
}

function chooseStore(id) {
  if (props.activeSection === id) {
    return
  }
  go(id)
}

onBeforeUnmount(() => {
  document.documentElement.classList.remove('menu-open')
})
</script>

<template>
  <header class="site-header">
    <nav class="global-nav" aria-label="全局导航">
      <div class="global-inner">
        <button
          class="global-logo"
          type="button"
          aria-label="黑曜，回到总览"
          @click="go('overview')"
        >
          <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <rect
              x="6.5"
              y="4"
              width="11"
              height="16"
              rx="3"
              stroke="currentColor"
              stroke-width="1.5"
            />
            <path
              d="M9.5 9h5M9.5 12h5M9.5 15h3"
              stroke="currentColor"
              stroke-width="1.3"
              stroke-linecap="round"
            />
          </svg>
        </button>

        <div class="global-links">
          <button
            v-for="section in sections"
            :key="section.id"
            type="button"
            :aria-current="activeSection === section.id ? 'true' : undefined"
            @click="go(section.id)"
          >
            {{ section.label }}
          </button>
        </div>

        <div class="global-actions">
          <span class="global-status" :class="{ 'is-online': connected }">
            <i aria-hidden="true"></i>
            {{ connected ? '已连接' : '未连接' }}
          </span>

          <button
            class="global-icon"
            type="button"
            aria-label="搜索区块账本"
            title="区块账本"
            @click="go('ledger')"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="11" cy="11" r="6.5" stroke="currentColor" stroke-width="1.6" />
              <path d="m16 16 4 4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" />
            </svg>
          </button>

          <button
            class="global-icon"
            type="button"
            aria-label="打开节点网络"
            title="节点网络"
            @click="go('nodes')"
          >
            <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <circle cx="6" cy="7" r="2.4" stroke="currentColor" stroke-width="1.5" />
              <circle cx="18" cy="7" r="2.4" stroke="currentColor" stroke-width="1.5" />
              <circle cx="12" cy="17" r="2.4" stroke="currentColor" stroke-width="1.5" />
              <path
                d="M8.3 8.1 10.6 15M15.7 8.1 13.4 15M8.4 7h7.2"
                stroke="currentColor"
                stroke-width="1.4"
                stroke-linecap="round"
              />
            </svg>
          </button>

          <button
            class="global-menu-button"
            type="button"
            aria-label="打开菜单"
            :aria-expanded="menuOpen"
            @click="openMenu"
          >
            <span></span>
            <span></span>
          </button>
        </div>
      </div>
    </nav>

    <div class="store-nav">
      <div class="store-inner">
        <button class="store-title" type="button" @click="go('overview')">
          链上观测台
        </button>

        <nav class="store-links" aria-label="观测台导航">
          <button
            v-for="section in sections"
            :key="section.id"
            type="button"
            :class="{ 'is-active': activeSection === section.id }"
            :aria-current="activeSection === section.id ? 'page' : undefined"
            @click="chooseStore(section.id)"
          >
            {{ section.label }}
          </button>
        </nav>

        <button class="store-help" type="button" @click="go('sync')">
          需要帮助？<span>查看连接指南</span>
        </button>
      </div>
    </div>
  </header>

  <dialog ref="menuRef" class="mobile-menu" aria-label="站点菜单" @close="onDialogClose">
    <div class="mobile-menu-top">
      <span class="mobile-brand">链上观测台</span>
      <button class="mobile-close" type="button" aria-label="关闭菜单" @click="closeMenu">
        <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="m6 6 12 12M18 6 6 18"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
      </button>
    </div>

    <nav class="mobile-links" aria-label="移动端站点导航">
      <button
        v-for="section in sections"
        :key="section.id"
        type="button"
        :class="{ 'is-active': activeSection === section.id }"
        @click="choose(section.id)"
      >
        <span>{{ section.label }}</span>
        <span class="mobile-index">{{ section.index }}</span>
      </button>
    </nav>

    <div class="mobile-foot">
      <span class="mobile-status" :class="{ 'is-online': connected }">
        <i aria-hidden="true"></i>
        {{ connected ? '节点已连接' : '节点未连接' }}
      </span>
      <span>P2P / {{ currentP2p }}</span>
    </div>
  </dialog>
</template>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 100;
}

/* ---------- global nav ---------- */

.global-nav {
  color: #f5f5f7;
  background: rgba(22, 22, 23, 0.8);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  backdrop-filter: saturate(180%) blur(20px);
}

.global-inner {
  display: flex;
  align-items: center;
  gap: 28px;
  width: min(1120px, calc(100% - 40px));
  height: 44px;
  margin-inline: auto;
}

.global-logo {
  display: grid;
  flex: none;
  place-items: center;
  width: 24px;
  height: 24px;
  color: #f5f5f7;
  opacity: 0.82;
  transition: opacity 0.2s var(--ease);
}

.global-logo:hover {
  opacity: 1;
}

.global-logo svg {
  width: 20px;
  height: 20px;
}

.global-links {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 30px;
}

.global-links button {
  color: #f5f5f7;
  font-size: 12px;
  font-weight: 400;
  line-height: 1;
  letter-spacing: -0.01em;
  opacity: 0.82;
  transition: opacity 0.2s var(--ease);
}

.global-links button:hover,
.global-links button[aria-current='true'] {
  opacity: 1;
}

.global-actions {
  display: flex;
  flex: none;
  align-items: center;
  gap: 18px;
}

.global-status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: #f5f5f7;
  font-size: 11px;
  opacity: 0.62;
}

.global-status i {
  width: 6px;
  height: 6px;
  background: #86868b;
  border-radius: 50%;
}

.global-status.is-online i {
  background: #30d158;
  box-shadow: 0 0 0 3px rgba(48, 209, 88, 0.14);
}

.global-icon {
  display: grid;
  place-items: center;
  width: 22px;
  height: 22px;
  color: #f5f5f7;
  opacity: 0.82;
  transition: opacity 0.2s var(--ease);
}

.global-icon:hover {
  opacity: 1;
}

.global-icon svg {
  width: 18px;
  height: 18px;
}

.global-menu-button {
  display: none;
  flex-direction: column;
  justify-content: center;
  gap: 5px;
  width: 24px;
  height: 24px;
  color: #f5f5f7;
}

.global-menu-button span {
  width: 17px;
  height: 1.5px;
  background: currentColor;
  border-radius: 2px;
}

/* ---------- store nav ---------- */

.store-nav {
  background: rgba(255, 255, 255, 0.72);
  border-bottom: 1px solid rgba(0, 0, 0, 0.08);
  -webkit-backdrop-filter: saturate(180%) blur(20px);
  backdrop-filter: saturate(180%) blur(20px);
}

.store-inner {
  display: flex;
  align-items: center;
  gap: 30px;
  width: min(1120px, calc(100% - 40px));
  height: 52px;
  margin-inline: auto;
}

.store-title {
  flex: none;
  color: var(--ink);
  font-size: 21px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.01em;
}

.store-links {
  display: flex;
  flex: 1;
  align-items: stretch;
  gap: 26px;
  min-width: 0;
  overflow-x: auto;
  scrollbar-width: none;
}

.store-links::-webkit-scrollbar {
  display: none;
}

.store-links button {
  flex: none;
  padding: 19px 0 18px;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.3;
  white-space: nowrap;
  border-bottom: 1px solid transparent;
  transition: color 0.2s var(--ease);
}

.store-links button:hover {
  color: var(--ink);
}

.store-links button.is-active {
  color: var(--ink);
  font-weight: 500;
}

.store-help {
  display: inline-flex;
  flex: none;
  gap: 4px;
  color: var(--blue);
  font-size: 12px;
  line-height: 1.3;
}

.store-help:hover {
  text-decoration: underline;
}

/* ---------- mobile menu ---------- */

.mobile-menu {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  padding: 0;
  margin: 0;
  color: var(--ink);
  background: rgba(255, 255, 255, 0.98);
  border: 0;
  -webkit-backdrop-filter: saturate(180%) blur(24px);
  backdrop-filter: saturate(180%) blur(24px);
}

.mobile-menu::backdrop {
  background: rgba(0, 0, 0, 0.2);
}

.mobile-menu-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 24px;
  border-bottom: 1px solid var(--line-soft);
}

.mobile-brand {
  font-size: 21px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.mobile-close {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--ink-3);
  border-radius: 50%;
  transition:
    color 0.2s ease,
    background-color 0.2s ease;
}

.mobile-close:hover {
  color: var(--ink);
  background: var(--bg-gray);
}

.mobile-close:focus-visible {
  outline: 2px solid var(--blue-strong);
  outline-offset: 3px;
}

.mobile-close svg {
  width: 20px;
  height: 20px;
}

.mobile-links {
  display: flex;
  flex-direction: column;
  padding: 8px 24px;
}

.mobile-links button {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 2px;
  color: var(--ink);
  font-size: 28px;
  font-weight: 600;
  line-height: 1.2;
  letter-spacing: -0.02em;
  border-bottom: 1px solid var(--line-soft);
}

.mobile-links button.is-active {
  color: var(--blue);
}

.mobile-index {
  color: var(--ink-4);
  font-family: var(--mono);
  font-size: 11px;
  font-weight: 400;
  letter-spacing: 0;
}

.mobile-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 22px 24px;
  color: var(--ink-3);
  font-size: 12px;
  border-top: 1px solid var(--line-soft);
}

.mobile-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
}

.mobile-status i {
  width: 7px;
  height: 7px;
  background: var(--ink-4);
  border-radius: 50%;
}

.mobile-status.is-online i {
  background: var(--green);
}

/* ---------- responsive ---------- */

@media (max-width: 1000px) {
  .global-links {
    gap: 22px;
  }

  .store-inner {
    gap: 24px;
  }

  .store-links {
    gap: 20px;
  }
}

@media (max-width: 860px) {
  .global-links {
    display: none;
  }

  .global-menu-button {
    display: flex;
  }

  .global-inner {
    justify-content: space-between;
  }

  .global-actions {
    gap: 16px;
    margin-left: auto;
  }

  .store-inner {
    gap: 18px;
  }

  .store-help span {
    display: none;
  }
}

@media (max-width: 640px) {
  .global-icon {
    display: none;
  }

  .store-help {
    display: none;
  }

  .store-title {
    font-size: 19px;
  }

  .store-inner {
    height: 48px;
  }

  .store-links button {
    padding: 16px 0 15px;
  }

  .mobile-links button {
    font-size: 24px;
  }
}
</style>
