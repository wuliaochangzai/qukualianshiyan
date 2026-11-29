#!/usr/bin/env node
'use strict'

const { spawn } = require('node:child_process')
const fs = require('node:fs')
const http = require('node:http')
const net = require('node:net')
const path = require('node:path')

const ROOT = path.resolve(__dirname, '..')
const BACKEND_DIR = path.join(ROOT, 'blockchaindemo')
const FRONTEND_DIR = path.join(ROOT, 'frontend')
const OPEN_BROWSER = !process.argv.includes('--no-open')
const FRONTEND_URL = 'http://127.0.0.1:5173/'

const COLORS = {
  system: 90,
  a: 33,
  b: 36,
  web: 32,
  error: 31,
}

const children = []
let shuttingDown = false

function color(code, text) {
  return `\x1b[${code}m${text}\x1b[0m`
}

function log(label, message, code = COLORS.system) {
  console.log(`${color(code, `[${label}]`)} ${message}`)
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function pipeLines(stream, label, code) {
  let buffer = ''

  stream.setEncoding('utf8')
  stream.on('data', (chunk) => {
    buffer += chunk
    const lines = buffer.split(/\r?\n/)
    buffer = lines.pop()

    for (const line of lines) {
      if (line.trim()) log(label, line, code)
    }
  })
  stream.on('end', () => {
    if (buffer.trim()) log(label, buffer, code)
    buffer = ''
  })
}

function startNode(label, colorCode, env) {
  const child = spawn(process.execPath, ['index.js'], {
    cwd: BACKEND_DIR,
    env: { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
  })

  children.push(child)
  pipeLines(child.stdout, label, colorCode)
  pipeLines(child.stderr, label, COLORS.error)

  child.on('error', (error) => {
    log(label, `启动失败: ${error.message}`, COLORS.error)
  })

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      log(label, `进程退出 (code=${code ?? '-'}, signal=${signal ?? '-'})`, COLORS.error)
    }
  })

  // 无 CLI 模式由环境变量驱动，直接启动 P2P 与 API。
  return child
}

function isPortOpen(port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port })

    const finish = (value) => {
      socket.destroy()
      resolve(value)
    }

    socket.setTimeout(500)
    socket.once('connect', () => finish(true))
    socket.once('timeout', () => finish(false))
    socket.once('error', () => finish(false))
  })
}

async function assertPortFree(port, what) {
  if (await isPortOpen(port)) {
    throw new Error(`${what}端口 ${port} 已被占用，请先关闭旧的测试进程`)
  }
}

function getJson(url, timeout = 900) {
  return new Promise((resolve) => {
    const request = http.get(url, { timeout }, (response) => {
      let body = ''

      response.setEncoding('utf8')
      response.on('data', (chunk) => {
        body += chunk
      })
      response.on('end', () => {
        try {
          resolve(response.statusCode >= 200 && response.statusCode < 300 ? JSON.parse(body) : null)
        } catch {
          resolve(null)
        }
      })
    })

    request.on('timeout', () => {
      request.destroy()
      resolve(null)
    })
    request.on('error', () => resolve(null))
  })
}

function getStatus(url, timeout = 900) {
  return new Promise((resolve) => {
    const request = http.get(url, { timeout }, (response) => {
      response.resume()
      resolve(response.statusCode ?? 0)
    })

    request.on('timeout', () => {
      request.destroy()
      resolve(0)
    })
    request.on('error', () => resolve(0))
  })
}

async function waitFor(check, description, timeout = 15000) {
  const startedAt = Date.now()

  while (Date.now() - startedAt < timeout) {
    if (await check()) return
    await sleep(250)
  }

  throw new Error(`${description} 超时（${Math.round(timeout / 1000)}s）`)
}

async function startFrontend() {
  const viteBin = path.join(FRONTEND_DIR, 'node_modules', 'vite', 'bin', 'vite.js')

  if (!fs.existsSync(viteBin)) {
    throw new Error('frontend/node_modules 里没有 Vite，请先执行 npm install')
  }

  const child = spawn(
    process.execPath,
    [viteBin, '--host', '127.0.0.1', '--port', '5173', '--strictPort'],
    {
      cwd: FRONTEND_DIR,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    },
  )

  children.push(child)
  pipeLines(child.stdout, 'web', COLORS.web)
  pipeLines(child.stderr, 'web', COLORS.error)

  child.on('error', (error) => {
    log('web', `启动失败: ${error.message}`, COLORS.error)
  })

  child.on('exit', (code, signal) => {
    if (!shuttingDown) {
      log('web', `进程退出 (code=${code ?? '-'}, signal=${signal ?? '-'})`, COLORS.error)
    }
  })

  return child
}

function openBrowser(url) {
  let command
  let args

  if (process.platform === 'win32') {
    command = 'cmd.exe'
    args = ['/c', 'start', '', url]
  } else if (process.platform === 'darwin') {
    command = 'open'
    args = [url]
  } else {
    command = 'xdg-open'
    args = [url]
  }

  const child = spawn(command, args, {
    detached: true,
    stdio: 'ignore',
    windowsHide: true,
  })

  child.unref()
}

function stopChildren() {
  for (const child of children) {
    if (child.exitCode !== null || child.signalCode) continue

    try {
      child.kill('SIGTERM')
    } catch {
      // 进程可能已经退出
    }
  }
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return
  shuttingDown = true

  log('system', '正在停止节点和前端...')
  stopChildren()

  setTimeout(() => {
    for (const child of children) {
      if (child.exitCode === null && !child.signalCode) {
        try {
          child.kill('SIGKILL')
        } catch {
          // 忽略已经退出的进程
        }
      }
    }
    process.exit(exitCode)
  }, 600).unref()
}

async function main() {
  log('system', '检查端口占用...')
  await assertPortFree(2727, '节点 A P2P')
  await assertPortFree(3001, '节点 A API')
  await assertPortFree(2728, '节点 B P2P')
  await assertPortFree(3002, '节点 B API')
  await assertPortFree(5173, '前端')

  log('system', '启动节点 A（API 3001 / P2P 2727）...')
  startNode('chain-a', COLORS.a, {
    P2P_PORT: '2727',
    API_PORT: '3001',
  })
  await waitFor(
    async () => (await getJson('http://127.0.0.1:3001/nodeInfo'))?.blockCount !== undefined,
    '节点 A 启动',
  )

  log('system', '启动节点 B（API 3002 / P2P 2728），并连接节点 A...')
  startNode('chain-b', COLORS.b, {
    P2P_PORT: '2728',
    API_PORT: '3002',
    CONNECT_PEER: 'localhost:2727',
  })
  await waitFor(
    async () => (await getJson('http://127.0.0.1:3002/nodeInfo'))?.blockCount !== undefined,
    '节点 B 启动',
  )

  await waitFor(
    async () => ((await getJson('http://127.0.0.1:3002/nodeInfo'))?.peerCount ?? 0) >= 1,
    '节点 B 连接节点 A',
    10000,
  )

  log('system', '启动 Vue 前端...')
  await startFrontend()
  await waitFor(
    async () => {
      const status = await getStatus(FRONTEND_URL)
      return status >= 200 && status < 500
    },
    '前端启动',
    30000,
  )

  log('system', '')
  log('system', color(COLORS.a, '节点 A   API http://127.0.0.1:3001   P2P 2727'))
  log('system', color(COLORS.b, '节点 B   API http://127.0.0.1:3002   P2P 2728'))
  log('system', color(COLORS.web, `前端     ${FRONTEND_URL}`))
  log('system', '')
  log('system', '按 Ctrl+C 停止全部服务。')

  if (OPEN_BROWSER) {
    openBrowser(FRONTEND_URL)
  }
}

process.on('SIGINT', () => shutdown(0))
process.on('SIGTERM', () => shutdown(0))

main().catch((error) => {
  log('system', `启动失败: ${error.message}`, COLORS.error)
  shutdown(1)
})
