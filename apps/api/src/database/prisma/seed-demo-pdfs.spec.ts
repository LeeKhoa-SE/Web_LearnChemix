import { inflateSync } from "node:zlib";
import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import type { PrismaClient } from "@prisma/client";
import {
  countPdfPages,
  DEMO_PDF_ASSET_WHITELIST,
  DEMO_PDF_STORAGE_KEYS,
  getDemoPdfAssetMetadata,
  loadDemoPdfAsset,
  resolveLocalMinioConfig,
  seedDemoPdfsToLocalMinio,
  type S3LikeClient,
} from "./seed-demo-pdfs";

function extractPdfCmapUnicodePoints(buffer: Buffer): Set<number> {
  const raw = buffer.toString("latin1");
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const codePoints = new Set<number>();
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(raw)) !== null) {
    const chunk = Buffer.from(match[1] ?? "", "latin1");
    let inflated: string;
    try {
      inflated = inflateSync(chunk).toString("latin1");
    } catch {
      continue;
    }

    if (
      inflated.includes("begincmap") ||
      inflated.includes("beginbfchar") ||
      inflated.includes("beginbfrange")
    ) {
      for (const hexMatch of inflated.matchAll(/<([0-9A-Fa-f]{4})>/g)) {
        const hex = hexMatch[1];
        if (hex) {
          codePoints.add(Number.parseInt(hex, 16));
        }
      }
    }
  }

  return codePoints;
}

function collectInflatedStreamsText(buffer: Buffer): string {
  const raw = buffer.toString("latin1");
  const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  const parts: string[] = [];
  let match: RegExpExecArray | null;

  while ((match = streamRegex.exec(raw)) !== null) {
    const chunk = Buffer.from(match[1] ?? "", "latin1");
    try {
      parts.push(inflateSync(chunk).toString("utf8"));
    } catch {
      continue;
    }
  }

  return parts.join("\n");
}

describe("seed-demo-pdfs (static Vietnamese PDF whitelist, offline)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("DEMO_PDF_ASSET_WHITELIST & static assets", () => {
    it("chỉ chứa đúng 4 key PDF demo trong seed.ts và từ chối key ngoài whitelist", () => {
      expect(DEMO_PDF_ASSET_WHITELIST).toHaveLength(4);
      expect(DEMO_PDF_STORAGE_KEYS).toEqual([
        "demo/lop-8-bao-toan-khoi-luong.pdf",
        "demo/lop-8-giao-an-gv.pdf",
        "demo/lop-10-chlorine-co-ban.pdf",
        "demo/lop-10-halogen-nang-cao.pdf",
      ]);

      expect(() => loadDemoPdfAsset("demo/khong-co.pdf")).toThrow(
        /whitelist/,
      );
      expect(() => loadDemoPdfAsset("../seed.ts")).toThrow(/whitelist/);
      expect(() =>
        getDemoPdfAssetMetadata("demo/lop-8-bai-tap-nang-cao-premium.pdf"),
      ).toThrow(/whitelist/);
    });

    it("cả 4 tệp PDF tĩnh đều hợp lệ, có dấu tiếng Việt trong /ToUnicode và không nhúng đáp án", () => {
      const vietnameseDiacriticPoints = [
        0x0111, // đ
        0x0103, // ă
        0x00e2, // â
        0x00ea, // ê
        0x00f4, // ô
        0x01a1, // ơ
        0x01b0, // ư
        0x1ea3, // ả
        0x1ee9, // ứ
      ];

      for (const entry of DEMO_PDF_ASSET_WHITELIST) {
        const asset = loadDemoPdfAsset(entry.storageKey);
        const raw = asset.buffer.toString("latin1");

        expect(raw.startsWith("%PDF-")).toBe(true);
        expect(raw.trimEnd().endsWith("%%EOF")).toBe(true);
        expect(asset.fileSizeBytes).toBe(asset.buffer.byteLength);
        expect(asset.fileSizeBytes).toBeGreaterThan(1000);
        expect(countPdfPages(asset.buffer)).toBe(entry.pageCount);
        expect(asset.pageCount).toBe(entry.pageCount);

        const cmapPoints = extractPdfCmapUnicodePoints(asset.buffer);
        const matchedDiacritics = vietnameseDiacriticPoints.filter((cp) =>
          cmapPoints.has(cp),
        );
        expect(matchedDiacritics.length).toBeGreaterThanOrEqual(6);

        const inflated = collectInflatedStreamsText(asset.buffer);
        for (const forbidden of [
          "isCorrect",
          "Dap an dung",
          "Đáp án đúng",
          "Lời giải chi tiết",
          "3,2 g",
        ]) {
          expect(raw).not.toContain(forbidden);
          expect(inflated).not.toContain(forbidden);
        }

        if (entry.storageKey.startsWith("demo/lop-10-")) {
          for (const unsafeTerm of [
            "MnO2",
            "KMnO4",
            "điều chế",
            "dieu che",
            "HCl đặc",
            "H2SO4 đặc",
            "bình rửa khí",
          ]) {
            expect(raw).not.toContain(unsafeTerm);
            expect(inflated).not.toContain(unsafeTerm);
          }
        }
      }
    });
  });

  describe("resolveLocalMinioConfig", () => {
    it("chấp nhận các host MinIO local qua HTTP khi không phải production", () => {
      for (const host of ["localhost", "127.0.0.1", "minio", "host.docker.internal"]) {
        const res = resolveLocalMinioConfig({
          NODE_ENV: "development",
          MINIO_ENDPOINT: host,
          MINIO_PORT: "9000",
          MINIO_USE_SSL: "false",
        });
        expect(res.eligible).toBe(true);
        if (res.eligible) {
          expect(res.config.endpoint).toBe(`http://${host}:9000`);
        }
      }

      expect(
        resolveLocalMinioConfig({
          NODE_ENV: "test",
          S3_ENDPOINT_URL: "http://[::1]:9000",
        }).eligible,
      ).toBe(true);
    });

    it("từ chối production, HTTPS, R2/S3 ngoài local", () => {
      expect(
        resolveLocalMinioConfig({
          NODE_ENV: "production",
          MINIO_ENDPOINT: "localhost",
          MINIO_PORT: "9000",
        }).eligible,
      ).toBe(false);

      expect(
        resolveLocalMinioConfig({
          NODE_ENV: "development",
          MINIO_ENDPOINT: "localhost",
          MINIO_USE_SSL: "true",
        }).eligible,
      ).toBe(false);

      expect(
        resolveLocalMinioConfig({
          NODE_ENV: "development",
          S3_ENDPOINT_URL: "https://account.r2.cloudflarestorage.com",
        }).eligible,
      ).toBe(false);

      expect(
        resolveLocalMinioConfig({
          NODE_ENV: "development",
          S3_ENDPOINT_URL: "http://s3.amazonaws.com",
        }).eligible,
      ).toBe(false);
    });
  });

  describe("seedDemoPdfsToLocalMinio", () => {
    it("nạp đủ 4 PDF tĩnh khi MinIO local trống và đồng bộ chính xác fileSizeBytes/pageCount", async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const prisma = {
        lessonResource: { updateMany },
      } as unknown as PrismaClient;

      const uploadedObjects = new Map<string, Buffer>();
      const mockS3: S3LikeClient = {
        send: jest.fn(async (command: unknown) => {
          if (command instanceof HeadBucketCommand) {
            throw { name: "NotFound", $metadata: { httpStatusCode: 404 } };
          }
          if (command instanceof CreateBucketCommand) {
            return {};
          }
          if (command instanceof HeadObjectCommand) {
            throw { name: "NotFound", $metadata: { httpStatusCode: 404 } };
          }
          if (command instanceof PutObjectCommand) {
            expect(command.input.ContentType).toBe("application/pdf");
            uploadedObjects.set(
              command.input.Key ?? "",
              command.input.Body as Buffer,
            );
            return {};
          }
          return {};
        }),
      };

      const result = await seedDemoPdfsToLocalMinio(prisma, {
        env: { NODE_ENV: "test", MINIO_ENDPOINT: "localhost", MINIO_PORT: "9000" },
        s3Client: mockS3,
      });

      expect(result).toEqual({ status: "completed", uploaded: 4, skipped: 0 });
      expect([...uploadedObjects.keys()]).toEqual(DEMO_PDF_STORAGE_KEYS);
      expect(updateMany).toHaveBeenCalledTimes(4);

      for (const entry of DEMO_PDF_ASSET_WHITELIST) {
        const expected = loadDemoPdfAsset(entry.storageKey);
        expect(uploadedObjects.get(entry.storageKey)).toEqual(expected.buffer);
        expect(updateMany).toHaveBeenCalledWith({
          where: { storageKey: entry.storageKey },
          data: {
            fileSizeBytes: expected.fileSizeBytes,
            pageCount: expected.pageCount,
          },
        });
      }
    });

    it("seed lặp lần 2 bảo toàn file trên MinIO và vẫn đồng bộ chính xác fileSizeBytes/pageCount", async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const prisma = {
        lessonResource: { updateMany },
      } as unknown as PrismaClient;

      const putSpy = jest.fn();
      const mockS3: S3LikeClient = {
        send: jest.fn(async (command: unknown) => {
          if (command instanceof HeadBucketCommand) {
            return {};
          }
          if (command instanceof HeadObjectCommand) {
            const asset = loadDemoPdfAsset(command.input.Key ?? "");
            return { ContentLength: asset.fileSizeBytes };
          }
          if (command instanceof PutObjectCommand) {
            putSpy(command.input.Key);
            return {};
          }
          return {};
        }),
      };

      const result = await seedDemoPdfsToLocalMinio(prisma, {
        env: { NODE_ENV: "test", MINIO_ENDPOINT: "127.0.0.1", MINIO_PORT: "9000" },
        s3Client: mockS3,
      });

      expect(result).toEqual({ status: "completed", uploaded: 0, skipped: 4 });
      expect(putSpy).not.toHaveBeenCalled();
      expect(updateMany).toHaveBeenCalledTimes(4);
      for (const entry of DEMO_PDF_ASSET_WHITELIST) {
        const expected = loadDemoPdfAsset(entry.storageKey);
        expect(updateMany).toHaveBeenCalledWith({
          where: { storageKey: entry.storageKey },
          data: {
            fileSizeBytes: expected.fileSizeBytes,
            pageCount: expected.pageCount,
          },
        });
      }
    });

    it("bảo toàn file tùy chỉnh có sẵn trên MinIO và không ghi đè pageCount của file đó", async () => {
      const updateMany = jest.fn().mockResolvedValue({ count: 1 });
      const prisma = {
        lessonResource: { updateMany },
      } as unknown as PrismaClient;

      const customKey = DEMO_PDF_STORAGE_KEYS[0] ?? "";
      const putSpy = jest.fn();
      const mockS3: S3LikeClient = {
        send: jest.fn(async (command: unknown) => {
          if (command instanceof HeadBucketCommand) {
            return {};
          }
          if (command instanceof HeadObjectCommand) {
            if (command.input.Key === customKey) {
              return { ContentLength: 99999 };
            }
            const asset = loadDemoPdfAsset(command.input.Key ?? "");
            return { ContentLength: asset.fileSizeBytes };
          }
          if (command instanceof PutObjectCommand) {
            putSpy(command.input.Key);
            return {};
          }
          return {};
        }),
      };

      const result = await seedDemoPdfsToLocalMinio(prisma, {
        env: { NODE_ENV: "test", MINIO_ENDPOINT: "localhost", MINIO_PORT: "9000" },
        s3Client: mockS3,
      });

      expect(result).toEqual({ status: "completed", uploaded: 0, skipped: 4 });
      expect(putSpy).not.toHaveBeenCalled();
      expect(updateMany).toHaveBeenCalledWith({
        where: { storageKey: customKey },
        data: { fileSizeBytes: 99999 },
      });
    });

    it("bỏ qua khi endpoint không phải local và không gọi S3 hay DB", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      const updateMany = jest.fn();
      const prisma = {
        lessonResource: { updateMany },
      } as unknown as PrismaClient;
      const send = jest.fn();

      const result = await seedDemoPdfsToLocalMinio(prisma, {
        env: {
          NODE_ENV: "development",
          S3_ENDPOINT_URL: "https://example.r2.cloudflarestorage.com",
        },
        s3Client: { send },
      });

      expect(result.status).toBe("skipped_non_local");
      expect(updateMany).not.toHaveBeenCalled();
      expect(send).not.toHaveBeenCalled();
    });

    it("không làm lỗi seed khi MinIO local không khả dụng", async () => {
      jest.spyOn(console, "warn").mockImplementation(() => {});
      const updateMany = jest.fn();
      const prisma = {
        lessonResource: { updateMany },
      } as unknown as PrismaClient;
      const mockS3: S3LikeClient = {
        send: jest.fn().mockRejectedValue(new Error("connect ECONNREFUSED")),
      };

      const result = await seedDemoPdfsToLocalMinio(prisma, {
        env: { NODE_ENV: "test", MINIO_ENDPOINT: "localhost", MINIO_PORT: "9000" },
        s3Client: mockS3,
      });

      expect(result.status).toBe("skipped_unavailable");
      expect(result.uploaded).toBe(0);
      expect(updateMany).not.toHaveBeenCalled();
    });
  });
});
