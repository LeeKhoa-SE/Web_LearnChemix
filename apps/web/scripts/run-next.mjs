import { existsSync, readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";

const require = createRequire(import.meta.url);
const nextBin = require.resolve("next/dist/bin/next");
const nextRequire = createRequire(nextBin);

const args = process.argv.slice(2);
const command = args[0];
const env = { ...process.env };

/**
 * Chỉ nạp các biến công khai NEXT_PUBLIC_* (và 2 khóa công khai SUPABASE_URL / SUPABASE_ANON_KEY)
 * từ .env gốc monorepo cho apps/web.
 * Tuyệt đối không đưa secret backend (SERVICE_ROLE_KEY, RESEND_API_KEY, DATABASE_URL...) sang frontend (Bất biến 8).
 */
function loadPublicEnvFromMonorepoRoot(targetEnv) {
  const rootEnvPath = resolve(process.cwd(), "../../.env");
  if (!existsSync(rootEnvPath)) {
    return;
  }
  const publicFallbackMap = new Map([
    ["SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL"],
    ["SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY"],
  ]);
  const content = readFileSync(rootEnvPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }
    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const rawKey = line.slice(0, eqIndex).trim();
    const mappedKey = rawKey.startsWith("NEXT_PUBLIC_")
      ? rawKey
      : publicFallbackMap.get(rawKey);
    if (!mappedKey) {
      continue;
    }
    if (targetEnv[mappedKey] !== undefined && targetEnv[mappedKey] !== "") {
      continue;
    }
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (val.length > 0) {
      targetEnv[mappedKey] = val;
    }
  }
}

loadPublicEnvFromMonorepoRoot(env);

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
