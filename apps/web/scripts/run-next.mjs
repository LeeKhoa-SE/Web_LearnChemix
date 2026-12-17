import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname } from "node:path";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const nextRequire = createRequire(nextBin);

const args = process.argv.slice(2);
const command = args[0];
const env = { ...process.env };

if (process.platform === "win32" && !env["NEXT_TEST_WASM_DIR"]) {
  let nativeAvailable = false;
  try {
    nextRequire("@next/swc-win32-x64-msvc");
    nativeAvailable = true;
  } catch (error) {
    // Trên Windows có Smart App Control chặn .node native, chuyển sang WASM fallback.
    nativeAvailable = error == null;
  }

  if (!nativeAvailable) {
    const wasmPkgPath = require.resolve("@next/swc-wasm-nodejs/package.json");
    env["NEXT_TEST_WASM_DIR"] = dirname(wasmPkgPath);
    if ((command === "dev" || command === "build") && !args.includes("--webpack")) {
      args.push("--webpack");
    }
  }
}

const result = spawnSync(process.execPath, [nextBin, ...args], {
  stdio: "inherit",
  env,
});

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
