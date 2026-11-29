<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import AmbientField from './components/AmbientField.vue'
import AnimatedNumber from './components/AnimatedNumber.vue'
import BlockCard from './components/BlockCard.vue'
import BlockTimeline from './components/BlockTimeline.vue'
import BootSequence from './components/BootSequence.vue'
import CursorAura from './components/CursorAura.vue'
import HeroTitle from './components/HeroTitle.vue'
import RefreshIcon from './components/RefreshIcon.vue'
import SiteNav from './components/SiteNav.vue'
import { usePointer } from './composables/usePointer'
import { formatClock } from './utils/format'

const DEFAULT_API_PORT = 3001
const REQUEST_TIMEOUT = 2600
const AUTO_REFRESH_MS = 2000
const NODE_REFRESH_MS = 6000

const navSections = [
  { id: 'overview', index: '00', label: '顶部', en: 'OVERVIEW' },
  { id: 'nodes', index: '01', label: '节点矩阵', en: 'NODES' },
  { id: 'sync', index: '02', label: '同步控制', en: 'SYNC' },
  { id: 'ledger', index: '03', label: '区块账本', en: 'LEDGER' },
  { id: 'add', index: '04', label: '添加节点', en: 'ADD' },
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
const ambientField = ref(null)
const isChainFresh = ref(false)
const isSwitching = ref(false)
const activeSection = ref('overview')
const booting = ref(!prefersReducedMotion())
const bootProgress = ref(0)
const bootLeaving = ref(false)
const signalOn = ref(prefersReducedMotion())

const pointerState = usePointer()

let autoTimer = null
let bootFrame = null
let bootTarget = 0
let bootFinishTimer = null
let signalTimer = null
let nodesRequestId = 0
let chainRequestId = 0
let lastNodesRefresh = 0
let freshTimer = null
let switchTimer = null
let sectionObserver = null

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

const latestHeadLabel = computed(() =>
  latestBlockIndex.value === '—' ? '—' : `#${latestBlockIndex.value}`,
)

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
  const previousLength = chain.value.length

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
    if (sortedBlocks.length !== previousLength) {
      refreshNodes()
    }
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

  isSwitching.value = true
  ambientField.value?.pulse({ tone: 'cyan' })

  if (switchTimer) {
    window.clearTimeout(switchTimer)
  }

  switchTimer = window.setTimeout(() => {
    isSwitching.value = false
    switchTimer = null
  }, 760)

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
      await toggleAddNode()
    }
    targetId = 'nodes'
    await nextTick()
  }

  const target = document.getElementById(targetId)
  if (!target) {
    return
  }

  activeSection.value = id

  const top = targetId === 'overview'
    ? 0
    : target.getBoundingClientRect().top + window.scrollY - 18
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
  const top = target.getBoundingClientRect().top + window.scrollY - 96
  window.scrollTo({
    top,
    behavior: prefersReducedMotion() ? 'auto' : 'smooth',
  })
}

function setupSectionObserver() {
  if (!('IntersectionObserver' in window)) {
    return
  }

  sectionObserver = new IntersectionObserver(
    (entries) => {
      const visible = entries
        .filter((entry) => entry.isIntersecting)
        .sort((a, b) => b.intersectionRatio - a.intersectionRatio)

      if (visible[0]?.target?.id) {
        activeSection.value = visible[0].target.id
      }
    },
    {
      rootMargin: '-8% 0px -72% 0px',
      threshold: [0, 0.2, 0.5],
    },
  )

  for (const id of ['overview', 'nodes']) {
    const element = document.getElementById(id)
    if (element) {
      sectionObserver.observe(element)
    }
  }
}

watch(autoRefresh, (enabled) => {
  try {
    localStorage.setItem(STORAGE_KEYS.autoRefresh, String(enabled))
  } catch {
    // Persistence is best-effort.
  }
  syncAutoRefreshTimer()
})

watch(
  () => chain.value.length,
  (next, previous) => {
    if (previous === 0 || next <= previous) {
      return
    }

    isChainFresh.value = true
    ambientField.value?.pulse({ tone: 'accent' })

    if (freshTimer) {
      window.clearTimeout(freshTimer)
    }

    freshTimer = window.setTimeout(() => {
      isChainFresh.value = false
      freshTimer = null
    }, 1100)
  },
)

function setBootTarget(value) {
  bootTarget = Math.max(bootTarget, value)

  if (bootFrame) {
    return
  }

  const step = () => {
    bootFrame = null
    if (!booting.value) {
      return
    }

    const remaining = bootTarget - bootProgress.value
    if (remaining > 0) {
      bootProgress.value = Math.min(
        bootTarget,
        bootProgress.value + Math.max(0.7, remaining * 0.08),
      )
    }

    if (bootProgress.value < bootTarget) {
      bootFrame = window.requestAnimationFrame(step)
    }
  }

  bootFrame = window.requestAnimationFrame(step)
}

function waitFor(condition, timeout = 8000) {
  return new Promise((resolve) => {
    const started = performance.now()
    const check = () => {
      if (condition()) {
        resolve(true)
        return
      }
      if (performance.now() - started >= timeout) {
        resolve(false)
        return
      }
      window.setTimeout(check, 50)
    }
    check()
  })
}

async function runBootSequence() {
  if (!booting.value) {
    return
  }

  document.documentElement.classList.add('is-booting')

  setBootTarget(10)
  await nextTick()
  setBootTarget(20)
  setBootTarget(38)

  const minimum = new Promise((resolve) => window.setTimeout(resolve, 700))
  await Promise.all([
    minimum,
    Promise.race([
      document.fonts?.ready ?? Promise.resolve(),
      new Promise((resolve) => window.setTimeout(resolve, 1600)),
    ]),
  ])
  setBootTarget(52)

  await waitFor(() => !initializing.value, 9000)
  setBootTarget(66)

  await waitFor(() => !chainLoading.value, 9000)
  setBootTarget(84)

  await nextTick()
  await new Promise((resolve) => window.requestAnimationFrame(resolve))
  await new Promise((resolve) => window.requestAnimationFrame(resolve))
  await waitFor(() => document.querySelector('.ledger-entry') || chainError.value, 2000)
  setBootTarget(100)
  await waitFor(() => bootProgress.value >= 100, 3000)

  bootProgress.value = 100
  await new Promise((resolve) => window.setTimeout(resolve, 320))
  bootLeaving.value = true
  document.documentElement.classList.remove('is-booting')
  signalTimer = window.setTimeout(() => {
    signalOn.value = true
    signalTimer = null
  }, 900)
  bootFinishTimer = window.setTimeout(() => {
    booting.value = false
    bootLeaving.value = false
    signalOn.value = true
    document.documentElement.classList.remove('is-booting')
    bootFinishTimer = null
  }, 1200)
}

onMounted(() => {
  window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  document.addEventListener('visibilitychange', handleVisibilityChange)
  runBootSequence()
  syncAutoRefreshTimer()
  bootstrap()
})

onBeforeUnmount(() => {
  if (autoTimer) {
    window.clearInterval(autoTimer)
  }
  if (bootFrame) {
    window.cancelAnimationFrame(bootFrame)
    bootFrame = null
  }
  if (bootFinishTimer) {
    window.clearTimeout(bootFinishTimer)
    bootFinishTimer = null
  }
  if (signalTimer) {
    window.clearTimeout(signalTimer)
    signalTimer = null
  }
  document.documentElement.classList.remove('is-booting')
  if (freshTimer) {
    window.clearTimeout(freshTimer)
  }
  if (switchTimer) {
    window.clearTimeout(switchTimer)
  }
  sectionObserver?.disconnect()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<template>
  <div
    class="app"
    :class="{
      'is-chain-fresh': isChainFresh,
      'is-switching': isSwitching,
      'is-signal-ready': signalOn,
    }"
  >
    <AmbientField ref="ambientField" />
    <CursorAura />

    <Transition name="boot">
      <BootSequence
        v-if="booting"
        :progress="bootProgress"
        :leaving="bootLeaving"
      />
    </Transition>

    <SiteNav
      :sections="navSections"
      :active-section="activeSection"
      :current-p2p="currentP2pLabel"
      :connected="Boolean(currentNode?.online)"
      @navigate="handleNavigate"
    />

    <div class="status-strip" aria-live="polite">
      <span class="status-strip-brand">黑曜 / 链上观测台</span>
      <span class="status-strip-copy">实时链上遥测 <i>//</i> 只读数据流</span>
      <span class="status-strip-api">API / {{ currentBase }}</span>
      <span class="status-strip-state">
        <i :class="`is-${connectionState.tone}`" aria-hidden="true"></i>
        P2P / {{ currentP2pLabel }} · {{ connectionState.text }}
      </span>
    </div>

    <section id="overview" class="hero">
      <div class="hero-copy">
        <div class="hero-center">
          <p class="eyebrow">
            <span class="eyebrow-line" aria-hidden="true"></span>
            <span>// 00</span>
            实时链上遥测
            <span class="eyebrow-en">LIVE / READ-ONLY</span>
          </p>

          <div class="hero-title">
            <HeroTitle />
          </div>
        </div>

        <div class="hero-bottom">
          <p class="hero-description">
            一个只读的区块链观测面板。读取当前节点的账本、检查区块之间的链接，
            并实时观察 P2P 网络的同步状态。
          </p>

          <div class="hero-actions">
            <button class="hero-cta" type="button" @click="scrollToSection('ledger')">
              <span>进入账本</span>
              <b aria-hidden="true">↘</b>
            </button>
          </div>
        </div>
      </div>
    </section>

    <div class="hero-ribbon">
      <span class="ribbon-brand">黑曜 <i>//</i> 链上账本</span>
      <span class="ribbon-tail">LEDGER / 01</span>
    </div>

    <section class="status-belt" aria-label="网络统计">
      <div class="belt-stat">
        <span class="belt-label">链高度<em>CHAIN HEIGHT</em></span>
        <strong><AnimatedNumber :value="chain.length" :pad="2" /></strong>
        <small>区块</small>
      </div>

      <div class="belt-stat">
        <span class="belt-label">在线节点<em>ONLINE NODES</em></span>
        <strong><AnimatedNumber :value="onlineNodeCount" :pad="2" /></strong>
        <small>/ {{ String(displayNodes.length).padStart(2, '0') }}</small>
      </div>

      <div class="belt-stat">
        <span class="belt-label">最新区块<em>LATEST BLOCK</em></span>
        <strong><AnimatedNumber :value="latestBlockIndex" :pad="0" prefix="#" /></strong>
        <small>头区块</small>
      </div>

      <div class="belt-stat">
        <span class="belt-label">P2P 连接<em>PEERS</em></span>
        <strong><AnimatedNumber :value="peerCount ?? 0" :pad="2" /></strong>
        <small>{{ connectionState.text }}</small>
      </div>
    </section>

    <div class="console">
      <aside class="rail" aria-label="节点与控制">
        <section id="nodes" class="rail-section">
          <div class="section-head">
            <span class="section-index">01</span>
            <h2>节点矩阵</h2>
            <button
              type="button"
              class="section-action"
              :disabled="refreshingNodes"
              @click="refreshNodes"
            >
              <RefreshIcon :spinning="refreshingNodes" />
              <span>刷新节点</span>
            </button>
          </div>
          <p class="section-sub">节点 / {{ onlineNodeCount }} 在线</p>

          <TransitionGroup name="node" tag="div" class="node-stack">
            <button
              v-for="node in displayNodes"
              :key="node.base"
              v-tilt="2"
              type="button"
              class="node-card"
              :class="{
                'is-active': node.base === currentBase,
                'is-offline': !node.online && !node.pending,
                'is-pending': node.pending,
              }"
              :disabled="!node.online || node.pending"
              :aria-pressed="node.base === currentBase"
              :aria-label="`${nodeLabel(node)}，${nodeBlockText(node)}`"
              :title="`${node.base}${node.error ? ` · ${node.error}` : ''}`"
              @click="selectNode(node)"
            >
              <span class="node-port-ring" aria-hidden="true">
                {{ node.apiPort || portOf(node.base) }}
              </span>

              <span class="node-card-head">
                <span class="node-card-name">节点</span>
                <span class="node-card-state">
                  <span
                    v-if="node.base === currentBase && node.online"
                    class="node-active-mark"
                  >当前</span>
                  <span
                    class="node-led"
                    :class="`is-${node.pending ? 'pending' : node.online ? 'online' : 'offline'}`"
                    aria-hidden="true"
                  ></span>
                </span>
              </span>

              <span class="node-card-main">
                <strong>{{ nodeBlockText(node) }}</strong>
                <span class="node-p2p">P2P / {{ node.p2pPort ?? '—' }}</span>
              </span>
            </button>
          </TransitionGroup>

          <button
            type="button"
            class="add-toggle"
            :aria-expanded="showAddNode"
            @click="toggleAddNode"
          >
            <span class="add-symbol" aria-hidden="true">{{ showAddNode ? '×' : '+' }}</span>
            <span>{{ showAddNode ? '收起添加' : '添加节点' }}</span>
            <span class="add-toggle-en">ADD NODE</span>
          </button>

          <div
            class="add-panel"
            :class="{ 'is-open': showAddNode }"
            :inert="!showAddNode"
            :aria-hidden="!showAddNode"
          >
            <div class="add-panel-inner">
              <form class="add-form" @submit.prevent="addNode">
                <div class="add-form-head">
                  <span>节点地址</span>
                  <span>HTTP API</span>
                </div>

                <label class="sr-only" for="node-address">节点 API 地址</label>
                <div class="add-input-row">
                  <span class="input-prompt" aria-hidden="true">&gt;</span>
                  <input
                    id="node-address"
                    ref="addNodeInput"
                    v-model="newNodeAddress"
                    type="text"
                    inputmode="url"
                    autocomplete="off"
                    spellcheck="false"
                    placeholder="localhost:3002"
                  />
                </div>

                <p class="add-form-hint">
                  输入 <code>api &lt;port&gt;</code> 启动的地址，不是 P2P 端口。
                </p>
                <p v-if="addNodeError" class="form-error">{{ addNodeError }}</p>

                <div class="add-form-actions">
                  <button type="submit" class="mini-primary" :disabled="addingNode">
                    {{ addingNode ? '连接中…' : '连接节点' }}
                  </button>
                  <button type="button" class="mini-ghost" @click="toggleAddNode">取消</button>
                </div>
              </form>
            </div>
          </div>
        </section>

        <section id="sync" class="rail-section">
          <div class="section-head">
            <span class="section-index">02</span>
            <h2>同步控制</h2>
          </div>
          <p class="section-sub">链同步 / 自动刷新</p>

          <button
            v-magnetic="4"
            type="button"
            class="sync-button"
            :disabled="chainLoading"
            @click="refreshChain()"
          >
            <span class="sync-icon" aria-hidden="true">
              <RefreshIcon :spinning="chainLoading" />
            </span>
            <span class="sync-copy">
              <strong>同步区块链</strong>
              <small>SYNC CHAIN</small>
            </span>
            <span class="sync-arrow" aria-hidden="true">↗</span>
          </button>

          <label class="toggle-row">
            <span class="toggle-copy">
              <strong>自动刷新</strong>
              <small>AUTO / 2.0s</small>
            </span>
            <input v-model="autoRefresh" class="sr-only" type="checkbox" />
            <span class="switch" :class="{ 'is-on': autoRefresh }" aria-hidden="true">
              <span></span>
            </span>
          </label>

          <div class="last-sync">
            <span>最近同步</span>
            <time>{{ lastUpdated || '—' }}</time>
          </div>
        </section>
      </aside>

      <main id="ledger" class="ledger" aria-label="区块链区块列表" :aria-busy="chainLoading">
        <div v-if="isSwitching" class="switch-wipe" aria-hidden="true"></div>

        <header class="ledger-head">
          <div>
            <p class="section-label"><span>03</span> 账本 / 时间线 <b>//</b></p>
            <h2>区块账本 <sup>{{ String(chain.length).padStart(2, '0') }}</sup></h2>
          </div>

          <div class="ledger-actions">
            <span class="live-badge"><i class="live-dot" aria-hidden="true"></i> 实时</span>
            <button
              type="button"
              class="icon-button"
              title="同步区块链"
              aria-label="同步区块链"
              :disabled="chainLoading"
              @click="refreshChain()"
            >
              <RefreshIcon :spinning="chainLoading" />
            </button>
          </div>
        </header>

        <div class="ledger-meta">
          <span>只追加 / SHA-256</span>
          <span>最新 / {{ latestHeadLabel }}</span>
        </div>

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
          <span class="state-code">ERR / CONNECTION</span>
          <h3>链路暂时不可用</h3>
          <p>{{ chainError }}</p>
          <code class="state-hint">{{ connectionHint }}</code>
          <button type="button" class="mini-primary" @click="retry">重新连接</button>
        </section>

        <section
          v-else-if="chain.length === 0 && (chainLoading || initializing)"
          class="state-panel state-loading"
          aria-live="polite"
        >
          <span class="state-code">SYNCING / LEDGER</span>
          <p>正在读取区块链数据…</p>
          <div class="scan-track" aria-hidden="true"><span></span></div>
        </section>

        <section v-else-if="chain.length === 0" class="state-panel">
          <span class="state-code">EMPTY / LEDGER</span>
          <h3>链上还没有区块</h3>
          <p>在 CLI 中执行 <code>mine &lt;data&gt;</code> 创建第一个区块。</p>
        </section>

        <TransitionGroup v-else name="block" tag="div" class="block-stack">
          <BlockCard
            v-for="block in chain"
            :key="block.hash || `${block.index}-${block.timestamp}`"
            :block="block"
            :is-latest="Number(block.index) === Number(latestBlockIndex)"
          />
        </TransitionGroup>
      </main>
    </div>
  </div>
</template>

<style scoped>
.app {
  min-height: 100vh;
}

.topbar {
  --text: #f1f1e8;
  --text-dim: #d4d6ca;
  --muted: #a0a598;
  --muted-deep: #747a6d;
  --line: #30342b;

  position: sticky;
  top: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 24px;
  height: 68px;
  padding: 0 max(32px, calc((100vw - 1520px) / 2));
  color: var(--text);
  background: rgba(17, 19, 15, 0.95);
  border-bottom: 1px solid var(--line);
}

.brand {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.brand-mark {
  position: relative;
  display: block;
  flex: none;
  width: 28px;
  height: 28px;
  background: rgba(var(--accent-rgb), 0.08);
  border: 1px solid var(--accent);
}

.brand-mark::before {
  position: absolute;
  inset: 6px;
  border: 1px solid rgba(var(--accent-rgb), 0.45);
  content: "";
}

.brand-mark::after {
  position: absolute;
  top: 50%;
  left: 0;
  width: 100%;
  height: 1px;
  background: var(--accent);
  content: "";
  opacity: 0.65;
  transform: rotate(-45deg);
}

.brand-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.brand-copy strong {
  color: var(--text);
  font-family: var(--font-display);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.2em;
  line-height: 1;
}

.brand-copy small {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.14em;
  line-height: 1;
}

.network-state {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-left: 20px;
  border-left: 1px solid var(--line);
  font-family: var(--font-mono);
  white-space: nowrap;
}

.network-label {
  color: var(--muted);
  font-family: var(--font-sans);
  font-size: 12px;
  letter-spacing: 0.05em;
}

.network-port {
  color: var(--accent);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
}

.network-led {
  width: 6px;
  height: 6px;
  margin-left: 2px;
  background: var(--muted-deep);
  border-radius: 50%;
}

.network-led.is-online {
  background: var(--accent);
  box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.65);
}

.network-led.is-offline {
  background: var(--danger);
  box-shadow: 0 0 10px rgba(192, 57, 34, 0.45);
}

.network-led.is-pending {
  background: var(--amber);
  animation: led-pulse 1.2s ease-in-out infinite;
}

.network-text {
  color: var(--muted);
  font-size: 10px;
}

.hero,
.console,
.site-footer {
  width: min(1520px, calc(100% - 64px));
  margin: 0 auto;
}

.hero {
  display: grid;
  grid-template-columns: minmax(0, 1.35fr) minmax(300px, 0.65fr);
  gap: clamp(32px, 5vw, 72px);
  align-items: end;
  padding: clamp(48px, 6vw, 78px) 0 34px;
  border-bottom: 1px solid var(--line);
}

.eyebrow {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0 0 22px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.14em;
  text-transform: uppercase;
}

.eyebrow-line {
  width: 32px;
  height: 3px;
  background: var(--accent);
  box-shadow: 0 0 0 1px var(--line-bright);
}

.hero-aside {
  display: flex;
  flex-direction: column;
  gap: 28px;
  min-width: 0;
  padding-bottom: 4px;
}

.hero-description {
  max-width: 44ch;
  margin: 0;
  color: var(--muted);
  font-size: 15px;
  line-height: 1.8;
}

.hero-stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-top: 1px solid var(--line);
}

.stat {
  min-width: 0;
  padding: 14px 14px 0 0;
  border-right: 1px solid var(--line);
}

.stat:last-child {
  padding-right: 0;
  border-right: 0;
}

.stat-label {
  display: block;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.stat strong {
  display: block;
  margin-top: 8px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(29px, 2.8vw, 40px);
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1;
}

.stat small {
  display: block;
  margin-top: 6px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.console {
  display: grid;
  grid-template-columns: 340px minmax(0, 1fr);
  gap: clamp(24px, 3vw, 44px);
  align-items: start;
  padding: 32px 0 56px;
}

.rail {
  min-width: 0;
}

.rail-section {
  padding: 18px 0 22px;
  border-top: 1px solid var(--line);
}

.rail-section:first-child {
  padding-top: 0;
  border-top: 0;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.section-index {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 25px;
  height: 21px;
  padding: 0 5px;
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  line-height: 1;
  background: var(--line-bright);
  border: 1px solid var(--line-bright);
}

.section-head h2 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.16em;
}

.section-head .icon-button {
  margin-left: auto;
}

.section-action {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-left: auto;
  padding: 3px 0;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.04em;
  background: transparent;
  border: 0;
  cursor: pointer;
  transition: color 0.18s ease;
}

.section-action :deep(.refresh-icon) {
  width: 16px;
  height: 16px;
}

.section-action:hover:not(:disabled) {
  color: var(--amber);
}

.section-action:disabled {
  opacity: 0.5;
  cursor: wait;
}

.section-sub {
  margin: 9px 0 16px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 13px;
  line-height: 1.5;
  letter-spacing: 0.06em;
}

.icon-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  padding: 0;
  color: var(--muted);
  background: transparent;
  border: 1px solid var(--line);
  border-radius: 0;
  cursor: pointer;
  transition:
    color 0.18s ease,
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.icon-button:hover:not(:disabled) {
  color: var(--line-bright);
  background: var(--accent);
  border-color: var(--line-bright);
}

.icon-button:disabled {
  opacity: 0.5;
  cursor: wait;
}

.node-stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.node-card {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 12px;
  width: 100%;
  padding: 15px 15px 13px;
  color: var(--text);
  text-align: left;
  background: var(--panel);
  border: 1px solid var(--line);
  border-left: 2px solid transparent;
  border-radius: 0;
  cursor: pointer;
  transition:
    border-color 0.18s ease,
    background-color 0.18s ease;
}

.node-card:hover:not(:disabled) {
  background: #f8f8f0;
  border-color: var(--line-bright);
}

.node-card.is-active {
  color: #f2f3e8;
  background: var(--line-bright);
  border-color: var(--line-bright);
  border-left-color: var(--accent);
}

.node-card.is-active .node-card-name {
  color: #b9beb0;
}

.node-card.is-active .node-card-main strong {
  color: #f5f6e9;
}

.node-card.is-active .node-p2p {
  color: #92988a;
}

.node-card.is-offline {
  opacity: 0.48;
  cursor: not-allowed;
}

.node-card.is-pending {
  opacity: 0.68;
  cursor: wait;
}

.node-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.node-card-name {
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.node-card-state {
  display: flex;
  align-items: center;
  gap: 7px;
}

.node-active-mark {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.1em;
}

.node-led {
  width: 6px;
  height: 6px;
  background: var(--muted-deep);
  border-radius: 50%;
}

.node-led.is-online {
  background: var(--cyan);
  box-shadow: 0 0 8px rgba(43, 125, 118, 0.45);
}

.node-led.is-offline {
  background: var(--danger);
}

.node-led.is-pending {
  background: var(--amber);
  animation: led-pulse 1.2s ease-in-out infinite;
}

.node-card-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
}

.node-card-main strong {
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1;
}

.node-p2p {
  color: var(--muted-deep);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.add-toggle {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  margin-top: 10px;
  padding: 12px 0;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-align: left;
  background: none;
  border: 0;
  border-bottom: 1px dashed var(--line);
  cursor: pointer;
  transition: color 0.18s ease;
}

.add-toggle:hover {
  color: var(--amber);
}

.add-symbol {
  color: var(--amber);
  font-family: var(--font-sans);
  font-size: 17px;
  line-height: 1;
}

.add-toggle-en {
  margin-left: auto;
  color: var(--muted-deep);
  font-size: 12px;
}

.add-form {
  margin-top: 12px;
  padding: 14px;
  background: var(--panel);
  border: 1px dashed var(--line-bright);
}

.add-form-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.12em;
}

.add-form-head span:last-child {
  color: var(--muted-deep);
}

.add-input-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 12px;
  padding-bottom: 7px;
  border-bottom: 1px solid var(--line-bright);
}

.input-prompt {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 13px;
}

.add-input-row input {
  width: 100%;
  min-width: 0;
  padding: 4px 0;
  color: var(--text);
  background: transparent;
  border: 0;
  outline: none;
  font-family: var(--font-mono);
  font-size: 11px;
}

.add-input-row input::placeholder {
  color: var(--muted-deep);
}

.add-form-hint {
  margin: 9px 0 0;
  color: var(--muted-deep);
  font-size: 10px;
  line-height: 1.55;
}

.add-form-hint code {
  color: var(--muted);
}

.form-error {
  margin: 9px 0 0;
  color: var(--danger);
  font-size: 10px;
  line-height: 1.55;
}

.add-form-actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.mini-primary,
.mini-ghost {
  padding: 8px 10px;
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
  border: 1px solid;
  border-radius: 0;
  cursor: pointer;
  transition:
    color 0.18s ease,
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.mini-primary {
  color: var(--line-bright);
  background: var(--accent);
  border-color: var(--line-bright);
}

.mini-primary:hover:not(:disabled) {
  background: #f2f7b0;
  border-color: var(--line-bright);
}

.mini-primary:disabled {
  opacity: 0.6;
  cursor: wait;
}

.mini-ghost {
  color: var(--muted);
  background: transparent;
  border-color: var(--line-bright);
}

.mini-ghost:hover {
  color: var(--text);
  border-color: var(--muted);
}

.sync-button {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  padding: 14px;
  color: var(--line-bright);
  text-align: left;
  background: var(--accent);
  border: 1px solid var(--line-bright);
  border-radius: 0;
  box-shadow: 5px 5px 0 var(--line-bright);
  cursor: pointer;
  transition:
    background-color 0.18s ease,
    box-shadow 0.18s ease,
    transform 0.18s ease;
}

.sync-button:hover:not(:disabled) {
  background: #f2f7b0;
  box-shadow: 7px 7px 0 var(--line-bright);
  transform: translate(-1px, -1px);
}

.sync-button:disabled {
  opacity: 0.62;
  cursor: wait;
}

.sync-icon {
  display: grid;
  flex: none;
  place-items: center;
  width: 30px;
  height: 30px;
  border: 1px solid rgba(17, 19, 15, 0.28);
}

.sync-copy {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sync-copy strong {
  font-size: 15px;
  font-weight: 700;
}

.sync-copy small {
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
  opacity: 0.7;
}

.sync-arrow {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 16px;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 16px;
  cursor: pointer;
}

.toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.toggle-copy strong {
  color: var(--text);
  font-size: 14px;
  font-weight: 600;
}

.toggle-copy small {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
}

.switch {
  position: relative;
  flex: none;
  width: 48px;
  height: 24px;
  padding: 3px;
  background: #d0d2c8;
  border: 1px solid var(--line-bright);
  transition:
    background-color 0.18s ease,
    border-color 0.18s ease;
}

.switch::after {
  position: absolute;
  top: 50%;
  right: 5px;
  color: var(--muted-deep);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.04em;
  content: "OFF";
  transform: translateY(-50%);
  transition: color 0.18s ease;
}

.switch span {
  position: relative;
  z-index: 1;
  display: block;
  width: 16px;
  height: 16px;
  background: var(--muted);
  transition:
    transform 0.18s ease,
    background-color 0.18s ease;
}

.switch.is-on {
  background: var(--accent);
  border-color: var(--line-bright);
}

.switch.is-on::after {
  right: auto;
  left: 5px;
  color: var(--line-bright);
  content: "ON";
}

.switch.is-on span {
  background: var(--line-bright);
  transform: translateX(24px);
}

.toggle-row:focus-within .switch {
  outline: 1px solid var(--line-bright);
  outline-offset: 3px;
}

.last-sync {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 16px;
  padding-top: 10px;
  color: var(--muted-deep);
  font-family: var(--font-mono);
  font-size: 10px;
  letter-spacing: 0.1em;
  border-top: 1px dashed var(--line);
}

.last-sync time {
  color: var(--muted);
}

.telemetry-list {
  margin: 0;
}

.telemetry-list > div {
  display: grid;
  grid-template-columns: 104px minmax(0, 1fr);
  gap: 10px;
  padding: 10px 0;
  border-bottom: 1px solid rgba(184, 186, 176, 0.72);
}

.telemetry-list > div:last-child {
  border-bottom: 0;
}

.telemetry-list dt {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.06em;
}

.telemetry-list dd {
  min-width: 0;
  margin: 0;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 13px;
  overflow-wrap: anywhere;
}

.telemetry-list dd.mono {
  color: var(--amber);
}

.telemetry-list dd.state-online {
  color: var(--cyan);
}

.telemetry-list dd.state-pending {
  color: var(--amber);
}

.telemetry-list dd.state-offline {
  color: var(--danger);
}

.ledger {
  min-width: 0;
}

.ledger-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding-bottom: 18px;
  border-bottom: 1px solid var(--line);
}

.section-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 12px;
  letter-spacing: 0.12em;
}

.section-label span {
  color: var(--amber);
}

.ledger-head h2 {
  margin: 0;
  color: var(--text);
  font-family: var(--font-display);
  font-size: clamp(34px, 3.4vw, 42px);
  font-weight: 600;
  letter-spacing: -0.04em;
  line-height: 1;
}

.ledger-head h2 sup {
  margin-left: 5px;
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 400;
  letter-spacing: 0.05em;
  vertical-align: top;
}

.ledger-actions {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 2px;
}

.live-badge {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 6px 10px;
  color: var(--line-bright);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.12em;
  background: var(--accent);
  border: 1px solid var(--line-bright);
}

.live-dot {
  width: 5px;
  height: 5px;
  background: var(--line-bright);
  border-radius: 50%;
  animation: led-pulse 1.6s ease-in-out infinite;
}

.ledger-meta {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0 20px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.1em;
}

.block-stack {
  display: flex;
  flex-direction: column;
  gap: 22px;
  min-width: 0;
}

.state-panel {
  position: relative;
  overflow: hidden;
  padding: 40px 32px;
  background: var(--panel);
  border: 1px dashed var(--line-bright);
}

.state-panel::before {
  position: absolute;
  top: -1px;
  left: -1px;
  width: 22px;
  height: 22px;
  border-top: 2px solid var(--amber);
  border-left: 2px solid var(--amber);
  content: "";
  opacity: 0.8;
}

.state-code {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.18em;
}

.state-panel h3 {
  margin: 16px 0 8px;
  color: var(--text);
  font-family: var(--font-display);
  font-size: 26px;
  font-weight: 600;
  letter-spacing: -0.03em;
}

.state-panel p {
  max-width: 60ch;
  margin: 0 0 12px;
  color: var(--muted);
  font-size: 13px;
  line-height: 1.7;
}

.state-panel code {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 11px;
}

.state-hint {
  display: block;
  margin: 10px 0 18px;
  padding: 10px 12px;
  color: var(--muted);
  background: var(--bg);
  border-left: 2px solid var(--line-bright);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.6;
  white-space: pre-wrap;
}

.state-error {
  border-color: rgba(192, 57, 34, 0.28);
}

.state-error .state-code {
  color: var(--danger);
}

.state-error .state-hint {
  border-left-color: rgba(192, 57, 34, 0.4);
}

.state-loading {
  min-height: 190px;
}

.scan-track {
  width: 100%;
  height: 2px;
  margin-top: 26px;
  overflow: hidden;
  background: var(--line);
}

.scan-track span {
  display: block;
  width: 28%;
  height: 100%;
  background: var(--amber);
  animation: scan 1.3s ease-in-out infinite;
}

.inline-alert {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 16px;
  padding: 10px 12px;
  color: var(--amber);
  background: rgba(180, 81, 30, 0.055);
  border: 1px solid rgba(180, 81, 30, 0.2);
  font-family: var(--font-mono);
  font-size: 10px;
  line-height: 1.5;
}

.inline-alert button {
  flex: none;
  margin-left: auto;
  padding: 4px 7px;
  color: var(--amber);
  background: transparent;
  border: 1px solid rgba(180, 81, 30, 0.3);
  cursor: pointer;
}

.inline-alert button:hover {
  background: rgba(180, 81, 30, 0.1);
}

.site-footer {
  display: flex;
  align-items: center;
  gap: 18px;
  margin-top: 10px;
  padding: 18px 20px;
  color: #b6bbaa;
  font-family: var(--font-mono);
  font-size: 11px;
  letter-spacing: 0.08em;
  background: var(--line-bright);
  border-top: 1px solid var(--line-bright);
}

.footer-brand {
  color: #f1f1e8;
}

.footer-brand i {
  color: var(--accent);
  font-style: normal;
}

.footer-divider {
  width: 24px;
  height: 1px;
  background: #596052;
}

.footer-api {
  margin-left: auto;
  color: #b2b7a9;
  overflow-wrap: anywhere;
}

.footer-peers {
  color: #b2b7a9;
}

.sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}

@keyframes led-pulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.35;
    transform: scale(0.8);
  }
}

@keyframes scan {
  0% {
    transform: translateX(-110%);
  }
  100% {
    transform: translateX(360%);
  }
}

@media (max-width: 1180px) {
  .console {
    grid-template-columns: 280px minmax(0, 1fr);
  }

  .hero {
    gap: 42px;
  }
}

@media (max-width: 980px) {
  .hero {
    grid-template-columns: 1fr;
    gap: 32px;
  }

  .hero-aside {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(280px, 0.8fr);
    gap: 32px;
    align-items: end;
  }

  .console {
    grid-template-columns: 1fr;
  }

  .rail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    column-gap: 32px;
  }

  .rail-section:first-child {
    grid-column: 1 / -1;
  }

  .node-stack {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

@media (max-width: 760px) {
  .hero,
  .console,
  .site-footer {
    width: calc(100% - 40px);
  }

  .topbar {
    height: 62px;
    padding: 0 20px;
  }

  .network-label {
    display: none;
  }

  .network-state {
    padding-left: 14px;
  }

  .hero-aside {
    grid-template-columns: 1fr;
  }

  .rail {
    grid-template-columns: 1fr;
  }

  .rail-section:first-child {
    grid-column: auto;
  }

  .node-stack {
    grid-template-columns: 1fr;
  }

  .ledger-head {
    align-items: flex-start;
  }

  .ledger-head h2 {
    font-size: 32px;
  }

  .ledger-meta {
    padding-bottom: 16px;
  }
}

@media (max-width: 520px) {
  .hero,
  .console,
  .site-footer {
    width: calc(100% - 32px);
  }

  .brand-copy small {
    display: none;
  }

  .network-text {
    display: none;
  }

  .network-state {
    gap: 8px;
    padding-left: 12px;
  }

  .eyebrow {
    font-size: 10px;
    letter-spacing: 0.1em;
  }

  .stat {
    padding-right: 8px;
  }

  .stat-label {
    font-size: 10px;
    letter-spacing: 0.04em;
  }

  .stat strong {
    font-size: 30px;
  }

  .ledger-head {
    flex-direction: column;
    gap: 14px;
  }

  .ledger-actions {
    width: 100%;
    justify-content: space-between;
  }

  .ledger-meta {
    flex-direction: column;
    gap: 6px;
  }

  .state-panel {
    padding: 28px 20px;
  }

  .site-footer {
    flex-wrap: wrap;
    gap: 10px 14px;
  }

  .footer-divider {
    display: none;
  }

  .footer-api {
    width: 100%;
    margin-left: 0;
  }
}
/* --------------------------------------------------------------------------
   HUD motion layer
   -------------------------------------------------------------------------- */
.hero {
  position: relative;
  overflow: hidden;
  animation: hero-boot 0.75s var(--ease-reveal) 0s both;
}

.hero > * {
  position: relative;
  z-index: 1;
}

.hero-aside {
  animation: aside-in 0.7s var(--ease-reveal) 0s both;
}

.rail-section {
  animation: none;
}

.rail-section:nth-of-type(1) {
  animation-delay: 0.12s;
}

.rail-section:nth-of-type(2) {
  animation-delay: 0.2s;
}

.rail-section:nth-of-type(3) {
  animation-delay: 0.28s;
}

.node-card {
  overflow: hidden;
}

.node-card::after {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -60%;
  width: 46%;
  pointer-events: none;
  content: "";
  background: linear-gradient(90deg, transparent, rgba(var(--accent-rgb), 0.16), transparent);
  transform: skewX(-18deg);
}

.node-card:hover:not(:disabled)::after {
  animation: node-scan 0.65s ease-out;
}

.node-card.is-active .node-led {
  animation: active-node-pulse 2.2s ease-in-out infinite;
}

.sync-button {
  position: relative;
  overflow: hidden;
}

.sync-button > * {
  position: relative;
  z-index: 1;
}

.sync-button::after {
  position: absolute;
  top: 0;
  bottom: 0;
  left: -40%;
  z-index: 0;
  width: 34%;
  background: linear-gradient(90deg, transparent, rgba(23, 25, 20, 0.14), transparent);
  pointer-events: none;
  content: "";
  transform: skewX(-16deg);
  animation: sync-sweep 5.6s 1s cubic-bezier(0.4, 0, 0.2, 1) infinite;
}

.sync-arrow {
  transition: transform 0.2s ease;
}

.sync-button:hover:not(:disabled) .sync-arrow {
  transform: translate(2px, -2px);
}

.sync-button:active:not(:disabled) {
  box-shadow: 2px 2px 0 var(--line-bright);
  transform: translate(2px, 2px);
}

.live-dot {
  position: relative;
}

.live-dot::after {
  position: absolute;
  inset: -4px;
  border: 1px solid rgba(23, 25, 20, 0.45);
  border-radius: 50%;
  pointer-events: none;
  content: "";
  animation: live-ring 2.4s ease-out infinite;
}

.network-led.is-online {
  animation: led-pulse 2.4s ease-in-out infinite;
}

@keyframes hero-boot {
  from {
    opacity: 0;
    transform: translateY(10px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes title-reveal {
  from {
    opacity: 0;
    clip-path: inset(0 0 100% 0);
    transform: translateY(12px);
  }

  to {
    opacity: 1;
    clip-path: inset(0);
    transform: none;
  }
}

@keyframes outline-reveal {
  from {
    opacity: 0;
    letter-spacing: 0.02em;
  }

  to {
    opacity: 1;
    letter-spacing: -0.055em;
  }
}

@keyframes aside-in {
  from {
    opacity: 0;
    transform: translateY(8px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes hero-scan {
  0%,
  62% {
    left: -36%;
    opacity: 0;
  }

  68% {
    opacity: 1;
  }

  86%,
  100% {
    left: 118%;
    opacity: 0;
  }
}

@keyframes rail-in {
  from {
    opacity: 0;
    transform: translateX(-10px);
  }

  to {
    opacity: 1;
    transform: none;
  }
}

@keyframes node-scan {
  0% {
    left: -60%;
    opacity: 0;
  }

  18% {
    opacity: 1;
  }

  100% {
    left: 120%;
    opacity: 0;
  }
}

@keyframes active-node-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(43, 125, 118, 0);
  }

  50% {
    box-shadow: 0 0 0 4px rgba(43, 125, 118, 0.14);
  }
}

@keyframes sync-sweep {
  0%,
  54% {
    left: -40%;
    opacity: 0;
  }

  60% {
    opacity: 1;
  }

  78%,
  100% {
    left: 136%;
    opacity: 0;
  }
}

@keyframes live-ring {
  0% {
    opacity: 0.65;
    transform: scale(0.55);
  }

  74%,
  100% {
    opacity: 0;
    transform: scale(1.75);
  }
}

/* --------------------------------------------------------------------------
   LIVE FIELD layer
   -------------------------------------------------------------------------- */
.app {
  position: relative;
  isolation: isolate;
}

.topbar {
  transition:
    height 0.24s ease,
    background-color 0.24s ease,
    box-shadow 0.24s ease;
}

.topbar.is-scrolled {
  height: 58px;
  background: rgba(17, 19, 15, 0.98);
  box-shadow: 0 1px 0 rgba(var(--accent-rgb), 0.2);
}

.hero,
.console,
.site-footer {
  position: relative;
  z-index: 3;
}

.switch-wipe {
  position: fixed;
  inset: 0;
  z-index: 80;
  pointer-events: none;
  background:
    linear-gradient(90deg, transparent 0%, rgba(var(--accent-rgb), 0.2) 48%, transparent 100%),
    repeating-linear-gradient(90deg, transparent 0 68px, rgba(23, 25, 20, 0.045) 68px 69px);
  animation: switch-wipe 0.7s cubic-bezier(0.2, 0.8, 0.3, 1) both;
}

.is-chain-fresh .ledger {
  animation: ledger-fresh 1.05s cubic-bezier(0.18, 0.8, 0.25, 1);
}

.node-enter-active,
.node-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s cubic-bezier(0.18, 0.8, 0.25, 1);
}

.node-enter-from,
.node-leave-to {
  opacity: 0;
  transform: translateX(-8px);
}

.node-move {
  transition: transform 0.38s cubic-bezier(0.18, 0.8, 0.25, 1);
}

.form-expand-enter-active,
.form-expand-leave-active {
  overflow: hidden;
  transition:
    opacity 0.26s ease,
    transform 0.26s ease,
    max-height 0.32s ease;
}

.form-expand-enter-from,
.form-expand-leave-to {
  max-height: 0;
  opacity: 0;
  transform: translateY(-6px);
}

.form-expand-enter-to,
.form-expand-leave-from {
  max-height: 520px;
}

@keyframes switch-wipe {
  from {
    opacity: 0;
    transform: translateX(-6%);
  }

  35% {
    opacity: 1;
  }

  to {
    opacity: 0;
    transform: translateX(6%);
  }
}

@keyframes ledger-fresh {
  0% {
    box-shadow: 0 0 0 0 rgba(var(--accent-rgb), 0.32);
  }

  35% {
    box-shadow: 0 0 0 8px rgba(var(--accent-rgb), 0.08);
  }

  100% {
    box-shadow: 0 0 0 18px rgba(var(--accent-rgb), 0);
  }
}

.hero-description,
.hero-stats {
  translate: calc(var(--pointer-nx, 0.5) * -8px) calc(var(--pointer-ny, 0.5) * -5px);
  transition: translate 0.24s ease-out;
}

.node-card {
  transform: perspective(900px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
  transition:
    transform 0.16s ease-out,
    background-color 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;
}

.sync-button {
  translate: var(--magnet-x, 0px) var(--magnet-y, 0px);
  transition:
    translate 0.14s ease-out,
    box-shadow 0.18s ease;
}

@media (prefers-reduced-motion: reduce) {
  .switch-wipe {
    display: none;
  }

  .hero-description,
  .hero-stats,
  .sync-button {
    translate: none;
    transition: none;
  }

  .node-card {
    transform: none;
    transition: none;
  }

  .topbar,
  .node-enter-active,
  .node-leave-active,
  .node-move,
  .form-expand-enter-active,
  .form-expand-leave-active {
    transition: none;
  }

  .is-chain-fresh .ledger {
    animation: none;
  }
}

/* --------------------------------------------------------------------------
   Endfield-inspired editorial shell
   -------------------------------------------------------------------------- */
.app {
  --nav-width: 64px;
  --gutter: clamp(22px, 4.4vw, 68px);
  padding-left: var(--nav-width);
}

.status-strip {
  position: relative;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 18px;
  min-height: 34px;
  padding: 0 var(--gutter);
  color: var(--text);
  background: rgba(239, 237, 227, 0.9);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.status-strip-brand {
  color: var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.status-strip-copy {
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 9px;
  letter-spacing: 0.04em;
}

.status-strip-copy i {
  color: var(--amber);
  font-style: normal;
}

.status-strip-api {
  margin-left: auto;
  color: var(--muted);
}

.status-strip-state {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--line-bright);
  font-weight: 600;
}

.status-strip-state i {
  width: 5px;
  height: 5px;
  background: var(--muted);
  border-radius: 50%;
}

.status-strip-state i.is-online {
  background: var(--cyan);
  box-shadow: 0 0 7px rgba(43, 125, 118, 0.55);
}

.status-strip-state i.is-offline {
  background: var(--danger);
}

.status-strip-state i.is-pending {
  background: var(--amber);
}

.hero {
  position: relative;
  isolation: isolate;
  display: grid;
  grid-template-columns: minmax(0, 1fr) 238px;
  gap: 30px;
  align-items: stretch;
  min-height: calc(100svh - 34px);
  padding: clamp(30px, 4vw, 54px) var(--gutter) 36px;
  overflow: hidden;
  border-bottom: 1px solid var(--line-bright);
}

.hero-copy {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  min-width: 0;
}

.hero-center {
  position: absolute;
  top: 50%;
  right: 0;
  left: 0;
  transform: translateY(calc(-50% - 18px));
}

@media (max-width: 1179px) {
  .hero-center {
    transform: translateY(calc(-50% - 5px));
  }
}

@media (max-width: 640px) {
  .hero-center {
    transform: translateY(calc(-50% + 15px));
  }
}

.eyebrow {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 9px;
  margin-bottom: 24px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.12em;
  line-height: 1.4;
}

.eyebrow span:first-of-type {
  color: var(--amber);
}

.eyebrow-line {
  width: 44px;
  height: 4px;
  background: var(--accent);
  border: 1px solid var(--line-bright);
}

.eyebrow-en {
  color: var(--muted-deep);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.hero-title {
  position: relative;
  width: 100%;
  padding: clamp(10px, 2vw, 24px) 0 0;
}

.hero-bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  max-width: 960px;
  margin-top: 22px;
  padding-top: 16px;
  border-top: 1px solid var(--line-bright);
}

.hero-description {
  max-width: 540px;
  margin: 0;
  color: var(--text-dim);
  font-size: 15px;
  line-height: 1.75;
}

.hero-actions {
  display: flex;
  align-items: center;
  gap: 18px;
  flex-shrink: 0;
}

.hero-cta {
  display: inline-flex;
  align-items: center;
  gap: 20px;
  height: 46px;
  padding: 0 13px 0 18px;
  color: var(--line-bright);
  background: var(--accent);
  border: 1px solid var(--line-bright);
  box-shadow: 4px 4px 0 var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: transform 0.16s ease, box-shadow 0.16s ease;
}

.hero-cta b {
  display: grid;
  width: 25px;
  height: 25px;
  place-items: center;
  color: var(--accent);
  background: var(--line-bright);
  font-family: var(--font-mono);
  font-size: 16px;
  transition: transform 0.18s ease;
}

.hero-cta:hover {
  box-shadow: 6px 6px 0 var(--line-bright);
  transform: translate(-1px, -1px);
}

.hero-cta:hover b {
  transform: translate(3px, 3px);
}

.hero-cta:active {
  box-shadow: 1px 1px 0 var(--line-bright);
  transform: translate(3px, 3px);
}

.hero-cta:active b {
  transform: translate(1px, 1px);
}

.hero-link {
  padding: 0 0 3px;
  color: var(--text);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.hero-link span {
  display: inline-block;
  color: var(--amber);
  transition: transform 0.18s ease;
}

.hero-link:hover span {
  transform: translate(3px, -3px);
}

.hero-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  gap: 22px;
  padding: 4px 0 4px 18px;
  border-left: 1px solid var(--line-bright);
}

.hero-side-line {
  width: 1px;
  height: 48px;
  background: var(--accent);
}

.hero-side-label,
.hero-side-meta {
  color: var(--muted);
  font-size: 8px;
  letter-spacing: 0.12em;
  line-height: 1.8;
  text-align: right;
}

.hero-side-label {
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.hero-side-meta {
  font-family: var(--font-mono);
}

.hero-side-cn {
  color: var(--line-bright);
  font-family: var(--font-cn-display);
  font-size: clamp(20px, 1.8vw, 28px);
  font-weight: 900;
  letter-spacing: 0.16em;
  line-height: 1.1;
  text-align: right;
  writing-mode: vertical-rl;
}

.hero-ribbon {
  position: relative;
  display: grid;
  grid-template-columns: 250px minmax(0, 1fr);
  align-items: center;
  min-height: clamp(32px, 2.7vw, 46px);
  padding: 0 var(--gutter);
  overflow: hidden;
  color: var(--line-bright);
  background: var(--accent);
  border-bottom: 1px solid var(--line-bright);
}

.ribbon-brand {
  display: flex;
  align-items: center;
  align-self: stretch;
  margin-left: calc(var(--gutter) * -1);
  padding: 0 var(--gutter);
  color: var(--accent);
  background: var(--line-bright);
  font-family: var(--font-mono);
  font-size: clamp(7px, 0.56vw, 10px);
  font-weight: 700;
  letter-spacing: 0.1em;
  clip-path: polygon(0 0, 100% 0, calc(100% - 16px) 100%, 0 100%);
}

.ribbon-brand i {
  color: var(--accent);
  font-style: normal;
}

.ribbon-tail {
  justify-self: end;
  color: var(--line-bright);
  font-family: var(--font-mono);
  font-size: clamp(7px, 0.56vw, 10px);
  letter-spacing: 0.12em;
}

.status-belt {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  color: var(--accent);
  background: var(--line-bright);
  border-bottom: 1px solid var(--line-bright);
}

.belt-lead {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  gap: 8px;
  padding: 14px 18px;
  color: var(--accent);
  background: #10110e;
  border-right: 1px solid #3b3b33;
}

.belt-lead span {
  color: #a8aa9e;
  font-family: var(--font-cn-text);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.belt-lead strong {
  color: #f3f1e7;
  font-family: var(--font-cn-text);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
  line-height: 1.15;
  white-space: nowrap;
}

.belt-lead i {
  width: 38px;
  height: 3px;
  background: var(--accent);
}

.belt-stat {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: clamp(11px, 1.15vw, 18px) clamp(13px, 1.6vw, 26px) clamp(10px, 1vw, 15px);
  border-right: 1px solid #3b3b33;
}

.belt-stat:last-child {
  border-right: 0;
}

.belt-label {
  display: flex;
  align-items: baseline;
  flex-wrap: wrap;
  gap: 4px 7px;
  margin-bottom: 7px;
  color: #a8aa9e;
  font-family: var(--font-cn-text);
  font-size: clamp(10px, 0.76vw, 12px);
  font-weight: 600;
  letter-spacing: 0.08em;
}

.belt-label em {
  color: #77796f;
  font-family: var(--font-mono);
  font-size: clamp(7px, 0.52vw, 9px);
  font-style: normal;
  font-weight: 500;
  letter-spacing: 0.08em;
  white-space: nowrap;
}

.belt-stat strong {
  color: var(--accent);
  font-family: var(--font-display);
  font-size: clamp(30px, 2.8vw, 46px);
  font-weight: 700;
  letter-spacing: -0.05em;
  line-height: 0.86;
}

.belt-stat small {
  margin-top: 6px;
  color: #a8aa9e;
  font-family: var(--font-mono);
  font-size: clamp(7px, 0.55vw, 9px);
  letter-spacing: 0.08em;
}

.system-banner {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 22px;
  padding: 26px var(--gutter) 18px;
  border-bottom: 1px solid var(--line);
}

.system-banner-index,
.system-banner-meta {
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 9px;
  letter-spacing: 0.08em;
  line-height: 1.7;
}

.system-banner-meta {
  text-align: right;
}

.system-banner-title {
  margin: 0;
  color: var(--line-bright);
  font-family: var(--font-cn-display);
  font-size: clamp(34px, 4.8vw, 68px);
  font-weight: 900;
  letter-spacing: 0.08em;
  line-height: 0.95;
  text-align: center;
}

.system-banner-title b {
  color: var(--accent);
  -webkit-text-stroke: 1px var(--line-bright);
  font-family: var(--font-display);
  font-weight: 700;
}

.console {
  display: grid;
  grid-template-columns: 356px minmax(0, 1fr);
  gap: 0;
  width: 100%;
  max-width: none;
  margin: 0;
  padding: 24px var(--gutter) 58px;
  align-items: start;
}

.rail {
  position: sticky;
  top: 18px;
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 22px 28px 0 0;
  border-right: 1px solid var(--line-bright);
}

.rail-section {
  margin: 0;
  padding: 14px 0 22px;
  border-top: 2px solid var(--line-bright);
  scroll-margin-top: 22px;
}

.rail-section + .rail-section {
  margin-top: 20px;
}

.section-head {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  margin-bottom: 6px;
}

.section-index {
  display: inline-grid;
  width: 24px;
  height: 21px;
  color: var(--accent);
  background: var(--line-bright);
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 700;
  place-items: center;
  letter-spacing: 0.02em;
}

.section-head h2 {
  margin: 0;
  color: var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: 16px;
  font-weight: 700;
  letter-spacing: 0.06em;
  line-height: 1;
}

.section-action {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-left: auto;
  padding: 2px 0;
  color: var(--text-dim);
  background: transparent;
  border: 0;
  border-bottom: 1px solid var(--line-bright);
  font-family: var(--font-cn-text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.04em;
  cursor: pointer;
}

.section-action:disabled {
  color: var(--muted);
  cursor: wait;
}

.section-action :deep(.refresh-icon) {
  width: 14px;
  height: 14px;
}

.section-sub {
  margin: 0 0 12px;
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 12px;
  letter-spacing: 0.04em;
}

.node-stack {
  display: flex;
  flex-direction: column;
  border-top: 1px solid var(--line-bright);
}

.node-card {
  position: relative;
  display: block;
  width: 100%;
  min-height: 74px;
  padding: 13px 12px 12px 61px;
  color: var(--text);
  text-align: left;
  background: var(--panel);
  border: 0;
  border-bottom: 1px solid var(--line);
  cursor: pointer;
  transform: perspective(900px) rotateX(var(--tilt-x, 0deg)) rotateY(var(--tilt-y, 0deg));
}

.node-card:hover {
  background: #fbf9f1;
}

.node-card.is-active {
  color: #f4f1e4;
  background: var(--line-bright);
  border-color: var(--line-bright);
}

.node-card.is-offline {
  opacity: 0.58;
}

.node-card.is-pending {
  opacity: 0.75;
}

.node-port-ring {
  position: absolute;
  top: 50%;
  left: 12px;
  display: grid;
  width: 36px;
  height: 36px;
  place-items: center;
  color: var(--muted);
  border: 1px solid var(--line);
  border-radius: 50%;
  font-family: var(--font-mono);
  font-size: 9px;
  font-weight: 600;
  letter-spacing: -0.02em;
  transform: translateY(-50%);
  transition: border-color 0.18s ease, color 0.18s ease;
}

.node-card.is-active .node-port-ring {
  color: var(--accent);
  border-color: var(--accent);
}

.node-card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  min-width: 0;
}

.node-card-name {
  color: currentColor;
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.08em;
}

.node-card-state {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}

.node-active-mark {
  color: var(--line-bright);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.node-card.is-active .node-active-mark {
  color: var(--accent);
}

.node-led {
  width: 5px;
  height: 5px;
  background: var(--muted);
  border-radius: 50%;
}

.node-led.is-online {
  background: var(--cyan);
  box-shadow: 0 0 0 3px rgba(43, 125, 118, 0.12);
}

.node-led.is-offline {
  background: var(--danger);
}

.node-led.is-pending {
  background: var(--amber);
  animation: node-pulse 1.1s ease-in-out infinite;
}

.node-card-main {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 8px;
  margin-top: 9px;
}

.node-card-main strong {
  color: currentColor;
  font-family: var(--font-display);
  font-size: 25px;
  font-weight: 700;
  letter-spacing: -0.04em;
  line-height: 0.9;
}

.node-p2p {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.04em;
  white-space: nowrap;
}

.node-card.is-active .node-p2p {
  color: #b9b9ac;
}

.add-toggle {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 40px;
  margin-top: 8px;
  padding: 0 4px;
  color: var(--text);
  background: transparent;
  border: 1px solid var(--line-bright);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
}

.add-toggle:hover {
  background: var(--accent);
}

.add-symbol {
  display: grid;
  width: 30px;
  height: 30px;
  margin-left: -1px;
  place-items: center;
  color: var(--accent);
  background: var(--line-bright);
  font-family: var(--font-mono);
  font-size: 19px;
  line-height: 1;
}

.add-toggle-en {
  margin-left: auto;
  padding-right: 7px;
  color: var(--muted);
  font-size: 9px;
  letter-spacing: 0.08em;
}

.add-toggle:hover .add-toggle-en {
  color: var(--line-bright);
}

.add-panel {
  display: grid;
  grid-template-rows: 0fr;
  margin-top: 0;
  opacity: 0;
  transform: translateY(-4px);
  transition:
    grid-template-rows 0.38s cubic-bezier(0.4, 0, 0.2, 1),
    opacity 0.22s ease,
    transform 0.38s cubic-bezier(0.4, 0, 0.2, 1),
    margin-top 0.38s cubic-bezier(0.4, 0, 0.2, 1);
}

.add-panel.is-open {
  grid-template-rows: 1fr;
  margin-top: 10px;
  opacity: 1;
  transform: none;
}

.add-panel-inner {
  min-height: 0;
  overflow: hidden;
}

.add-form {
  padding: 12px;
  background: var(--panel);
  border: 1px dashed var(--line-bright);
}

.add-form-head {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.add-input-row {
  display: flex;
  align-items: center;
  height: 38px;
  background: var(--bg-raised);
  border: 1px solid var(--line-bright);
}

.input-prompt {
  padding: 0 6px 0 10px;
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 13px;
}

.add-input-row input {
  width: 100%;
  height: 100%;
  padding: 0 8px 0 0;
  color: var(--text);
  background: transparent;
  border: 0;
  outline: 0;
  font-family: var(--font-mono);
  font-size: 11px;
}

.add-form-hint {
  margin: 8px 0;
  color: var(--muted);
  font-size: 10px;
  line-height: 1.5;
}

.add-form-actions {
  display: flex;
  gap: 7px;
  margin-top: 9px;
}

.mini-primary,
.mini-ghost {
  height: 31px;
  padding: 0 11px;
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  cursor: pointer;
}

.mini-primary {
  color: var(--line-bright);
  background: var(--accent);
  border: 1px solid var(--line-bright);
}

.mini-ghost {
  color: var(--text);
  background: transparent;
  border: 1px solid var(--line);
}

.sync-button {
  display: flex;
  align-items: center;
  gap: 11px;
  width: 100%;
  min-height: 58px;
  margin: 0;
  padding: 9px 12px 9px 9px;
  color: var(--line-bright);
  background: var(--accent);
  border: 1px solid var(--line-bright);
  box-shadow: 5px 5px 0 var(--line-bright);
  text-align: left;
  cursor: pointer;
}

.sync-button:disabled {
  cursor: wait;
  opacity: 0.7;
}

.sync-icon {
  display: grid;
  width: 38px;
  height: 38px;
  flex-shrink: 0;
  place-items: center;
  background: rgba(255, 255, 255, 0.26);
  border: 1px solid var(--line-bright);
}

.sync-icon :deep(.refresh-icon) {
  width: 21px;
  height: 21px;
}

.sync-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  min-width: 0;
}

.sync-copy strong {
  font-family: var(--font-sans);
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 0.01em;
}

.sync-copy small {
  color: rgba(22, 22, 22, 0.7);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.sync-arrow {
  margin-left: auto;
  font-family: var(--font-mono);
  font-size: 20px;
  font-weight: 400;
}

.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-top: 15px;
  cursor: pointer;
}

.toggle-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.toggle-copy strong {
  color: var(--text);
  font-size: 13px;
  font-weight: 600;
}

.toggle-copy small {
  color: var(--muted);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.switch {
  position: relative;
  display: block;
  width: 51px;
  height: 25px;
  flex-shrink: 0;
  background: var(--line-bright);
  border: 1px solid var(--line-bright);
}

.switch span {
  position: absolute;
  top: 3px;
  left: 3px;
  width: 17px;
  height: 17px;
  background: var(--panel);
  transition: left 0.2s ease, background 0.2s ease;
}

.switch.is-on span {
  left: 29px;
  background: var(--accent);
}

.last-sync {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 15px;
  padding-top: 8px;
  color: var(--muted);
  border-top: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.08em;
}

.last-sync span {
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  letter-spacing: 0.04em;
}

.telemetry-list {
  margin: 13px 0 0;
  border-top: 1px solid var(--line);
}

.telemetry-list > div {
  display: grid;
  grid-template-columns: 108px minmax(0, 1fr);
  gap: 9px;
  padding: 9px 0;
  border-bottom: 1px solid var(--line);
}

.telemetry-list dt {
  color: var(--muted);
  font-family: var(--font-cn-text);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.03em;
}

.telemetry-list dd {
  min-width: 0;
  margin: 0;
  color: var(--text);
  font-size: 12px;
  overflow-wrap: anywhere;
}

.telemetry-list dd.mono {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 9px;
}

.telemetry-list dd.state-online {
  color: var(--cyan);
  font-weight: 600;
}

.telemetry-list dd.state-offline {
  color: var(--danger);
}

.ledger {
  min-width: 0;
  padding: 22px 0 0 32px;
}

.ledger-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 20px;
  padding: 15px 0 13px;
  border-top: 3px solid var(--line-bright);
}

.section-label {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 7px;
  color: var(--text-dim);
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.11em;
}

.section-label span {
  display: inline-grid;
  width: 23px;
  height: 20px;
  color: var(--accent);
  background: var(--line-bright);
  font-size: 8px;
  place-items: center;
}

.section-label b {
  color: var(--accent);
  -webkit-text-stroke: 1px var(--line-bright);
  font-size: 24px;
  line-height: 0.5;
}

.ledger-head h2 {
  margin: 0;
  color: var(--line-bright);
  font-family: var(--font-display);
  font-size: clamp(42px, 4.4vw, 64px);
  font-weight: 700;
  letter-spacing: -0.05em;
  line-height: 0.88;
}

.ledger-head h2 sup {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0;
  vertical-align: top;
}

.ledger-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.live-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 26px;
  padding: 0 8px;
  color: var(--line-bright);
  background: var(--accent);
  border: 1px solid var(--line-bright);
  font-family: var(--font-mono);
  font-size: 8px;
  font-weight: 700;
  letter-spacing: 0.1em;
}

.live-dot {
  width: 5px;
  height: 5px;
  background: var(--line-bright);
  border-radius: 50%;
  animation: live-blink 1.5s ease-in-out infinite;
}

.icon-button {
  display: grid;
  width: 30px;
  height: 30px;
  color: var(--line-bright);
  background: transparent;
  border: 1px solid var(--line-bright);
  place-items: center;
  cursor: pointer;
}

.icon-button:hover {
  color: var(--accent);
  background: var(--line-bright);
}

.icon-button :deep(.refresh-icon) {
  width: 15px;
  height: 15px;
}

.ledger-meta {
  display: flex;
  justify-content: space-between;
  gap: 16px;
  margin: 0 0 11px;
  padding-bottom: 10px;
  color: var(--muted);
  border-bottom: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 8px;
  letter-spacing: 0.06em;
}

.block-stack {
  display: flex;
  flex-direction: column;
  gap: 30px;
  margin-top: 18px;
}

.inline-alert,
.state-panel {
  border: 1px solid var(--line-bright);
  background: var(--panel);
}

.inline-alert {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 12px 14px;
  color: var(--amber);
  font-size: 12px;
}

.inline-alert button {
  color: var(--line-bright);
  background: var(--accent);
  border: 1px solid var(--line-bright);
  font-family: var(--font-mono);
  font-size: 10px;
  cursor: pointer;
}

.state-panel {
  padding: 25px;
}

.state-code {
  color: var(--amber);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.1em;
}

.state-panel h3 {
  margin: 12px 0 8px;
  font-family: var(--font-display);
  font-size: 32px;
  letter-spacing: -0.03em;
}

.state-panel p {
  margin: 0 0 12px;
  color: var(--text-dim);
  font-size: 13px;
}

.state-hint {
  display: block;
  margin-bottom: 14px;
  padding: 10px;
  color: var(--amber);
  background: var(--bg-raised);
  font-family: var(--font-mono);
  font-size: 10px;
  overflow-wrap: anywhere;
}

.site-footer {
  color: var(--panel);
  background: var(--line-bright);
  border-top: 4px solid var(--accent);
}

.footer-main {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 28px;
  padding: 44px var(--gutter) 34px;
}

.footer-statement {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.footer-kicker {
  color: var(--accent);
  font-family: var(--font-mono);
  font-size: 9px;
  letter-spacing: 0.12em;
}

.footer-statement strong {
  color: #f2efe2;
  font-family: var(--font-cn-display);
  font-size: clamp(34px, 4.6vw, 64px);
  font-weight: 900;
  letter-spacing: 0.08em;
  line-height: 1.22;
}

.footer-side {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 17px;
  color: #a8aa9e;
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  letter-spacing: 0.06em;
}

.footer-top {
  display: inline-flex;
  align-items: center;
  gap: 13px;
  height: 34px;
  padding: 0 10px;
  color: var(--accent);
  background: transparent;
  border: 1px solid var(--accent);
  font-family: var(--font-cn-text);
  font-size: 10px;
  cursor: pointer;
}

.footer-top b {
  font-size: 15px;
  font-weight: 400;
}

.footer-bar {
  display: flex;
  align-items: center;
  gap: 14px;
  flex-wrap: wrap;
  padding: 13px var(--gutter) 15px;
  border-top: 1px solid #3b3b33;
  color: #a8aa9e;
  font-family: var(--font-cn-text);
  font-size: 9.5px;
  letter-spacing: 0.04em;
}

.footer-brand {
  color: var(--accent);
  font-weight: 600;
}

.footer-brand i {
  color: #777a6f;
  font-style: normal;
}

.footer-divider {
  width: 28px;
  height: 1px;
  background: #57594f;
}

.footer-api {
  color: #c3c4b8;
}

.footer-peers,
.footer-state {
  margin-left: auto;
}

.footer-state {
  color: var(--cyan);
}

@keyframes live-blink {
  0%,
  100% {
    opacity: 1;
  }

  50% {
    opacity: 0.25;
  }
}

@keyframes node-pulse {
  0%,
  100% {
    box-shadow: 0 0 0 0 rgba(180, 81, 30, 0.34);
  }

  50% {
    box-shadow: 0 0 0 5px rgba(180, 81, 30, 0.08);
  }
}

@media (max-width: 1280px) {
  .console {
    grid-template-columns: 325px minmax(0, 1fr);
  }

  .hero {
    grid-template-columns: minmax(0, 1fr) 190px;
  }

  .hero-cn {
    right: 0;
    font-size: clamp(58px, 8vw, 112px);
  }

  .ribbon-copy {
    padding-left: 20px;
  }

  .ribbon-copy small {
    display: none;
  }
}

@media (max-width: 1179px) {
  .app {
    padding-left: 0;
  }

  .status-strip {
    display: none;
  }

  .hero {
    grid-template-columns: 1fr;
    min-height: calc(100svh - 52px);
    padding: 38px var(--gutter) 38px;
  }

  .hero-side {
    display: none;
  }

  .hero :deep(.kinetic-title) {
    font-size: clamp(58px, 11vw, 118px);
  }

  .hero-cn {
    position: static;
    display: inline-block;
    margin-top: 9px;
    font-size: clamp(44px, 7vw, 80px);
    text-shadow: 2px 2px 0 var(--accent);
  }

  .hero-title {
    padding-bottom: 8px;
  }

  .hero-bottom {
    margin-top: 26px;
  }

  .status-belt {
    grid-template-columns: repeat(4, minmax(0, 1fr));
  }

  .console {
    grid-template-columns: 300px minmax(0, 1fr);
    padding-top: 20px;
  }

  .rail {
    position: static;
    padding-right: 22px;
  }

  .ledger {
    padding-left: 24px;
  }

  .system-banner {
    padding-top: 20px;
  }

  .ribbon-brand {
    width: 220px;
  }
}

@media (max-width: 900px) {
  .hero-ribbon {
    grid-template-columns: 210px minmax(0, 1fr);
  }

  .ribbon-copy strong {
    font-size: 11px;
  }

  .status-belt {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .belt-lead {
    grid-column: 1 / -1;
    flex-direction: row;
    align-items: center;
    gap: 10px;
    padding: 12px var(--gutter);
    border-right: 0;
    border-bottom: 1px solid #3b3b33;
  }

  .belt-lead strong {
    white-space: normal;
  }

  .belt-lead i {
    margin-left: auto;
  }

  .belt-stat:nth-child(2n) {
    border-right: 0;
  }

  .console {
    grid-template-columns: 1fr;
    padding-bottom: 38px;
  }

  .rail {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 0 24px;
    padding: 18px 0 0;
    border-right: 0;
    border-bottom: 1px solid var(--line-bright);
  }

  .rail-section {
    margin-top: 0;
  }

  .rail-section.telemetry {
    grid-column: 1 / -1;
  }

  .ledger {
    padding: 16px 0 0;
  }

  .system-banner {
    align-items: center;
  }

  .system-banner-index,
  .system-banner-meta {
    display: none;
  }

  .system-banner-title {
    text-align: left;
  }

  .footer-main {
    align-items: flex-start;
    flex-direction: column;
  }

  .footer-side {
    align-items: flex-start;
  }
}

@media (max-width: 760px) {
  .hero {
    min-height: calc(100svh - 48px);
    padding-top: 30px;
  }

  .eyebrow {
    margin-bottom: 18px;
    font-size: 9px;
  }

  .hero :deep(.kinetic-title) {
    font-size: clamp(52px, 13vw, 86px);
  }

  .hero-cn {
    font-size: clamp(39px, 11vw, 56px);
  }

  .hero-bottom {
    align-items: flex-start;
    flex-direction: column;
    gap: 18px;
    padding-top: 16px;
  }

  .hero-description {
    font-size: 13px;
    line-height: 1.65;
  }

  .hero-actions {
    width: 100%;
    justify-content: space-between;
  }

  .hero-ribbon {
    grid-template-columns: auto 1fr;
    min-height: 36px;
    padding-right: 14px;
  }

  .ribbon-brand {
    width: auto;
    margin-left: calc(var(--gutter) * -1);
    padding: 0 var(--gutter);
    clip-path: none;
  }

  .ribbon-copy {
    display: none;
  }

  .ribbon-meta {
    display: flex;
    justify-self: end;
  }

  .status-belt {
    grid-template-columns: 1fr 1fr;
  }

  .belt-stat {
    padding: 14px 14px 13px;
  }

  .belt-stat strong {
    font-size: 34px;
  }

  .system-banner {
    padding: 15px var(--gutter);
  }

  .system-banner-title {
    font-size: clamp(31px, 8.2vw, 44px);
  }

  .console {
    padding-left: var(--gutter);
    padding-right: var(--gutter);
  }

  .rail {
    display: flex;
    padding-top: 12px;
  }

  .rail-section {
    padding-top: 11px;
    padding-bottom: 18px;
  }

  .rail-section + .rail-section {
    margin-top: 13px;
  }

  .node-card {
    min-height: 68px;
    padding-left: 55px;
  }

  .node-card-main strong {
    font-size: 23px;
  }

  .ledger-head {
    align-items: flex-start;
    flex-direction: column;
    gap: 12px;
    padding-top: 12px;
  }

  .ledger-head h2 {
    font-size: 44px;
  }

  .ledger-actions {
    align-self: flex-end;
  }

  .block-stack {
    gap: 22px;
  }

  .footer-main {
    padding-top: 32px;
    padding-bottom: 26px;
  }

  .footer-statement strong {
    font-size: clamp(31px, 9vw, 48px);
  }

  .footer-bar {
    gap: 9px;
    font-size: 7px;
  }

  .footer-peers,
  .footer-state {
    margin-left: 0;
  }
}

@media (max-width: 520px) {
  .hero :deep(.kinetic-title) {
    font-size: clamp(46px, 13.6vw, 70px);
  }

  .hero-cn {
    font-size: 39px;
  }

  .hero-cta {
    height: 42px;
    font-size: 10px;
  }

  .hero-link {
    font-size: 9px;
  }

  .belt-stat strong {
    font-size: 30px;
  }

  .rail {
    gap: 0;
  }

  .node-card {
    padding-left: 52px;
  }

  .node-port-ring {
    left: 9px;
    width: 33px;
    height: 33px;
  }

  .section-head h2 {
    font-size: 13px;
  }

  .section-action {
    font-size: 9px;
  }

  .ledger-head h2 {
    font-size: 39px;
  }

  .footer-statement strong {
    font-size: 34px;
  }

  .footer-side {
    gap: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .hero-cta,
  .node-card,
  .node-led.is-pending,
  .live-dot {
    transition: none;
    animation: none;
  }

  .hero-cta:hover {
    transform: none;
  }
}
</style>
