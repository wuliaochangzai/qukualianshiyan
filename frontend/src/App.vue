<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AnimatedNumber from './components/AnimatedNumber.vue'
import BlockCard from './components/BlockCard.vue'
import BlockTimeline from './components/BlockTimeline.vue'
import RefreshIcon from './components/RefreshIcon.vue'
import SiteNav from './components/SiteNav.vue'
import { formatClock } from './utils/format'

const DEFAULT_API_PORT = 3001
const REQUEST_TIMEOUT = 2600
const AUTO_REFRESH_MS = 2000
const NODE_REFRESH_MS = 6000

const navSections = [
  { id: 'overview', index: '01', label: '总览', en: 'OVERVIEW' },
  { id: 'nodes', index: '02', label: '节点', en: 'NODES' },
  { id: 'sync', index: '03', label: '同步', en: 'SYNC' },
  { id: 'ledger', index: '04', label: '区块账本', en: 'LEDGER' },
  { id: 'add', index: '05', label: '添加节点', en: 'ADD NODE' },
]

const STORAGE_KEYS = {
  current: 'blockchain-viz:current-node',
  manual: 'blockchain-viz:manual-nodes',
  autoRefresh: 'blockchain-viz:auto-refresh',
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '0.0.0.0', '::1', '[::1]'])

function stripBrackets(host) {
  return host.replace(/^\[/, '').replace(/\]$/, '')
}

function normalizeHost(host) {
  const value = stripBrackets(String(host || '').trim()).replace(/^::ffff:/i, '')

  if (!value || LOOPBACK_HOSTS.has(value)) {
    return '127.0.0.1'
  }

  return value
}

function normalizeApiBase(rawValue) {
  if (rawValue == null || String(rawValue).trim() === '') {
    throw new Error('请输入节点地址')
  }

  let value = String(rawValue).trim()

  // 允许直接输入端口，例如 3002 或 :3002。
  if (/^\d+$/.test(value)) {
    const port = Number(value)
    if (port > 0 && port < 65536) {
      value = `localhost:${port}`
    }
  } else if (/^:\d+$/.test(value)) {
    value = `localhost${value}`
  }

  if (!/^https?:\/\//i.test(value)) {
    value = `http://${value}`
  }

  let url
  try {
    url = new URL(value)
  } catch {
    throw new Error('节点地址格式不正确')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error('只支持 HTTP 或 HTTPS 节点')
  }

  const host = normalizeHost(url.hostname)
  const defaultPort = url.protocol === 'https:' ? '443' : '80'
  const port = url.port && url.port !== defaultPort ? `:${url.port}` : ''
  const printableHost = host.includes(':') ? `[${host}]` : host

  return `${url.protocol}//${printableHost}${port}`
}

function portOf(base) {
  try {
    const url = new URL(base)
    return url.port || (url.protocol === 'https:' ? '443' : '80')
  } catch {
    return ''
  }
}

function buildPeerBase(host, apiPort) {
  const normalizedHost = normalizeHost(host)
  const printableHost = normalizedHost.includes(':') ? `[${normalizedHost}]` : normalizedHost
  return normalizeApiBase(`http://${printableHost}:${apiPort}`)
}

function loadManualBases() {
  const values = []

  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEYS.manual) || '[]')
    if (Array.isArray(stored)) {
      values.push(...stored)
    }
  } catch {
    // A corrupt localStorage value should never prevent the page from loading.
  }

  const params = new URLSearchParams(window.location.search)
  const fromQuery = params.get('nodes')
  if (fromQuery) {
    values.push(...fromQuery.split(','))
  }

  const bases = []
  for (const value of values) {
    try {
      const base = normalizeApiBase(value)
      if (!bases.includes(base)) {
        bases.push(base)
      }
    } catch {
      // Ignore stale or invalid stored entries.
    }
  }

  return bases
}

function loadInitialBase(manualBases) {
  const params = new URLSearchParams(window.location.search)
  const candidates = [params.get('api'), localStorage.getItem(STORAGE_KEYS.current), manualBases[0]]

  for (const candidate of candidates) {
    if (!candidate) {
      continue
    }
    try {
      return normalizeApiBase(candidate)
    } catch {
      // Try the next candidate.
    }
  }

  const pageHost = normalizeHost(window.location.hostname)
  const printableHost = pageHost.includes(':') ? `[${pageHost}]` : pageHost
  return normalizeApiBase(`http://${printableHost}:${DEFAULT_API_PORT}`)
}

async function getJson(base, path, timeout = REQUEST_TIMEOUT) {
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), timeout)

  try {
    const response = await fetch(`${base}${path}`, {
      signal: controller.signal,
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    })

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`)
    }

    return await response.json()
  } finally {
    window.clearTimeout(timer)
  }
}

function describeError(error) {
  if (error?.name === 'AbortError') {
    return '请求超时'
  }
  if (error instanceof TypeError) {
    return '无法连接'
  }
  return error?.message || '未知错误'
}

async function probeNode(base) {
  try {
    const info = await getJson(base, '/nodeInfo')
    const apiPort = Number(info.apiPort) || Number(portOf(base))
    const blockCount = Number(info.blockCount)
    const peerCount = Number(info.peerCount)

    return {
      base,
      online: true,
      apiPort,
      p2pPort: info.p2pPort ?? null,
      blockCount: Number.isFinite(blockCount) ? blockCount : null,
      peerCount: Number.isFinite(peerCount) ? peerCount : null,
      error: '',
      isCurrent: false,
      pending: false,
    }
  } catch (error) {
    return {
      base,
      online: false,
      apiPort: Number(portOf(base)),
      p2pPort: null,
      blockCount: null,
      peerCount: null,
      error: describeError(error),
      isCurrent: false,
      pending: false,
    }
  }
}

const manualBases = ref(loadManualBases())
const currentBase = ref(loadInitialBase(manualBases.value))
const nodes = ref([])
const chain = ref([])
const chainError = ref('')
const chainLoading = ref(false)
const chainBusy = ref(false)
const refreshingNodes = ref(false)
const initializing = ref(true)
const autoRefresh = ref(localStorage.getItem(STORAGE_KEYS.autoRefresh) !== 'false')
const lastUpdated = ref('')
const showAddNode = ref(false)
const newNodeAddress = ref('')
const addNodeError = ref('')
const addingNode = ref(false)
const addNodeInput = ref(null)
const activeSection = ref('overview')

let autoTimer = null
let nodesRequestId = 0
let chainRequestId = 0
let lastNodesRefresh = 0
let sectionTicking = false

const currentNode = computed(
  () => nodes.value.find((node) => node.base === currentBase.value) || null,
)

const connectionState = computed(() => {
  if (initializing.value && nodes.value.length === 0) {
    return { text: '连接中', tone: 'pending' }
  }
  if (currentNode.value?.online) {
    return { text: '已连接', tone: 'online' }
  }
  return { text: '未连接', tone: 'offline' }
})

const currentP2pLabel = computed(() => {
  if (!currentNode.value?.online) {
    return '—'
  }
  const { p2pPort } = currentNode.value
  return p2pPort == null || p2pPort === '' ? '未开启' : String(p2pPort)
})

const displayNodes = computed(() => {
  const available = [...nodes.value]

  if (available.length === 0) {
    return [
      {
        base: currentBase.value,
        apiPort: portOf(currentBase.value),
        p2pPort: null,
        blockCount: null,
        online: false,
        pending: initializing.value,
        error: '',
        isCurrent: true,
      },
    ]
  }

  return available.sort((a, b) => {
    const aPort = Number(a.apiPort || portOf(a.base)) || 0
    const bPort = Number(b.apiPort || portOf(b.base)) || 0
    return aPort - bPort
  })
})

const onlineNodeCount = computed(
  () => displayNodes.value.filter((node) => node.online).length,
)

const peerCount = computed(() => {
  const value = currentNode.value?.peerCount
  return Number.isFinite(Number(value)) ? Number(value) : null
})

const latestBlockIndex = computed(() => {
  if (chain.value.length === 0) {
    return '—'
  }
  return chain.value[chain.value.length - 1].index
})

const latestBlock = computed(() =>
  chain.value.length === 0 ? null : chain.value[chain.value.length - 1],
)

const latestHeadLabel = computed(() =>
  latestBlockIndex.value === '—' ? '—' : `#${latestBlockIndex.value}`,
)

const heroHash = computed(() => latestBlock.value?.hash || '等待链上数据…')

const heroData = computed(() => {
  const data = latestBlock.value?.data
  if (data == null) {
    return '等待链上数据'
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

const connectionHint = computed(() => {
  const port = portOf(currentBase.value)
  const p2pPort = currentNode.value?.p2pPort
  const openCommand = p2pPort ? `open ${p2pPort}` : 'open <P2P端口>'
  return `在 blockchaindemo 目录运行 npm start，然后执行 ${openCommand} 和 api ${port}。`
})

function nodeLabel(node) {
  return `节点 ${node.apiPort || portOf(node.base)}`
}

function nodeBlockText(node) {
  if (node.pending) {
    return '连接中'
  }
  if (!node.online) {
    return '离线'
  }
  if (node.blockCount == null) {
    return '— 区块'
  }
  return `${node.blockCount} 区块`
}

function saveManualBases() {
  try {
    localStorage.setItem(STORAGE_KEYS.manual, JSON.stringify(manualBases.value))
  } catch {
    // Persistence is best-effort.
  }
}

function updateCurrentNodeFromInfo(info, blockCount) {
  if (!info) {
    return
  }

  let node = nodes.value.find((item) => item.base === currentBase.value)

  if (!node) {
    node = {
      base: currentBase.value,
      online: true,
      apiPort: Number(info.apiPort) || Number(portOf(currentBase.value)),
      p2pPort: info.p2pPort ?? null,
      blockCount,
      peerCount: Number.isFinite(Number(info.peerCount)) ? Number(info.peerCount) : null,
      error: '',
      isCurrent: true,
      pending: false,
    }
    nodes.value = [...nodes.value, node]
    return
  }

  node.online = true
  node.apiPort = Number(info.apiPort) || node.apiPort
  node.p2pPort = info.p2pPort ?? null
  node.blockCount = blockCount
  if (Number.isFinite(Number(info.peerCount))) {
    node.peerCount = Number(info.peerCount)
  }
  node.error = ''
}

async function refreshNodes() {
  if (refreshingNodes.value) {
    return
  }

  const requestId = ++nodesRequestId
  refreshingNodes.value = true
  lastNodesRefresh = Date.now()

  const manualTargets = manualBases.value.filter((base) => base !== currentBase.value)
  const manualPromise = Promise.all(manualTargets.map((base) => probeNode(base)))

  try {
    const [currentSnapshot, remoteNodes] = await Promise.all([
      probeNode(currentBase.value),
      getJson(currentBase.value, '/nodes').catch(() => []),
    ])

    if (requestId !== nodesRequestId) {
      return
    }

    const bases = new Set([currentBase.value, ...manualBases.value])

    if (Array.isArray(remoteNodes)) {
      for (const item of remoteNodes) {
        const apiPort = Number(item?.apiPort)
        if (!apiPort) {
          continue
        }
        try {
          bases.add(buildPeerBase(item.host, apiPort))
        } catch {
          // Ignore malformed host entries from the backend.
        }
      }
    }

    const peerTargets = [...bases].filter(
      (base) => base !== currentBase.value && !manualTargets.includes(base),
    )

    const [manualSnapshots, peerSnapshots] = await Promise.all([
      manualPromise,
      Promise.all(peerTargets.map((base) => probeNode(base))),
    ])

    if (requestId !== nodesRequestId) {
      return
    }

    const snapshots = new Map()
    for (const snapshot of [currentSnapshot, ...manualSnapshots, ...peerSnapshots]) {
      snapshots.set(snapshot.base, snapshot)
    }

    nodes.value = [...snapshots.values()].map((snapshot) => ({
      ...snapshot,
      isCurrent: snapshot.base === currentBase.value,
    }))
    initializing.value = false
  } catch (error) {
    if (requestId === nodesRequestId) {
      console.error('刷新节点失败', error)
      initializing.value = false
    }
  } finally {
    if (requestId === nodesRequestId) {
      refreshingNodes.value = false
    }
  }
}

async function refreshChain({ silent = false } = {}) {
  if (chainBusy.value) {
    return
  }

  const requestId = ++chainRequestId
  chainBusy.value = true

  if (!silent) {
    chainLoading.value = true
  }

  try {
    const [blocks, info] = await Promise.all([
      getJson(currentBase.value, '/blocks'),
      getJson(currentBase.value, '/nodeInfo').catch(() => null),
    ])

    if (requestId !== chainRequestId) {
      return
    }

    if (!Array.isArray(blocks)) {
      throw new Error('后端返回的区块链数据格式不正确')
    }

    const sortedBlocks = [...blocks].sort(
      (a, b) => Number(a.index) - Number(b.index),
    )

    chain.value = sortedBlocks
    chainError.value = ''
    lastUpdated.value = formatClock()
    initializing.value = false

    if (info) {
      updateCurrentNodeFromInfo(info, sortedBlocks.length)
    } else {
      const node = nodes.value.find((item) => item.base === currentBase.value)
      if (node) {
        node.online = true
        node.blockCount = sortedBlocks.length
        node.error = ''
      }
    }

    // A new block usually means the peer nodes' heights changed too. Refresh
    // the matrix now instead of leaving the other cards at their old height.
    refreshNodes()
  } catch (error) {
    if (requestId !== chainRequestId) {
      return
    }

    const reason = describeError(error)
    chainError.value = `刷新区块链失败：${reason}`
    initializing.value = false

    const node = nodes.value.find((item) => item.base === currentBase.value)
    if (node) {
      node.online = false
      node.error = reason
    }
  } finally {
    if (requestId === chainRequestId) {
      chainBusy.value = false
      chainLoading.value = false
    }
  }
}

async function selectNode(node) {
  if (!node.online || node.base === currentBase.value) {
    return
  }

  currentBase.value = node.base
  try {
    localStorage.setItem(STORAGE_KEYS.current, node.base)
  } catch {
    // Persistence is best-effort.
  }

  chain.value = []
  chainError.value = ''
  lastUpdated.value = ''
  initializing.value = false

  // Invalidate any request that belongs to the previous node.
  chainRequestId += 1
  nodesRequestId += 1
  chainBusy.value = false
  refreshingNodes.value = false

  nodes.value = nodes.value.map((item) => ({
    ...item,
    isCurrent: item.base === currentBase.value,
  }))

  await Promise.allSettled([refreshChain(), refreshNodes()])
}

async function toggleAddNode() {
  showAddNode.value = !showAddNode.value
  addNodeError.value = ''

  if (!showAddNode.value) {
    newNodeAddress.value = ''
    return
  }

  await nextTick()
  addNodeInput.value?.focus()
}

async function addNode() {
  addNodeError.value = ''

  let base
  try {
    base = normalizeApiBase(newNodeAddress.value)
  } catch (error) {
    addNodeError.value = error.message
    return
  }

  const existing = nodes.value.find((node) => node.base === base)
  if (existing?.online) {
    showAddNode.value = false
    newNodeAddress.value = ''
    await selectNode(existing)
    return
  }

  addingNode.value = true

  try {
    const snapshot = await probeNode(base)

    if (!snapshot.online) {
      addNodeError.value = `连接失败：${snapshot.error}。请确认该节点已执行 api ${portOf(base)}。`
      return
    }

    if (!manualBases.value.includes(base)) {
      manualBases.value = [...manualBases.value, base]
      saveManualBases()
    }

    if (!nodes.value.some((node) => node.base === base)) {
      nodes.value = [...nodes.value, { ...snapshot, isCurrent: false }]
    }

    showAddNode.value = false
    newNodeAddress.value = ''
    await refreshNodes()

    const added = nodes.value.find((node) => node.base === base)
    if (added?.online) {
      await selectNode(added)
    }
  } finally {
    addingNode.value = false
  }
}

async function retry() {
  initializing.value = true
  await Promise.allSettled([refreshNodes(), refreshChain()])
  initializing.value = false
}

function syncAutoRefreshTimer() {
  if (autoTimer) {
    window.clearInterval(autoTimer)
    autoTimer = null
  }

  if (!autoRefresh.value) {
    return
  }

  autoTimer = window.setInterval(() => {
    if (document.visibilityState === 'visible') {
      refreshChain({ silent: true })
      if (Date.now() - lastNodesRefresh >= NODE_REFRESH_MS) {
        refreshNodes()
      }
    }
  }, AUTO_REFRESH_MS)
}

function handleVisibilityChange() {
  if (document.visibilityState === 'visible' && autoRefresh.value) {
    refreshChain({ silent: true })
    if (Date.now() - lastNodesRefresh >= NODE_REFRESH_MS) {
      refreshNodes()
    }
  }
}

async function bootstrap() {
  await Promise.allSettled([refreshNodes(), refreshChain()])
  initializing.value = false
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

async function scrollToSection(id) {
  let targetId = id

  if (id === 'add') {
    if (!showAddNode.value) {
      showAddNode.value = true
      addNodeError.value = ''
    }
    targetId = 'nodes'
    await nextTick()
    addNodeInput.value?.focus({ preventScroll: true })
  }

  const target = document.getElementById(targetId)
  if (!target) {
    return
  }

  activeSection.value = id === 'add' ? 'nodes' : id

  const top = targetId === 'overview'
    ? 0
    : target.getBoundingClientRect().top + window.scrollY - 104
  window.scrollTo({
    top,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

function handleNavigate(id) {
  scrollToSection(id)
}

function jumpToBlock(index) {
  const target = document.getElementById(`block-${index}`)
  if (!target) {
    return
  }

  activeSection.value = 'ledger'
  const top = target.getBoundingClientRect().top + window.scrollY - 124
  window.scrollTo({
    top,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

const SECTION_IDS = ['overview', 'nodes', 'sync', 'ledger']

function updateActiveSection() {
  let current = SECTION_IDS[0]

  for (const id of SECTION_IDS) {
    const element = document.getElementById(id)
    if (element && element.getBoundingClientRect().top <= 120) {
      current = id
    }
  }

  activeSection.value = current
}

function handleSectionScroll() {
  if (sectionTicking) {
    return
  }

  sectionTicking = true
  window.requestAnimationFrame(() => {
    sectionTicking = false
    updateActiveSection()
  })
}

function setupSectionObserver() {
  window.addEventListener('scroll', handleSectionScroll, { passive: true })
  updateActiveSection()
}

watch(autoRefresh, (enabled) => {
  try {
    localStorage.setItem(STORAGE_KEYS.autoRefresh, String(enabled))
  } catch {
    // Persistence is best-effort.
  }
  syncAutoRefreshTimer()
})

onMounted(() => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  syncAutoRefreshTimer()
  bootstrap()
  setupSectionObserver()
})

onBeforeUnmount(() => {
  if (autoTimer) {
    window.clearInterval(autoTimer)
  }
  window.removeEventListener('scroll', handleSectionScroll)
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div class="app">
    <SiteNav
      :sections="navSections"
      :active-section="activeSection"
      :current-p2p="currentP2pLabel"
      :connected="Boolean(currentNode?.online)"
      @navigate="handleNavigate"
    />

    <div class="promo-strip">
      <p>
        <span class="promo-tag">新功能</span>
        多节点实时切换现已上线。
        <button type="button" @click="scrollToSection('nodes')">查看节点网络 ›</button>
      </p>
    </div>

    <main class="page">
      <section id="overview" class="hero">
        <div class="hero-inner">
          <span class="hero-badge">
            <span class="status-dot" :class="`is-${connectionState.tone}`" aria-hidden="true"></span>
            {{ connectionState.text }} · 实时链上遥测
          </span>

          <h1 class="hero-title">区块链，<br class="hero-break" />一目了然。</h1>

          <p class="hero-sub">
            读取当前节点的账本，检查区块之间的链接，实时观察 P2P 网络的同步状态。
            只读、即时，无需配置。
          </p>

          <div class="hero-actions">
            <button class="button button-primary" type="button" @click="scrollToSection('ledger')">
              查看区块账本
            </button>
            <button class="link-arrow" type="button" @click="scrollToSection('nodes')">
              探索节点网络 <span aria-hidden="true">›</span>
            </button>
          </div>

          <p class="hero-note">只读数据 · 每 2 秒自动刷新 · {{ currentBase }}</p>
        </div>

        <div class="hero-stage" aria-hidden="true">
          <span class="stage-halo"></span>
          <div class="stage-card stage-card-back"></div>
          <article class="stage-card stage-card-front">
            <header class="stage-head">
              <span class="stage-eyebrow">最新区块</span>
              <span class="stage-index">{{ latestHeadLabel }}</span>
            </header>
            <p class="stage-data">{{ heroData }}</p>
            <p class="stage-hash">{{ heroHash }}</p>
            <dl class="stage-meta">
              <div>
                <dt>随机数</dt>
                <dd>{{ latestBlock?.nonce ?? '—' }}</dd>
              </div>
              <div>
                <dt>P2P</dt>
                <dd>{{ currentP2pLabel }}</dd>
              </div>
              <div>
                <dt>在线节点</dt>
                <dd>{{ onlineNodeCount }}</dd>
              </div>
            </dl>
          </article>
          <span class="stage-badge" :class="`is-${connectionState.tone}`">
            <span class="status-dot" :class="`is-${connectionState.tone}`"></span>
            {{ connectionState.text }}
          </span>
        </div>
      </section>

      <section class="section section-gray stats-section" aria-label="网络快照">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-kicker">网络快照</p>
              <h2>此刻，链上正在发生什么。</h2>
            </div>
            <p class="section-aside">实时读取 · 每 2 秒自动刷新</p>
          </div>

          <div class="stat-grid">
            <article class="stat-card">
              <span class="stat-label">链高度</span>
              <strong class="stat-value">
                <AnimatedNumber :value="chain.length" :pad="0" />
                <span class="stat-unit">区块</span>
              </strong>
              <p>从创世区块开始的完整长度。</p>
              <button class="card-link" type="button" @click="scrollToSection('ledger')">
                查看账本 <span aria-hidden="true">›</span>
              </button>
            </article>

            <article class="stat-card">
              <span class="stat-label">在线节点</span>
              <strong class="stat-value">
                <AnimatedNumber :value="onlineNodeCount" :pad="0" />
                <span class="stat-unit">/ {{ displayNodes.length }}</span>
              </strong>
              <p>当前可见并已响应的节点数量。</p>
              <button class="card-link" type="button" @click="scrollToSection('nodes')">
                浏览节点 <span aria-hidden="true">›</span>
              </button>
            </article>

            <article class="stat-card">
              <span class="stat-label">最新区块</span>
              <strong class="stat-value">
                <AnimatedNumber :value="latestBlockIndex" :pad="0" prefix="#" />
                <span class="stat-unit">区块</span>
              </strong>
              <p>最近一次被写入链上的区块高度。</p>
              <button class="card-link" type="button" @click="scrollToSection('ledger')">
                打开区块 <span aria-hidden="true">›</span>
              </button>
            </article>

            <article class="stat-card">
              <span class="stat-label">P2P 连接</span>
              <strong class="stat-value">
                <AnimatedNumber :value="peerCount ?? 0" :pad="0" />
                <span class="stat-unit">连接</span>
              </strong>
              <p>当前节点维持的对等网络连接数。</p>
              <button class="card-link" type="button" @click="scrollToSection('sync')">
                同步设置 <span aria-hidden="true">›</span>
              </button>
            </article>
          </div>
        </div>
      </section>

      <section id="nodes" class="section nodes-section" aria-labelledby="nodes-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-kicker">节点网络</p>
              <h2 id="nodes-title">
                每个节点，<span class="keep-together">同步同一条链。</span>
              </h2>
            </div>
            <div class="section-actions">
              <button
                class="link-arrow"
                type="button"
                :disabled="refreshingNodes"
                @click="refreshNodes"
              >
                <RefreshIcon :spinning="refreshingNodes" />
                {{ refreshingNodes ? '刷新中…' : '刷新节点' }}
              </button>
              <button class="button button-primary button-small" type="button" @click="toggleAddNode">
                {{ showAddNode ? '收起表单' : '添加节点' }}
              </button>
            </div>
          </div>

          <p class="section-lede">
            当前数据源为 <strong>{{ currentBase }}</strong>。
            {{ onlineNodeCount }} / {{ displayNodes.length }} 个节点在线，点击任意在线节点即可切换。
          </p>

          <div class="node-grid">
            <button
              v-for="node in displayNodes"
              :key="node.base"
              class="node-card"
              :class="{
                'is-active': node.base === currentBase,
                'is-offline': !node.online && !node.pending,
                'is-pending': node.pending,
              }"
              type="button"
              :disabled="!node.online || node.pending"
              :aria-pressed="node.base === currentBase"
              :aria-label="`${nodeLabel(node)}，${nodeBlockText(node)}`"
              :title="`${node.base}${node.error ? ` · ${node.error}` : ''}`"
              @click="selectNode(node)"
            >
              <span class="node-top">
                <span class="node-name">{{ nodeLabel(node) }}</span>
                <span class="node-status">
                  <span
                    class="status-dot"
                    :class="`is-${node.pending ? 'pending' : node.online ? 'online' : 'offline'}`"
                    aria-hidden="true"
                  ></span>
                  {{ node.pending ? '连接中' : node.online ? '在线' : '离线' }}
                </span>
              </span>

              <span class="node-blocks">{{ nodeBlockText(node) }}</span>
              <span class="node-meta">P2P / {{ node.p2pPort ?? '—' }} · {{ node.base }}</span>

              <span class="node-foot">
                <span v-if="node.base === currentBase" class="node-current">当前节点</span>
                <span v-else-if="node.online" class="node-switch">
                  切换到此节点 <span aria-hidden="true">›</span>
                </span>
                <span v-else class="node-unavailable">{{ node.pending ? '正在连接' : '暂不可用' }}</span>
              </span>
            </button>
          </div>

          <Transition name="panel">
            <div v-if="showAddNode" class="add-panel">
              <div class="add-copy">
                <h3>连接一个新节点</h3>
                <p>
                  输入通过 <code>api &lt;port&gt;</code> 启动的 HTTP API 地址，而不是 P2P 端口。
                  连接成功后会自动切换到该节点。
                </p>
              </div>

              <form class="add-form" @submit.prevent="addNode">
                <label class="sr-only" for="node-address">节点 API 地址</label>
                <input
                  id="node-address"
                  ref="addNodeInput"
                  v-model="newNodeAddress"
                  class="add-input"
                  type="text"
                  inputmode="url"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="localhost:3002"
                />
                <button class="button button-primary" type="submit" :disabled="addingNode">
                  {{ addingNode ? '连接中…' : '连接节点' }}
                </button>
                <button class="button button-ghost" type="button" @click="toggleAddNode">
                  取消
                </button>
              </form>
              <p v-if="addNodeError" class="form-error" role="alert">{{ addNodeError }}</p>
            </div>
          </Transition>
        </div>
      </section>

      <section id="sync" class="section section-gray sync-section" aria-labelledby="sync-title">
        <div class="container">
          <div class="sync-card">
            <div class="sync-copy">
              <p class="section-kicker">同步控制</p>
              <h2 id="sync-title">让账本保持最新。</h2>
              <p class="sync-lede">
                手动同步当前节点，或开启每 2 秒一次的自动刷新。数据始终只读，
                不会向链上写入任何内容。
              </p>

              <div class="sync-actions">
                <button
                  class="button button-primary"
                  type="button"
                  :disabled="chainLoading"
                  @click="refreshChain()"
                >
                  <RefreshIcon :spinning="chainLoading" />
                  {{ chainLoading ? '同步中…' : '同步区块链' }}
                </button>

                <label class="switch-row">
                  <span>自动刷新</span>
                  <input v-model="autoRefresh" class="sr-only" type="checkbox" />
                  <span class="switch" :class="{ 'is-on': autoRefresh }" aria-hidden="true">
                    <span></span>
                  </span>
                </label>
              </div>

              <p class="sync-meta">
                最近同步 {{ lastUpdated || '—' }} · {{ connectionState.text }} ·
                P2P / {{ currentP2pLabel }}
              </p>
            </div>

            <div class="sync-visual" aria-hidden="true">
              <div class="sync-ring">
                <div class="sync-ring-inner">
                  <strong>{{ chain.length }}</strong>
                  <span>区块已同步</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="ledger" class="section ledger-section" aria-labelledby="ledger-title">
        <div class="container">
          <div class="section-head">
            <div>
              <p class="section-kicker">区块账本</p>
              <h2 id="ledger-title">不可篡改的时间线。</h2>
            </div>
            <div class="ledger-tools">
              <span class="live-pill">
                <span
                  class="status-dot"
                  :class="`is-${connectionState.tone}`"
                  aria-hidden="true"
                ></span>
                {{ connectionState.text }}
              </span>
              <button
                class="icon-button"
                type="button"
                title="同步区块链"
                aria-label="同步区块链"
                :disabled="chainLoading"
                @click="refreshChain()"
              >
                <RefreshIcon :spinning="chainLoading" />
              </button>
            </div>
          </div>

          <p class="section-lede">
            {{ chain.length }} 个区块 · 最新 {{ latestHeadLabel }} ·
            SHA-256 只追加链接
          </p>

          <BlockTimeline v-if="chain.length > 0" :blocks="chain" @jump="jumpToBlock" />

          <div v-if="chainError && chain.length > 0" class="inline-alert" role="status">
            <span>{{ chainError }}，当前显示上一次成功读取的数据。</span>
            <button type="button" @click="refreshChain()">重试</button>
          </div>

          <section
            v-if="chainError && chain.length === 0"
            class="state-panel state-error"
            aria-live="polite"
          >
            <span class="state-mark" aria-hidden="true">!</span>
            <p class="state-kicker">连接中断</p>
            <h3>链路暂时不可用</h3>
            <p>{{ chainError }}</p>
            <code class="state-hint">{{ connectionHint }}</code>
            <button class="button button-primary" type="button" @click="retry">
              重新连接
            </button>
          </section>

          <section
            v-else-if="chain.length === 0 && (chainLoading || initializing)"
            class="state-panel state-loading"
            aria-live="polite"
          >
            <span class="spinner" aria-hidden="true"></span>
            <p class="state-kicker">正在同步</p>
            <h3>正在读取区块链数据…</h3>
            <p>首次连接节点可能需要几秒钟。</p>
          </section>

          <section v-else-if="chain.length === 0" class="state-panel" aria-live="polite">
            <span class="state-mark" aria-hidden="true">0</span>
            <p class="state-kicker">空账本</p>
            <h3>链上还没有区块</h3>
            <p>在 CLI 中执行 <code>mine &lt;data&gt;</code> 创建第一个区块。</p>
            <button class="button button-primary" type="button" @click="refreshChain()">
              重新读取
            </button>
          </section>

          <div v-else class="block-grid">
            <BlockCard
              v-for="block in chain"
              :key="block.hash || `${block.index}-${block.timestamp}`"
              :block="block"
              :is-latest="Number(block.index) === Number(latestBlockIndex)"
            />
          </div>
        </div>
      </section>
    </main>

    <footer class="site-footer">
      <div class="footer-inner">
        <p class="footer-note">
          本页面是区块链课程实验的一部分，仅用于读取和观察本地节点数据，
          不涉及真实资产、交易或投资建议。
        </p>

        <div class="footer-columns">
          <div class="footer-column">
            <h3>链上观测</h3>
            <ul>
              <li><button type="button" @click="scrollToSection('overview')">总览</button></li>
              <li><button type="button" @click="scrollToSection('ledger')">区块账本</button></li>
              <li><button type="button" @click="scrollToSection('nodes')">节点网络</button></li>
              <li><button type="button" @click="scrollToSection('sync')">同步控制</button></li>
            </ul>
          </div>

          <div class="footer-column">
            <h3>节点工具</h3>
            <ul>
              <li><button type="button" @click="toggleAddNode">添加节点</button></li>
              <li><button type="button" @click="refreshNodes">刷新节点</button></li>
              <li><button type="button" @click="refreshChain()">同步区块链</button></li>
              <li><button type="button" @click="scrollToSection('sync')">连接指南</button></li>
            </ul>
          </div>

          <div class="footer-column">
            <h3>关于</h3>
            <ul>
              <li><span>P2P 多节点实验</span></li>
              <li><span>Vue 3 · Vite · Express</span></li>
              <li><span>SHA-256 工作量证明</span></li>
              <li><span>只读区块浏览器</span></li>
            </ul>
          </div>

          <div class="footer-column">
            <h3>数据</h3>
            <ul>
              <li><span>当前节点 {{ currentBase }}</span></li>
              <li><span>最新区块 {{ latestHeadLabel }}</span></li>
              <li><span>P2P 端口 {{ currentP2pLabel }}</span></li>
              <li><span>在线节点 {{ onlineNodeCount }} / {{ displayNodes.length }}</span></li>
            </ul>
          </div>
        </div>

        <div class="footer-bottom">
          <p>Copyright © 2026 黑曜. 保留所有权利。</p>
          <p class="footer-legal">
            <span>隐私政策</span>
            <span>使用条款</span>
            <span>网站地图</span>
          </p>
          <p>中国大陆</p>
        </div>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.app {
  min-height: 100vh;
  background: var(--bg);
}

/* ---------- promo strip ---------- */

.promo-strip {
  padding: 12px 24px;
  background: var(--bg-gray);
  border-bottom: 1px solid var(--line-soft);
}

.promo-strip p {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin: 0 auto;
  color: var(--ink-2);
  font-size: 12px;
  line-height: 1.35;
  text-align: center;
}

.promo-tag {
  padding: 2px 7px;
  margin-right: 4px;
  color: var(--orange);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.02em;
  background: #fff;
  border-radius: 6px;
}

.promo-strip button {
  color: var(--blue);
  font-size: 12px;
}

.promo-strip button:hover {
  text-decoration: underline;
}

/* ---------- shared section rhythm ---------- */

.page {
  overflow: clip;
}

.section {
  padding: 88px 0;
  scroll-margin-top: 100px;
}

.section-gray {
  background: var(--bg-gray);
}

.section-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 32px;
  margin-bottom: 36px;
}

.section-kicker {
  margin: 0 0 10px;
  color: var(--blue);
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0;
}

.section-head h2,
.sync-copy h2 {
  margin: 0;
  color: var(--ink);
  font-size: clamp(32px, 4vw, 48px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: -0.015em;
}

.keep-together {
  white-space: nowrap;
}

.section-aside {
  margin: 0 0 6px;
  color: var(--ink-3);
  font-size: 14px;
  white-space: nowrap;
}

.section-lede {
  max-width: 760px;
  margin: -14px 0 32px;
  color: var(--ink-3);
  font-size: 16px;
  line-height: 1.5;
}

.section-lede strong {
  color: var(--ink-2);
  font-weight: 500;
  word-break: break-all;
}

.section-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
  padding-bottom: 4px;
}

/* ---------- buttons and links ---------- */

.button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 11px 23px;
  color: var(--ink);
  font-size: 17px;
  line-height: 1.2;
  background: var(--bg-gray);
  border-radius: var(--pill);
  transition:
    background-color 0.2s var(--ease),
    color 0.2s var(--ease),
    opacity 0.2s var(--ease);
}

.button-primary {
  color: #fff;
  background: var(--blue-strong);
}

.button-primary:hover {
  background: var(--blue-hover);
}

.button-primary:disabled {
  opacity: 0.45;
}

.button-ghost {
  color: var(--ink-2);
  background: transparent;
  border: 1px solid var(--line);
}

.button-ghost:hover {
  background: var(--bg-gray);
}

.button-small {
  min-height: 38px;
  padding: 8px 18px;
  font-size: 14px;
}

.link-arrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--blue);
  font-size: 16px;
  line-height: 1.3;
}

.link-arrow:hover {
  text-decoration: underline;
}

.link-arrow:disabled {
  color: var(--ink-4);
  text-decoration: none;
}

.link-arrow svg {
  width: 15px;
  height: 15px;
}

.link-arrow span[aria-hidden='true'] {
  position: relative;
  top: -1px;
  font-size: 18px;
  line-height: 1;
}

.card-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  margin-top: auto;
  color: var(--blue);
  font-size: 14px;
  text-align: left;
}

.card-link:hover {
  text-decoration: underline;
}

.card-link span {
  font-size: 17px;
  line-height: 1;
}

/* ---------- hero ---------- */

.hero {
  position: relative;
  padding: 76px 0 72px;
  background: linear-gradient(180deg, #ffffff 0%, #fbfbfd 55%, var(--bg-gray) 100%);
}

.hero-inner {
  width: min(840px, calc(100% - 48px));
  margin: 0 auto;
  text-align: center;
}

.hero-badge {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 13px;
  color: var(--ink-3);
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid var(--line-soft);
  border-radius: var(--pill);
  backdrop-filter: blur(12px);
}

.hero-title {
  margin: 22px 0 0;
  color: var(--ink);
  font-size: clamp(44px, 6.2vw, 76px);
  font-weight: 600;
  line-height: 1.04;
  letter-spacing: -0.025em;
}

.hero-break {
  display: none;
}

.hero-sub {
  max-width: 620px;
  margin: 22px auto 0;
  color: var(--ink-3);
  font-size: clamp(17px, 1.55vw, 21px);
  line-height: 1.42;
  letter-spacing: 0;
}

.hero-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 12px 26px;
  margin-top: 34px;
}

.hero-note {
  margin: 20px 0 0;
  color: var(--ink-4);
  font-size: 12px;
  line-height: 1.4;
  word-break: break-all;
}

.status-dot {
  display: inline-block;
  flex: none;
  width: 8px;
  height: 8px;
  background: var(--ink-4);
  border-radius: 50%;
}

.status-dot.is-online {
  background: var(--green);
  box-shadow: 0 0 0 3px rgba(0, 166, 80, 0.12);
}

.status-dot.is-pending {
  background: #ff9f0a;
  box-shadow: 0 0 0 3px rgba(255, 159, 10, 0.14);
}

.status-dot.is-offline {
  background: var(--ink-4);
}

/* hero product stage */

.hero-stage {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  width: min(760px, calc(100% - 48px));
  min-height: 372px;
  margin: 52px auto 0;
  padding: 40px 20px;
}

.stage-halo {
  position: absolute;
  inset: 4% 8%;
  background: radial-gradient(ellipse at center, #e8e8ed 0%, rgba(245, 245, 247, 0) 68%);
  pointer-events: none;
}

.stage-card {
  border-radius: 24px;
}

.stage-card-back {
  position: absolute;
  top: 26px;
  left: 50%;
  width: min(540px, 86%);
  height: 310px;
  background: rgba(255, 255, 255, 0.55);
  border: 1px solid rgba(0, 0, 0, 0.05);
  box-shadow: 0 30px 70px rgba(0, 0, 0, 0.06);
  transform: translateX(-50%) translateY(-12px) scale(0.95);
}

.stage-card-front {
  position: relative;
  z-index: 2;
  width: min(540px, 100%);
  min-width: 0;
  padding: 30px 32px 26px;
  background: #fff;
  border: 1px solid rgba(0, 0, 0, 0.04);
  box-shadow:
    0 40px 90px rgba(0, 0, 0, 0.13),
    0 2px 8px rgba(0, 0, 0, 0.04);
}

.stage-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
}

.stage-eyebrow {
  color: var(--ink-3);
  font-size: 13px;
  font-weight: 500;
}

.stage-index {
  color: var(--ink);
  font-size: 30px;
  font-weight: 600;
  letter-spacing: -0.03em;
}

.stage-data {
  display: -webkit-box;
  overflow: hidden;
  margin: 20px 0 14px;
  color: var(--ink);
  font-size: clamp(27px, 3.4vw, 35px);
  font-weight: 600;
  line-height: 1.16;
  letter-spacing: -0.025em;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  line-clamp: 2;
  overflow-wrap: anywhere;
}

.stage-hash {
  overflow: hidden;
  margin: 0;
  padding: 9px 12px;
  color: var(--ink-3);
  font-family: var(--mono);
  font-size: 10.5px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: var(--bg-gray);
  border-radius: 9px;
}

.stage-meta {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin: 22px 0 0;
  padding-top: 18px;
  border-top: 1px solid var(--line-soft);
}

.stage-meta div {
  display: grid;
  gap: 2px;
}

.stage-meta dt {
  color: var(--ink-4);
  font-size: 10px;
  letter-spacing: 0.02em;
}

.stage-meta dd {
  overflow: hidden;
  margin: 0;
  color: var(--ink-2);
  font-size: 13px;
  font-weight: 500;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.stage-badge {
  position: absolute;
  right: max(8px, calc(50% - 330px));
  bottom: 30px;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px;
  color: var(--ink-2);
  font-size: 12px;
  font-weight: 500;
  background: rgba(255, 255, 255, 0.9);
  border: 1px solid var(--line-soft);
  border-radius: var(--pill);
  box-shadow: 0 10px 24px rgba(0, 0, 0, 0.08);
  backdrop-filter: blur(14px);
}

/* ---------- stats ---------- */

.stat-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 20px;
}

.stat-card {
  display: flex;
  flex-direction: column;
  min-height: 250px;
  padding: 28px;
  background: #fff;
  border-radius: var(--radius);
}

.stat-label {
  color: var(--ink-3);
  font-size: 14px;
  font-weight: 500;
}

.stat-value {
  display: flex;
  align-items: baseline;
  gap: 7px;
  margin: 28px 0 8px;
  color: var(--ink);
  font-size: clamp(44px, 5vw, 58px);
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.04em;
}

.stat-unit {
  color: var(--ink-4);
  font-size: 12px;
  font-weight: 400;
  letter-spacing: 0;
}

.stat-card p {
  margin: 0 0 20px;
  color: var(--ink-3);
  font-size: 14px;
  line-height: 1.45;
}

/* ---------- nodes ---------- */

.node-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 20px;
}

.node-card {
  display: flex;
  flex-direction: column;
  min-height: 252px;
  padding: 28px;
  text-align: left;
  background: var(--bg-gray);
  border: 2px solid transparent;
  border-radius: var(--radius);
  transition:
    transform 0.3s var(--ease),
    box-shadow 0.3s var(--ease),
    background-color 0.2s var(--ease),
    border-color 0.2s var(--ease);
}

.node-card:hover:not(:disabled) {
  transform: translateY(-3px);
  box-shadow: 0 20px 44px rgba(0, 0, 0, 0.09);
}

.node-card.is-active {
  background: #fff;
  border-color: var(--blue-strong);
  box-shadow: 0 16px 36px rgba(0, 113, 227, 0.08);
}

.node-card.is-offline {
  opacity: 0.6;
}

.node-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.node-name {
  color: var(--ink);
  font-size: 14px;
  font-weight: 600;
}

.node-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--ink-3);
  font-size: 12px;
}

.node-blocks {
  margin: 30px 0 6px;
  color: var(--ink);
  font-size: 40px;
  font-weight: 600;
  line-height: 1.05;
  letter-spacing: -0.035em;
}

.node-meta {
  overflow: hidden;
  color: var(--ink-4);
  font-family: var(--mono);
  font-size: 11px;
  line-height: 1.5;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.node-foot {
  margin-top: auto;
  padding-top: 26px;
  font-size: 13px;
}

.node-current {
  color: var(--ink-3);
}

.node-switch {
  color: var(--blue);
}

.node-unavailable {
  color: var(--ink-4);
}

.add-panel {
  margin-top: 20px;
  padding: 32px;
  background: var(--bg-gray);
  border-radius: var(--radius);
}

.add-copy h3 {
  margin: 0 0 6px;
  color: var(--ink);
  font-size: 21px;
  font-weight: 600;
  letter-spacing: -0.01em;
}

.add-copy p {
  max-width: 680px;
  margin: 0;
  color: var(--ink-3);
  font-size: 14px;
  line-height: 1.5;
}

.add-copy code {
  padding: 1px 5px;
  color: var(--ink-2);
  font-size: 12px;
  background: #fff;
  border-radius: 5px;
}

.add-form {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px;
  margin-top: 20px;
}

.add-input {
  flex: 1 1 280px;
  max-width: 420px;
  height: 48px;
  padding: 0 18px;
  color: var(--ink);
  font-size: 15px;
  background: #fff;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  outline: none;
  transition:
    border-color 0.2s var(--ease),
    box-shadow 0.2s var(--ease);
}

.add-input::placeholder {
  color: var(--ink-4);
}

.add-input:focus {
  border-color: var(--blue-strong);
  box-shadow: 0 0 0 3px rgba(0, 113, 227, 0.16);
}

.form-error {
  margin: 14px 0 0;
  color: var(--red);
  font-size: 13px;
  line-height: 1.45;
}

.panel-enter-active,
.panel-leave-active {
  overflow: hidden;
  transition:
    opacity 0.3s var(--ease),
    transform 0.3s var(--ease);
}

.panel-enter-from,
.panel-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}

/* ---------- sync ---------- */

.sync-card {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(0, 0.65fr);
  gap: 56px;
  align-items: center;
  padding: 56px;
  background: #fff;
  border-radius: var(--radius-lg);
}

.sync-copy h2 {
  font-size: clamp(30px, 3.4vw, 42px);
}

.sync-lede {
  max-width: 560px;
  margin: 16px 0 0;
  color: var(--ink-3);
  font-size: 16px;
  line-height: 1.5;
}

.sync-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 18px 30px;
  margin-top: 30px;
}

.switch-row {
  display: inline-flex;
  align-items: center;
  gap: 12px;
  color: var(--ink-2);
  font-size: 14px;
  cursor: pointer;
  user-select: none;
}

.switch {
  position: relative;
  flex: none;
  width: 51px;
  height: 31px;
  background: var(--bg-gray-deep);
  border-radius: var(--pill);
  transition: background-color 0.25s var(--ease);
}

.switch span {
  position: absolute;
  top: 2px;
  left: 2px;
  width: 27px;
  height: 27px;
  background: #fff;
  border-radius: 50%;
  box-shadow: 0 2px 5px rgba(0, 0, 0, 0.18);
  transition: transform 0.25s var(--ease);
}

.switch.is-on {
  background: #34c759;
}

.switch.is-on span {
  transform: translateX(20px);
}

.sync-meta {
  margin: 22px 0 0;
  color: var(--ink-4);
  font-size: 12px;
  line-height: 1.45;
}

.sync-visual {
  display: grid;
  place-items: center;
}

.sync-ring {
  position: relative;
  display: grid;
  place-items: center;
  width: 210px;
  height: 210px;
  border: 1px solid var(--line);
  border-radius: 50%;
}

.sync-ring::before {
  position: absolute;
  inset: 14px;
  border: 1px dashed var(--line);
  border-radius: 50%;
  content: '';
  animation: ring-spin 48s linear infinite;
}

.sync-ring::after {
  position: absolute;
  top: -4px;
  left: 50%;
  width: 8px;
  height: 8px;
  margin-left: -4px;
  background: var(--blue-strong);
  border-radius: 50%;
  box-shadow: 0 0 0 6px rgba(0, 113, 227, 0.1);
  content: '';
}

.sync-ring-inner {
  display: grid;
  gap: 2px;
  text-align: center;
}

.sync-ring-inner strong {
  color: var(--ink);
  font-size: 52px;
  font-weight: 600;
  line-height: 1;
  letter-spacing: -0.04em;
}

.sync-ring-inner span {
  color: var(--ink-4);
  font-size: 11px;
}

@keyframes ring-spin {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- ledger ---------- */

.ledger-tools {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 4px;
}

.live-pill {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 12px;
  color: var(--ink-3);
  font-size: 12px;
  background: var(--bg-gray);
  border-radius: var(--pill);
}

.icon-button {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  color: var(--ink-2);
  background: var(--bg-gray);
  border-radius: 50%;
  transition: background-color 0.2s var(--ease);
}

.icon-button:hover:not(:disabled) {
  background: var(--bg-gray-deep);
}

.icon-button:disabled {
  opacity: 0.5;
}

.block-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 20px;
}

.inline-alert {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px 20px;
  margin-bottom: 20px;
  padding: 14px 18px;
  color: var(--ink-2);
  font-size: 13px;
  background: #fff7e6;
  border: 1px solid #ffe0a3;
  border-radius: var(--radius-sm);
}

.inline-alert button {
  color: var(--blue);
  font-size: 13px;
}

.inline-alert button:hover {
  text-decoration: underline;
}

/* ---------- states ---------- */

.state-panel {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  min-height: 320px;
  padding: 56px 32px;
  text-align: center;
  background: var(--bg-gray);
  border-radius: var(--radius-lg);
}

.state-mark {
  display: grid;
  place-items: center;
  width: 48px;
  height: 48px;
  margin-bottom: 18px;
  color: var(--ink-3);
  font-size: 22px;
  font-weight: 600;
  background: #fff;
  border-radius: 50%;
}

.state-kicker {
  margin: 0 0 8px;
  color: var(--blue);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
}

.state-panel h3 {
  margin: 0;
  color: var(--ink);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.state-panel > p:not(.state-kicker) {
  max-width: 540px;
  margin: 10px 0 0;
  color: var(--ink-3);
  font-size: 15px;
  line-height: 1.5;
}

.state-panel .button {
  margin-top: 24px;
}

.state-hint {
  display: block;
  max-width: 620px;
  margin-top: 16px;
  padding: 10px 14px;
  color: var(--ink-2);
  font-size: 11px;
  line-height: 1.5;
  text-align: left;
  word-break: break-all;
  background: #fff;
  border-radius: 10px;
}

.state-panel code:not(.state-hint) {
  padding: 1px 5px;
  color: var(--ink-2);
  font-size: 13px;
  background: #fff;
  border-radius: 5px;
}

.spinner {
  width: 28px;
  height: 28px;
  margin-bottom: 20px;
  border: 2.5px solid var(--line);
  border-top-color: var(--blue-strong);
  border-radius: 50%;
  animation: spinner-turn 0.9s linear infinite;
}

@keyframes spinner-turn {
  to {
    transform: rotate(360deg);
  }
}

/* ---------- footer ---------- */

.site-footer {
  padding: 48px 0 32px;
  color: var(--ink-3);
  font-size: 12px;
  background: var(--bg-gray);
  border-top: 1px solid var(--line);
}

.footer-inner {
  width: min(var(--narrow), calc(100% - 48px));
  margin-inline: auto;
}

.footer-note {
  margin: 0 0 28px;
  padding-bottom: 24px;
  color: var(--ink-3);
  font-size: 12px;
  line-height: 1.55;
  border-bottom: 1px solid var(--line);
}

.footer-columns {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 32px;
  padding-bottom: 30px;
  border-bottom: 1px solid var(--line);
}

.footer-column h3 {
  margin: 0 0 10px;
  color: var(--ink);
  font-size: 12px;
  font-weight: 600;
}

.footer-column ul {
  display: grid;
  gap: 8px;
  padding: 0;
  margin: 0;
  list-style: none;
}

.footer-column li {
  line-height: 1.35;
  word-break: break-word;
}

.footer-column button,
.footer-column span {
  color: var(--ink-2);
  font-size: 12px;
  text-align: left;
}

.footer-column button:hover {
  color: var(--ink);
  text-decoration: underline;
}

.footer-bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px 24px;
  padding-top: 20px;
  color: var(--ink-3);
}

.footer-bottom p {
  margin: 0;
}

.footer-legal {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
}

.footer-legal span {
  padding-right: 16px;
  border-right: 1px solid var(--line);
}

.footer-legal span:last-child {
  padding-right: 0;
  border-right: 0;
}

/* ---------- responsive ---------- */

@media (max-width: 1068px) {
  .section {
    padding: 76px 0;
  }

  .stat-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .node-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sync-card {
    gap: 36px;
    padding: 44px;
  }
}

@media (max-width: 900px) {
  .section-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 16px;
  }

  .section-aside {
    margin: 0;
    white-space: normal;
  }

  .section-actions {
    padding-bottom: 0;
  }

  .sync-card {
    grid-template-columns: minmax(0, 1fr);
    gap: 40px;
  }

  .sync-visual {
    order: -1;
  }

  .sync-ring {
    width: 170px;
    height: 170px;
  }

  .sync-ring-inner strong {
    font-size: 42px;
  }
}

@media (max-width: 734px) {
  .section {
    padding: 60px 0;
  }

  .container,
  .narrow,
  .hero-inner,
  .hero-stage,
  .footer-inner {
    width: calc(100% - 40px);
  }

  .promo-strip {
    padding: 10px 20px;
  }

  .hero {
    padding: 52px 0 56px;
  }

  .hero-break {
    display: inline;
  }

  .hero-title {
    font-size: clamp(40px, 11vw, 56px);
  }

  .hero-sub {
    font-size: 17px;
  }

  .hero-stage {
    min-height: 330px;
    margin-top: 36px;
    padding: 24px 0;
  }

  .stage-card-back {
    height: 280px;
  }

  .stage-card-front {
    padding: 24px 22px 22px;
  }

  .stage-data {
    font-size: 30px;
  }

  .stage-badge {
    right: 0;
    bottom: 6px;
  }

  .stat-grid,
  .node-grid,
  .block-grid {
    grid-template-columns: minmax(0, 1fr);
  }

  .stat-card,
  .node-card {
    min-height: 0;
    padding: 24px;
  }

  .stat-value {
    margin: 20px 0 8px;
    font-size: 48px;
  }

  .node-blocks {
    margin-top: 22px;
  }

  .add-panel {
    padding: 24px;
  }

  .add-input {
    flex-basis: 100%;
    max-width: none;
  }

  .add-form .button {
    flex: 1 1 auto;
  }

  .sync-card {
    padding: 30px 24px;
    border-radius: 22px;
  }

  .sync-ring {
    width: 148px;
    height: 148px;
  }

  .sync-actions {
    gap: 16px;
  }

  .sync-actions .button {
    width: 100%;
  }

  .switch-row {
    width: 100%;
    justify-content: space-between;
  }

  .footer-columns {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 28px 24px;
  }

  .footer-bottom {
    align-items: flex-start;
    flex-direction: column;
  }
}

@media (max-width: 480px) {
  .hero-actions {
    flex-direction: column;
    gap: 14px;
  }

  .hero-actions .button {
    width: 100%;
  }

  .stat-value {
    font-size: 44px;
  }

  .node-blocks {
    font-size: 34px;
  }

  .stage-card-back {
    display: none;
  }

  .stage-meta {
    gap: 8px;
  }

  .state-panel {
    padding: 40px 22px;
  }
}
</style>
