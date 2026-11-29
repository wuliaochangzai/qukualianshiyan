const P2p = require("./P2p");
const Blockchain = require("./Blockchain");
const express = require("express");
const cors = require("cors");
const blockchain = new Blockchain();
const p2p = new P2p(blockchain);
// 主函数：初始化cli命令行页面
function cli(vorpal) {
  vorpal
    .use(welcome)
    .use(connectCommand)
    .use(discoverCommand)
    .use(blockchainCommand)
    .use(peersCommand)
    .use(mineCommand)
    .use(openCommand)
    .use(apiCommand)
    .delimiter("blockchain>>>>>>>>> ")
    .show();
}
module.exports = cli;
// 欢迎指令
function welcome(vorpal) {
  vorpal.log("欢迎来到blockchain命令行界面");
  vorpal.exec("help");
}
// 连接节点指令
function connectCommand(vorpal) {
  vorpal
    .command(
      "connect <host> <port>",
      "Connect to a new peer.eg: connect localhost 2727",
    )
    .alias("c")
    .action(function (args, callback) {
      if (args.host && args.port) {
        try {
          p2p.connectToPeer(args.host, args.port);
        } catch (err) {
          this.log(err.message);
        }
      }
      callback();
    });
}
// 发现节点指令，发现网络中的其他节点
function discoverCommand(vorpal) {
  vorpal
    .command("discover", "Discover new peers from your connected peers.")
    .alias("d")
    .action(function (args, callback) {
      try {
        p2p.discoverPeers();
      } catch (err) {
        this.log(err.message);
      }
      callback();
    });
}
// 区块链查看指令，显示当前区块链的所有完整信息
function blockchainCommand(vorpal) {
  vorpal
    .command("blockchain", "Show the current blockchain.")
    .alias("bc")
    .action(function (args, callback) {
      this.log(blockchain);
      callback();
    });
}
// 节点查看指令
function peersCommand(vorpal) {
  vorpal
    .command("peers", "Show the current peers.")
    .alias("p")
    .action(function (args, callback) {
      if (p2p.peers.length === 0) {
        this.log("No peers connected.");
      } else {
        this.log(`已连接的节点数量: ${p2p.peers.length}`);
        p2p.peers.forEach((peer, index) => {
          const host = peer.peerInfo?.host || peer.remoteAddress || "Unknown";
          const port = peer.peerInfo?.port || peer.remotePort || "Unknown";
          this.log(`Node ${index + 1}: ${host}:${port}`);
        }, this);
      }
      callback();
    });
}
// 挖矿指令
function mineCommand(vorpal) {
  vorpal
    .command("mine <data>", "Mine a new block. eg. mine 'hello111111'")
    .alias("m")
    .action(function (args, callback) {
      if (args.data) {
        blockchain.mine(args.data);
        p2p.broadcastLatest();
      }
      callback();
    });
}
// 开启端口指令
function openCommand(vorpal) {
  vorpal
    .command("open <port>", "Open a port for P2P communication. eg. open 2727")
    .alias("o")
    .action(function (args, callback) {
      const port = Number(args.port);
      if (Number.isInteger(port) && port > 0 && port < 65536) {
        p2p.startServer(port);
        this.log(`Server is running on port ${port}`);
      } else {
        this.log("Port is invalid.");
      }
      callback();
    });
}
// 开启api指令
function apiCommand(vorpal) {
  vorpal
    .command("api <port>", "Start api server. eg. api 3001")
    .alias("a")
    .action(function (args, callback) {
      const port = Number(args.port);
      if (Number.isInteger(port) && port > 0 && port < 65536) {
        initHttpServer(port);
      } else {
        this.log("API port is invalid.");
      }
      callback();
    });
}

function initHttpServer(port) {
  const apiPort = Number(port);
  const app = express();
  app.use(cors());
  app.use(express.json());

  // 让 P2P 层记住 API 端口，并通过握手告诉其他节点
  p2p.setApiPort(apiPort);

  app.get("/blocks", (req, res) => {
    res.send(blockchain.blockchain);
  });

  app.post("/mineBlock", (req, res) => {
    const data = req.body.data;
    if (data == null) {
      res.status(400).send("data parameter is missing.");
      return;
    }
    blockchain.mine(data);
    const newBlock = blockchain.latestBlock;
    p2p.broadcastLatest();
    res.send(newBlock);
  });

  app.get("/peers", (req, res) => {
    res.send(
      p2p.peers.map((s) => {
        const host = s.peerInfo?.host || s.remoteAddress;
        const port = s.peerInfo?.port || s.remotePort;
        return `${host}:${port}`;
      }),
    );
  });

  // 返回当前节点及已连接节点的 API 地址，供前端发现其他节点
  app.get("/nodes", (req, res) => {
    const nodes = [
      {
        host: req.hostname || "localhost",
        p2pPort: p2p.serverPort,
        apiPort,
        blockCount: blockchain.blockchain.length,
        isLocal: true,
      },
    ];

    p2p.peers.forEach((peer) => {
      const host = peer.peerInfo?.host || peer.remoteAddress;
      const peerApiPort = Number(peer.peerInfo?.apiPort);
      if (!host || !peerApiPort) {
        return;
      }
      nodes.push({
        host,
        p2pPort: peer.peerInfo?.port ?? null,
        apiPort: peerApiPort,
        blockCount: null,
        isLocal: false,
      });
    });

    res.send(nodes);
  });

  app.get("/nodeInfo", (req, res) => {
    res.send({
      p2pPort: p2p.serverPort,
      apiPort,
      blockCount: blockchain.blockchain.length,
      peerCount: p2p.peers.length,
    });
  });

  app.post("/addPeer", (req, res) => {
    const body = req.body || {};
    let host = typeof body.host === "string" ? body.host.trim() : "";
    let port = Number(body.port);
    const peer = typeof body.peer === "string" ? body.peer.trim() : "";

    if (peer) {
      const separator = peer.lastIndexOf(":");
      if (separator > 0) {
        host = peer.slice(0, separator).replace(/^\[|\]$/g, "");
        port = Number(peer.slice(separator + 1));
      }
    }

    if (!host || !Number.isInteger(port) || port <= 0 || port >= 65536) {
      res.status(400).send("peer must be host:port or provide host and port.");
      return;
    }

    try {
      p2p.connectToPeer(host, port);
      res.send({ ok: true, peer: `${host}:${port}` });
    } catch (error) {
      res.status(400).send(error.message);
    }
  });

  app.listen(apiPort, () => {
    console.log(`listening http on port ${apiPort}`);
  });
}

// 无 CLI 启动入口：供根目录的一键启动脚本使用
function startNode({ p2pPort, apiPort, connectPeer } = {}) {
  const p2pNumber = Number(p2pPort);
  const apiNumber = Number(apiPort);

  if (
    !Number.isInteger(p2pNumber) ||
    p2pNumber <= 0 ||
    p2pNumber >= 65536
  ) {
    throw new Error(`P2P 端口无效: ${p2pPort}`);
  }

  if (
    !Number.isInteger(apiNumber) ||
    apiNumber <= 0 ||
    apiNumber >= 65536
  ) {
    throw new Error(`API 端口无效: ${apiPort}`);
  }

  p2p.startServer(p2pNumber);
  initHttpServer(apiNumber);

  if (connectPeer) {
    const value = String(connectPeer).trim();
    const separator = value.lastIndexOf(":");
    if (separator <= 0) {
      throw new Error("CONNECT_PEER 必须是 host:port");
    }

    const host = value.slice(0, separator).replace(/^\[|\]$/g, "");
    const port = Number(value.slice(separator + 1));

    if (!host || !Number.isInteger(port) || port <= 0 || port >= 65536) {
      throw new Error("CONNECT_PEER 必须是有效的 host:port");
    }

    p2p.connectToPeer(host, port);
  }

  return { blockchain, p2p };
}

module.exports.startNode = startNode;

