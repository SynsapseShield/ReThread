const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();
const standaloneRoot = path.join(root, ".next", "standalone");
const standaloneNext = path.join(standaloneRoot, ".next");
const standalonePublic = path.join(standaloneRoot, "public");

function copyDirectory(source, destination) {
  if (!fs.existsSync(source)) return;
  fs.rmSync(destination, { force: true, recursive: true });
  fs.cpSync(source, destination, { recursive: true });
}

if (!fs.existsSync(standaloneRoot)) {
  throw new Error("Missing .next/standalone. Run npm run build first.");
}

copyDirectory(path.join(root, ".next", "static"), path.join(standaloneNext, "static"));
copyDirectory(path.join(root, "public"), standalonePublic);

console.log("Prepared Next standalone assets for desktop packaging.");
