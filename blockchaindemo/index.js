const p2pPort = process.env.P2P_PORT;
const apiPort = process.env.API_PORT;

if (p2pPort || apiPort) {
  // 一键启动模式：不开 Vorpal，直接启动 P2P 和 HTTP API
  const { startNode } = require("./cli");

  try {
    startNode({
      p2pPort,
      apiPort,
      connectPeer: process.env.CONNECT_PEER,
    });
    console.log(`[node] P2P ${p2pPort} / API ${apiPort} ready`);
  } catch (error) {
    console.error(`[node] startup failed: ${error.message}`);
    process.exit(1);
  }
} else {
  const vorpal = require("vorpal")();
  vorpal.use(require("./cli"));
}
