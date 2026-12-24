import {
  CreateBucketCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import type { EnvService } from "../config/env.module";
import {
  isS3BucketAlreadyExistsError,
  isS3NotFoundError,
  S3StorageProvider,
  StorageService,
  StorageUnavailableError,
  type StorageProvider,
} from "./storage.module";

function createFakeEnv(): EnvService {
  return {
    s3Bucket: "learnchemix-test",
    s3Endpoint: "http://127.0.0.1:9000",
    s3Region: "us-east-1",
    s3AccessKey: "test-access",
    s3SecretKey: "test-secret",
  } as EnvService;
}

describe("Storage helpers & S3StorageProvider (offline)", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe("isS3NotFoundError", () => {
    it("trả true cho lỗi 404, NotFound, NoSuchKey, NoSuchBucket", () => {
      expect(isS3NotFoundError({ $metadata: { httpStatusCode: 404 } })).toBe(true);
      expect(isS3NotFoundError({ name: "NotFound" })).toBe(true);
      expect(isS3NotFoundError({ name: "NoSuchKey" })).toBe(true);
      expect(isS3NotFoundError({ Code: "NoSuchBucket" })).toBe(true);
    });

    it("trả false cho lỗi 403, 500, ECONNREFUSED, null hoặc chuỗi", () => {
      expect(isS3NotFoundError({ $metadata: { httpStatusCode: 403 }, name: "AccessDenied" })).toBe(false);
      expect(isS3NotFoundError({ $metadata: { httpStatusCode: 500 }, name: "InternalError" })).toBe(false);
      expect(isS3NotFoundError(Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }))).toBe(false);
      expect(isS3NotFoundError(null)).toBe(false);
      expect(isS3NotFoundError("NotFound")).toBe(false);
    });
  });

  describe("isS3BucketAlreadyExistsError", () => {
    it("nhận diện lỗi xung đột bucket đã tồn tại", () => {
      expect(isS3BucketAlreadyExistsError({ name: "BucketAlreadyOwnedByYou" })).toBe(true);
      expect(isS3BucketAlreadyExistsError({ Code: "BucketAlreadyExists" })).toBe(true);
      expect(isS3BucketAlreadyExistsError({ $metadata: { httpStatusCode: 409 } })).toBe(true);
      expect(isS3BucketAlreadyExistsError({ $metadata: { httpStatusCode: 500 } })).toBe(false);
    });
  });

  describe("S3StorageProvider.objectExists", () => {
    it("trả true khi HeadObjectCommand thành công", async () => {
      const sendSpy = jest.spyOn(S3Client.prototype, "send").mockResolvedValue({} as never);
      const provider = new S3StorageProvider(createFakeEnv());

      await expect(provider.objectExists("demo/test.pdf")).resolves.toBe(true);
      expect(sendSpy).toHaveBeenCalledTimes(1);
      expect(sendSpy.mock.calls[0]?.[0]).toBeInstanceOf(HeadObjectCommand);
    });

    it("trả false khi HeadObjectCommand báo NotFound / 404", async () => {
      jest.spyOn(S3Client.prototype, "send").mockRejectedValue({
        name: "NotFound",
        $metadata: { httpStatusCode: 404 },
      } as never);
      const provider = new S3StorageProvider(createFakeEnv());

      await expect(provider.objectExists("demo/missing.pdf")).resolves.toBe(false);
    });

    it("ném StorageUnavailableError khi gặp lỗi mạng, 403 hoặc 500", async () => {
      const provider = new S3StorageProvider(createFakeEnv());

      jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce(new Error("connect ECONNREFUSED 127.0.0.1:9000") as never);
      await expect(provider.objectExists("demo/a.pdf")).rejects.toBeInstanceOf(
        StorageUnavailableError,
      );

      jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce({
          name: "AccessDenied",
          $metadata: { httpStatusCode: 403 },
        } as never);
      await expect(provider.objectExists("demo/b.pdf")).rejects.toBeInstanceOf(
        StorageUnavailableError,
      );

      jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce({
          name: "InternalError",
          $metadata: { httpStatusCode: 500 },
        } as never);
      await expect(provider.objectExists("demo/c.pdf")).rejects.toBeInstanceOf(
        StorageUnavailableError,
      );
    });
  });

  describe("S3StorageProvider.ensureBucketExists", () => {
    it("tạo bucket khi HeadBucketCommand báo 404", async () => {
      const sendSpy = jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } } as never)
        .mockResolvedValueOnce({} as never);
      const provider = new S3StorageProvider(createFakeEnv());

      await expect(provider.ensureBucketExists()).resolves.toBeUndefined();
      expect(sendSpy).toHaveBeenCalledTimes(2);
      expect(sendSpy.mock.calls[0]?.[0]).toBeInstanceOf(HeadBucketCommand);
      expect(sendSpy.mock.calls[1]?.[0]).toBeInstanceOf(CreateBucketCommand);
    });

    it("bỏ qua khi CreateBucketCommand trả BucketAlreadyOwnedByYou", async () => {
      const sendSpy = jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce({ name: "NotFound" } as never)
        .mockRejectedValueOnce({ name: "BucketAlreadyOwnedByYou" } as never);
      const provider = new S3StorageProvider(createFakeEnv());

      await expect(provider.ensureBucketExists()).resolves.toBeUndefined();
      expect(sendSpy).toHaveBeenCalledTimes(2);
    });

    it("ném lại lỗi kết nối ngay mà không gọi CreateBucketCommand", async () => {
      const connError = new Error("connect ECONNREFUSED");
      const sendSpy = jest
        .spyOn(S3Client.prototype, "send")
        .mockRejectedValueOnce(connError as never);
      const provider = new S3StorageProvider(createFakeEnv());

      await expect(provider.ensureBucketExists()).rejects.toThrow("connect ECONNREFUSED");
      expect(sendSpy).toHaveBeenCalledTimes(1);
    });
  });

  describe("StorageService", () => {
    it("ủy quyền objectExists sang provider", async () => {
      const mockProvider: StorageProvider = {
        objectExists: jest.fn().mockResolvedValue(true),
        getSignedDownloadUrl: jest.fn(),
        putObject: jest.fn(),
      };
      const service = new StorageService(mockProvider);

      await expect(service.objectExists("demo/file.pdf")).resolves.toBe(true);
      expect(mockProvider.objectExists).toHaveBeenCalledWith("demo/file.pdf");
    });
  });
});
