import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";
import {
  isS3BucketAlreadyExistsError,
  isS3NotFoundError,
} from "../../storage/storage.module";

export interface DemoPdfAssetEntry {
  readonly storageKey: string;
  readonly fileName: string;
  readonly pageCount: number;
}

export const DEMO_PDF_ASSETS_DIR = resolve(__dirname, "demo-pdfs");

/**
 * Whitelist tĩnh 4 tệp PDF mẫu tiếng Việt có dấu đã được kết xuất cục bộ.
 * Không nhúng đáp án câu hỏi hệ thống; khớp 1-1 với 4 tài liệu PDF trong `seed.ts`.
 */
export const DEMO_PDF_ASSET_WHITELIST: readonly DemoPdfAssetEntry[] = [
  {
    storageKey: "demo/lop-8-bao-toan-khoi-luong.pdf",
    fileName: "lop-8-bao-toan-khoi-luong.pdf",
    pageCount: 1,
  },
  {
    storageKey: "demo/lop-8-giao-an-gv.pdf",
    fileName: "lop-8-giao-an-gv.pdf",
    pageCount: 1,
  },
  {
    storageKey: "demo/lop-10-chlorine-co-ban.pdf",
    fileName: "lop-10-chlorine-co-ban.pdf",
    pageCount: 1,
  },
  {
    storageKey: "demo/lop-10-halogen-nang-cao.pdf",
    fileName: "lop-10-halogen-nang-cao.pdf",
    pageCount: 2,
  },
] as const;

export const DEMO_PDF_STORAGE_KEYS = DEMO_PDF_ASSET_WHITELIST.map(
  (entry) => entry.storageKey,
);

const DEMO_PDF_ASSET_BY_KEY = new Map<string, DemoPdfAssetEntry>(
  DEMO_PDF_ASSET_WHITELIST.map((entry) => [entry.storageKey, entry]),
);

const LOCAL_MINIO_HOSTS = new Set([
  "localhost",
  "127.0.0.1",
  "::1",
  "minio",
  "host.docker.internal",
]);

const DEFAULT_MINIO_ENDPOINT = "localhost";
const DEFAULT_MINIO_PORT = "9000";
const DEFAULT_MINIO_BUCKET = "learnchemix-private";
const DEFAULT_MINIO_ACCESS_KEY = "minioadmin";
const DEFAULT_MINIO_SECRET_KEY = "minioadmin123";
const DEFAULT_S3_REGION = "us-east-1";
const DEFAULT_STORAGE_TIMEOUT_MS = 3000;

export interface LocalMinioConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region: string;
}

export type LocalMinioConfigResult =
  | { eligible: true; config: LocalMinioConfig }
  | { eligible: false; reason: string };

export interface LoadedDemoPdfAsset {
  storageKey: string;
  filePath: string;
  buffer: Buffer;
  fileSizeBytes: number;
  pageCount: number;
}

export type SeedDemoPdfsStatus =
  | "completed"
  | "skipped_non_local"
  | "skipped_unavailable";

export interface SeedDemoPdfsResult {
  status: SeedDemoPdfsStatus;
  uploaded: number;
  skipped: number;
  reason?: string;
}

export interface S3LikeClient {
  send(
    command:
      | HeadBucketCommand
      | CreateBucketCommand
      | HeadObjectCommand
      | PutObjectCommand,
    options?: { abortSignal?: AbortSignal },
  ): Promise<unknown>;
  destroy?: () => void;
}

export interface SeedDemoPdfsOptions {
  env?: Record<string, string | undefined>;
  s3Client?: S3LikeClient;
  timeoutMs?: number;
}

function readOptionalEnv(
  env: Record<string, string | undefined>,
  key: string,
): string | undefined {
  const raw = env[key];
  if (raw === undefined) {
    return undefined;
  }
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function resolveLocalMinioConfig(
  env: Record<string, string | undefined>,
): LocalMinioConfigResult {
  const nodeEnv = readOptionalEnv(env, "NODE_ENV");
  if (nodeEnv === "production") {
    return { eligible: false, reason: "NODE_ENV=production" };
  }

  const explicitEndpoint = readOptionalEnv(env, "S3_ENDPOINT_URL");
  const useSslRaw = readOptionalEnv(env, "MINIO_USE_SSL")?.toLowerCase();
  const useSsl = useSslRaw === "true";
  const host = readOptionalEnv(env, "MINIO_ENDPOINT") ?? DEFAULT_MINIO_ENDPOINT;
  const port = readOptionalEnv(env, "MINIO_PORT") ?? DEFAULT_MINIO_PORT;
  const rawEndpoint =
    explicitEndpoint ?? `${useSsl ? "https" : "http"}://${host}:${port}`;

  let parsed: URL;
  try {
    parsed = new URL(rawEndpoint);
  } catch {
    return {
      eligible: false,
      reason: `Endpoint storage không hợp lệ: ${rawEndpoint}`,
    };
  }

  if (parsed.protocol !== "http:") {
    return {
      eligible: false,
      reason: `Chỉ cho phép nạp PDF demo trên HTTP MinIO local (nhận ${parsed.protocol})`,
    };
  }

  const normalizedHostname = parsed.hostname
    .toLowerCase()
    .replace(/^\[(.*)\]$/, "$1");
  if (!LOCAL_MINIO_HOSTS.has(normalizedHostname)) {
    return {
      eligible: false,
      reason: `Endpoint không phải MinIO local: ${normalizedHostname}`,
    };
  }

  return {
    eligible: true,
    config: {
      endpoint: parsed.origin,
      bucket: readOptionalEnv(env, "MINIO_BUCKET") ?? DEFAULT_MINIO_BUCKET,
      accessKeyId:
        readOptionalEnv(env, "MINIO_ACCESS_KEY") ?? DEFAULT_MINIO_ACCESS_KEY,
      secretAccessKey:
        readOptionalEnv(env, "MINIO_SECRET_KEY") ?? DEFAULT_MINIO_SECRET_KEY,
      region: readOptionalEnv(env, "S3_REGION") ?? DEFAULT_S3_REGION,
    },
  };
}

export function countPdfPages(buffer: Buffer): number {
  const raw = buffer.toString("latin1");
  const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
  if (pageMatches && pageMatches.length > 0) {
    return pageMatches.length;
  }
  const countMatch = /\/Count\s+(\d+)/.exec(raw);
  return countMatch ? Number(countMatch[1]) : 0;
}

export function loadDemoPdfAsset(storageKey: string): LoadedDemoPdfAsset {
  const entry = DEMO_PDF_ASSET_BY_KEY.get(storageKey);
  if (!entry) {
    throw new Error(`storageKey không nằm trong whitelist PDF demo: ${storageKey}`);
  }

  const filePath = resolve(DEMO_PDF_ASSETS_DIR, entry.fileName);
  const buffer = readFileSync(filePath);
  const measuredPages = countPdfPages(buffer);

  return {
    storageKey: entry.storageKey,
    filePath,
    buffer,
    fileSizeBytes: buffer.byteLength,
    pageCount: measuredPages > 0 ? measuredPages : entry.pageCount,
  };
}

export function getDemoPdfAssetMetadata(storageKey: string): {
  fileSizeBytes: number;
  pageCount: number;
} {
  const asset = loadDemoPdfAsset(storageKey);
  return {
    fileSizeBytes: asset.fileSizeBytes,
    pageCount: asset.pageCount,
  };
}

function sendWithTimeout(
  client: S3LikeClient,
  command:
    | HeadBucketCommand
    | CreateBucketCommand
    | HeadObjectCommand
    | PutObjectCommand,
  timeoutMs: number,
): Promise<unknown> {
  return client.send(command, {
    abortSignal: AbortSignal.timeout(timeoutMs),
  });
}

function formatErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Nạp 4 tệp PDF mẫu tĩnh tiếng Việt có dấu lên MinIO local theo whitelist.
 * - Chỉ chạy khi cấu hình trỏ tới HTTP MinIO local và NODE_ENV !== "production".
 * - Bảo toàn nguyên vẹn tệp đã tồn tại trên MinIO (không ghi đè).
 * - Đồng bộ chính xác `fileSizeBytes` và `pageCount` kể cả ở lần seed thứ 2.
 * - Khi thiếu hoặc mất kết nối dịch vụ storage: chỉ ghi cảnh báo và bỏ qua.
 */
export async function seedDemoPdfsToLocalMinio(
  prisma: PrismaClient,
  options: SeedDemoPdfsOptions = {},
): Promise<SeedDemoPdfsResult> {
  const env = options.env ?? process.env;
  const timeoutMs = options.timeoutMs ?? DEFAULT_STORAGE_TIMEOUT_MS;
  const configResult = resolveLocalMinioConfig(env);

  if (!configResult.eligible) {
    console.warn(
      `[seed-pdf] Bỏ qua nạp PDF demo vào MinIO: ${configResult.reason}.`,
    );
    return {
      status: "skipped_non_local",
      uploaded: 0,
      skipped: 0,
      reason: configResult.reason,
    };
  }

  const { config } = configResult;
  const ownsClient = !options.s3Client;
  const client: S3LikeClient =
    options.s3Client ??
    new S3Client({
      endpoint: config.endpoint,
      region: config.region,
      forcePathStyle: true,
      maxAttempts: 1,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
    });

  let uploaded = 0;
  let skipped = 0;

  try {
    try {
      await sendWithTimeout(
        client,
        new HeadBucketCommand({ Bucket: config.bucket }),
        timeoutMs,
      );
    } catch (error: unknown) {
      if (isS3NotFoundError(error)) {
        try {
          await sendWithTimeout(
            client,
            new CreateBucketCommand({ Bucket: config.bucket }),
            timeoutMs,
          );
        } catch (createError: unknown) {
          if (!isS3BucketAlreadyExistsError(createError)) {
            const reason = formatErrorMessage(createError);
            console.warn(
              `[seed-pdf] Bỏ qua nạp PDF demo do không thể khởi tạo bucket MinIO local: ${reason}.`,
            );
            return {
              status: "skipped_unavailable",
              uploaded,
              skipped,
              reason,
            };
          }
        }
      } else {
        const reason = formatErrorMessage(error);
        console.warn(
          `[seed-pdf] Bỏ qua nạp PDF demo do MinIO local không khả dụng: ${reason}.`,
        );
        return {
          status: "skipped_unavailable",
          uploaded,
          skipped,
          reason,
        };
      }
    }

    for (const entry of DEMO_PDF_ASSET_WHITELIST) {
      const asset = loadDemoPdfAsset(entry.storageKey);

      let exists = false;
      let existingContentLength: number | undefined;
      try {
        const headResult = (await sendWithTimeout(
          client,
          new HeadObjectCommand({
            Bucket: config.bucket,
            Key: asset.storageKey,
          }),
          timeoutMs,
        )) as { ContentLength?: number } | undefined;
        exists = true;
        existingContentLength =
          typeof headResult?.ContentLength === "number"
            ? headResult.ContentLength
            : undefined;
      } catch (error: unknown) {
        if (!isS3NotFoundError(error)) {
          const reason = formatErrorMessage(error);
          console.warn(
            `[seed-pdf] Dừng nạp PDF demo do lỗi kết nối MinIO local (đã nạp ${uploaded}, bỏ qua ${skipped}): ${reason}.`,
          );
          return {
            status: "skipped_unavailable",
            uploaded,
            skipped,
            reason,
          };
        }
      }

      if (exists) {
        if (
          existingContentLength === undefined ||
          existingContentLength === asset.fileSizeBytes
        ) {
          await prisma.lessonResource.updateMany({
            where: { storageKey: asset.storageKey },
            data: {
              fileSizeBytes: asset.fileSizeBytes,
              pageCount: asset.pageCount,
            },
          });
        } else if (existingContentLength > 0) {
          await prisma.lessonResource.updateMany({
            where: { storageKey: asset.storageKey },
            data: {
              fileSizeBytes: existingContentLength,
            },
          });
        }
        skipped += 1;
        continue;
      }

      try {
        await sendWithTimeout(
          client,
          new PutObjectCommand({
            Bucket: config.bucket,
            Key: asset.storageKey,
            Body: asset.buffer,
            ContentType: "application/pdf",
          }),
          timeoutMs,
        );
      } catch (error: unknown) {
        const reason = formatErrorMessage(error);
        console.warn(
          `[seed-pdf] Dừng nạp PDF demo do không thể ghi tệp lên MinIO local (đã nạp ${uploaded}, bỏ qua ${skipped}): ${reason}.`,
        );
        return {
          status: "skipped_unavailable",
          uploaded,
          skipped,
          reason,
        };
      }

      await prisma.lessonResource.updateMany({
        where: { storageKey: asset.storageKey },
        data: {
          fileSizeBytes: asset.fileSizeBytes,
          pageCount: asset.pageCount,
        },
      });
      uploaded += 1;
    }

    return {
      status: "completed",
      uploaded,
      skipped,
    };
  } finally {
    if (ownsClient && typeof client.destroy === "function") {
      client.destroy();
    }
  }
}
