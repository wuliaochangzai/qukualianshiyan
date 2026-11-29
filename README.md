# 区块链课程实验

P2P 多节点区块链 + Vue 3 区块浏览器。

## 一键启动

在项目根目录执行：

```bash
npm run start
```

脚本会自动：

1. 启动节点 A：API `3001`，P2P `2727`
2. 启动节点 B：API `3002`，P2P `2728`，并连接到节点 A
3. 启动 Vue 前端：`http://127.0.0.1:5173/`
4. 打开默认浏览器

按 `Ctrl+C` 停止全部服务。

如果不想自动打开浏览器：

```bash
npm run start:no-open
```

> 启动前会检查 `2727`、`3001`、`2728`、`3002`、`5173` 是否被占用。  
> 如果提示端口占用，先关闭旧的节点或 Vite 进程。

## 手工分步启动

后端：

```bash
cd blockchaindemo
npm start
```

在 CLI 中依次输入：

```text
open 2727
api 3001
```

另开一个终端，启动第二个节点：

```bash
cd blockchaindemo
npm start
```

```text
open 2728
api 3002
connect localhost 2727
```

前端：

```bash
cd frontend
npm run dev -- --host 127.0.0.1
```

## 目录

```text
blockchaindemo/   区块链、P2P、HTTP API
frontend/         Vue 3 + Vite 区块浏览器
scripts/          start-all.js 一键启动脚本
```

## 常用检查

```powershell
# 节点状态
Invoke-RestMethod http://127.0.0.1:3001/nodeInfo
Invoke-RestMethod http://127.0.0.1:3002/nodeInfo

# 两个节点的完整链
Invoke-RestMethod http://127.0.0.1:3001/blocks
Invoke-RestMethod http://127.0.0.1:3002/blocks

# 挖一个测试块
Invoke-RestMethod -Method Post `
  -Uri http://127.0.0.1:3001/mineBlock `
  -ContentType 'application/json' `
  -Body '{"data":"manual-check"}'
```

前端构建：

```bash
npm run build
```
