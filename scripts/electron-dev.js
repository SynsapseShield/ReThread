const { spawn } = require("node:child_process");
const net = require("node:net");

const PORT = Number(process.env.PORT || 3000);
const URL = `http://127.0.0.1:${PORT}`;

function waitForServer(retries = 80) {
  return new Promise((resolve, reject) => {
    const tryConnect = (remaining) => {
      const socket = net.createConnection({ host: "127.0.0.1", port: PORT }, () => {
        socket.end();
        resolve();
      });
      socket.on("error", () => {
        socket.destroy();
        if (remaining <= 0) {
          reject(new Error("Timed out waiting for Next dev server."));
          return;
        }
        setTimeout(() => tryConnect(remaining - 1), 250);
      });
    };
    tryConnect(retries);
  });
}

waitForServer()
  .then(() => {
    const child = spawn("electron", ["."], {
      env: { ...process.env, ELECTRON_START_URL: URL },
      stdio: "inherit",
      shell: true,
    });
    child.on("exit", (code) => process.exit(code || 0));
  })
  .catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
