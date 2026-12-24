import { performance } from "node:perf_hooks";

const WEB_ORIGIN = "http://localhost:3189";
const API_ORIGIN = "http://localhost:4000";
const ALLOWED_ORIGINS = new Set([WEB_ORIGIN, API_ORIGIN]);
const ALLOWED_PORTS = new Set(["3189", "4000"]);

const CONCURRENCY = 4;
const MAX_TOTAL_REQUESTS = 120;
const TIMEOUT_MS = 10_000;
const MAX_ERROR_SAMPLES = 15;

/** @type {ReadonlyArray<{ group: string; origin: string; path: string; accept: string }>} */
const ROUTES = [
  // Web (http://localhost:3189) — 10 tuyến công khai, học tập, pricing, game, quiz, help, auth
  { group: "web", origin: WEB_ORIGIN, path: "/", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/lessons", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/experiments", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/pricing", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/games", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/quizzes", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/help", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/privacy", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/login", accept: "text/html,application/xhtml+xml" },
  { group: "web", origin: WEB_ORIGIN, path: "/register", accept: "text/html,application/xhtml+xml" },
  // API public (http://localhost:4000, global prefix /api, @Public() @Get) — 5 tuyến
  { group: "api", origin: API_ORIGIN, path: "/api/health", accept: "application/json" },
  { group: "api", origin: API_ORIGIN, path: "/api/public/highlights", accept: "application/json" },
  { group: "api", origin: API_ORIGIN, path: "/api/curriculum/grades", accept: "application/json" },
  { group: "api", origin: API_ORIGIN, path: "/api/curriculum/topics", accept: "application/json" },
  { group: "api", origin: API_ORIGIN, path: "/api/monetization/plans", accept: "application/json" },
];

function buildSafeLocalUrl(origin, path) {
  const url = new URL(path, origin);
  if (url.protocol !== "http:") {
    throw new Error(`Giao thức không hợp lệ cho kiểm tra cục bộ: ${url.protocol}`);
  }
  if (url.hostname !== "localhost" || !ALLOWED_PORTS.has(url.port)) {
    throw new Error(`Chỉ cho phép localhost:3189 hoặc localhost:4000, nhận: ${url.origin}`);
  }
  if (!ALLOWED_ORIGINS.has(url.origin)) {
    throw new Error(`Origin không nằm trong allowlist: ${url.origin}`);
  }
  return url;
}

function percentile(values, p) {
  if (values.length === 0) {
    return null;
  }
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[index];
}

function formatMs(value) {
  if (value === null || !Number.isFinite(value)) {
    return "-";
  }
  return value.toFixed(1);
}

function isTimeoutError(error) {
  if (!(error instanceof Error)) {
    return false;
  }
  return error.name === "TimeoutError" || error.name === "AbortError";
}

function formatStatusMap(statusCounts) {
  const entries = [...statusCounts.entries()].sort(([a], [b]) => a - b);
  if (entries.length === 0) {
    return "-";
  }
  return entries.map(([code, count]) => `${code}:${count}`).join(", ");
}

function createRouteStats(route) {
  return {
    key: `${route.group}:${route.path}`,
    group: route.group,
    path: route.path,
    url: buildSafeLocalUrl(route.origin, route.path),
    accept: route.accept,
    total: 0,
    errors: 0,
    timeouts: 0,
    statusCounts: new Map(),
    latencies: [],
  };
}

function buildQueue(routeStatsList, maxTotal) {
  const queue = [];
  for (let i = 0; i < maxTotal; i += 1) {
    queue.push(routeStatsList[i % routeStatsList.length]);
  }
  return queue;
}

function printTable(rows) {
  const headers = ["Nhóm", "Tuyến", "Req", "Status", "Lỗi", "Timeout", "p50 (ms)", "p95 (ms)"];
  const widths = headers.map((header, colIdx) =>
    Math.max(header.length, ...rows.map((row) => row[colIdx].length)),
  );
  const pad = (cells) =>
    cells
      .map((cell, idx) => {
        if (idx === 0 || idx === 1 || idx === 3) {
          return cell.padEnd(widths[idx]);
        }
        return cell.padStart(widths[idx]);
      })
      .join(" | ");

  const separator = widths.map((w) => "-".repeat(w)).join("-+-");
  console.log(pad(headers));
  console.log(separator);
  for (const row of rows) {
    console.log(pad(row));
  }
}

async function runSingleRequest(stat, errorSamples) {
  const startedAt = performance.now();
  try {
    const response = await fetch(stat.url, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: {
        accept: stat.accept,
        "user-agent": "learnchemix-local-perf/1.0",
      },
    });
    // Đọc hết body để đo đủ thời gian phản hồi và giải phóng kết nối sạch.
    await response.arrayBuffer();
    const elapsedMs = performance.now() - startedAt;

    stat.total += 1;
    stat.latencies.push(elapsedMs);
    stat.statusCounts.set(response.status, (stat.statusCounts.get(response.status) ?? 0) + 1);

    if (response.status >= 400) {
      stat.errors += 1;
      if (errorSamples.length < MAX_ERROR_SAMPLES) {
        errorSamples.push(`${stat.group} ${stat.path} -> HTTP ${response.status} (${elapsedMs.toFixed(1)} ms)`);
      }
    }
    return elapsedMs;
  } catch (error) {
    const elapsedMs = performance.now() - startedAt;
    stat.total += 1;
    stat.errors += 1;
    stat.latencies.push(elapsedMs);

    const timedOut = isTimeoutError(error);
    if (timedOut) {
      stat.timeouts += 1;
    }

    if (errorSamples.length < MAX_ERROR_SAMPLES) {
      const reason = timedOut
        ? `TIMEOUT sau ${TIMEOUT_MS} ms`
        : error instanceof Error
          ? error.message
          : String(error);
      errorSamples.push(`${stat.group} ${stat.path} -> ${reason}`);
    }
    return elapsedMs;
  }
}

async function main() {
  const routeStatsList = ROUTES.map(createRouteStats);
  const queue = buildQueue(routeStatsList, MAX_TOTAL_REQUESTS);
  const errorSamples = [];
  const allLatencies = [];

  console.log("LearnChemix Local Performance Check");
  console.log(
    `Targets: ${WEB_ORIGIN} (web), ${API_ORIGIN} (api) | Concurrency: ${CONCURRENCY} | Total requests: ${queue.length} | Timeout: ${TIMEOUT_MS} ms | Redirect: manual`,
  );
  console.log("");

  const suiteStartedAt = performance.now();
  let nextIndex = 0;

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (true) {
      const current = nextIndex;
      if (current >= queue.length) {
        return;
      }
      nextIndex += 1;
      const elapsed = await runSingleRequest(queue[current], errorSamples);
      allLatencies.push(elapsed);
    }
  });

  await Promise.all(workers);
  const suiteElapsedMs = performance.now() - suiteStartedAt;

  const rows = routeStatsList.map((stat) => [
    stat.group,
    stat.path,
    String(stat.total),
    formatStatusMap(stat.statusCounts),
    String(stat.errors),
    String(stat.timeouts),
    formatMs(percentile(stat.latencies, 50)),
    formatMs(percentile(stat.latencies, 95)),
  ]);
  printTable(rows);

  const totalRequests = routeStatsList.reduce((sum, s) => sum + s.total, 0);
  const totalErrors = routeStatsList.reduce((sum, s) => sum + s.errors, 0);
  const totalTimeouts = routeStatsList.reduce((sum, s) => sum + s.timeouts, 0);

  console.log("");
  console.log(
    `Tổng kết: ${totalRequests} req | Lỗi: ${totalErrors} | Timeout: ${totalTimeouts} | Thời gian: ${suiteElapsedMs.toFixed(1)} ms | p50 tổng: ${formatMs(percentile(allLatencies, 50))} ms | p95 tổng: ${formatMs(percentile(allLatencies, 95))} ms`,
  );

  if (errorSamples.length > 0) {
    console.log("");
    console.log(`Mẫu lỗi (${errorSamples.length}/${totalErrors}):`);
    for (const sample of errorSamples) {
      console.log(`  - ${sample}`);
    }
  }

  if (totalErrors > 0 || totalTimeouts > 0) {
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error("Không thể chạy script hiệu năng cục bộ:", error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
