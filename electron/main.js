const { app, BrowserWindow, shell } = require("electron");
const { spawn } = require("node:child_process");
const path = require("node:path");
const net = require("node:net");

const PORT = Number(process.env.RETHREAD_PORT || 4387);
const LOCAL_URL = `http://127.0.0.1:${PORT}`;
let serverProcess;

function getWindowIconPath() {
  if (process.platform === "darwin") return undefined;
  return app.isPackaged
    ? path.join(process.resourcesPath, "icon.png")
    : path.join(__dirname, "..", "build", "icon.png");
}

function waitForServer(port, retries = 80) {
  return new Promise((resolve, reject) => {
    const tryConnect = (remaining) => {
      const socket = net.createConnection({ host: "127.0.0.1", port }, () => {
        socket.end();
        resolve();
      });

      socket.on("error", () => {
        socket.destroy();
        if (remaining <= 0) {
          reject(new Error("Timed out waiting for the local ReThread server."));
          return;
        }
        setTimeout(() => tryConnect(remaining - 1), 250);
      });
    };

    tryConnect(retries);
  });
}

function startNextServer() {
  if (process.env.ELECTRON_START_URL) {
    return Promise.resolve(process.env.ELECTRON_START_URL);
  }

  const appRoot = app.isPackaged
    ? path.join(process.resourcesPath, "app.asar.unpacked")
    : path.join(__dirname, "..");
  const standaloneRoot = path.join(appRoot, ".next", "standalone");
  const serverPath = path.join(standaloneRoot, "server.js");

  serverProcess = spawn(process.execPath, [serverPath], {
    cwd: standaloneRoot,
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      HOSTNAME: "127.0.0.1",
      PORT: String(PORT),
      NODE_ENV: "production",
    },
    stdio: "ignore",
  });

  serverProcess.once("exit", () => {
    serverProcess = undefined;
  });

  return waitForServer(PORT).then(() => LOCAL_URL);
}

async function createWindow() {
  const win = new BrowserWindow({
    width: 1220,
    height: 820,
    minWidth: 900,
    minHeight: 680,
    title: "ReThread",
    icon: getWindowIconPath(),
    backgroundColor: "#111417",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });

  const url = await startNextServer();
  await win.loadURL(url);
}

app.whenReady().then(createWindow);

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});

app.on("before-quit", () => {
  if (serverProcess) {
    serverProcess.kill();
  }
});
