import { Global, Inject, Injectable, Logger, Module } from "@nestjs/common";
import {
  CreateBucketCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { EnvService } from "../config/env.module";

const MAX_SIGNED_URL_TTL_SECONDS = 300; // Bắt buộc <= 5 phút theo lc-lessons-experiments

export class StorageUnavailableError extends Error {
  override readonly cause?: unknown;

  constructor(message: string, cause?: unknown) {
    super(message);
    this.name = "StorageUnavailableError";
    this.cause = cause;
  }
}

export function isS3NotFoundError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const record = error as {
    name?: unknown;
    Code?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };

  if (record.$metadata?.httpStatusCode === 404) {
    return true;
  }

  const name = typeof record.name === "string" ? record.name : "";
  const code = typeof record.Code === "string" ? record.Code : "";
  const notFoundNames = new Set(["NotFound", "NoSuchKey", "NoSuchBucket"]);
  return notFoundNames.has(name) || notFoundNames.has(code);
}

export function isS3BucketAlreadyExistsError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) {
    return false;
  }

  const record = error as {
    name?: unknown;
    Code?: unknown;
    $metadata?: { httpStatusCode?: unknown };
  };

  if (record.$metadata?.httpStatusCode === 409) {
    return true;
  }

  const name = typeof record.name === "string" ? record.name : "";
  const code = typeof record.Code === "string" ? record.Code : "";
  const conflictNames = new Set([
    "BucketAlreadyOwnedByYou",
    "BucketAlreadyExists",
  ]);
  return conflictNames.has(name) || conflictNames.has(code);
}

export interface SignedUrlResult {
  url: string;
  expiresInSeconds: number;
  expiresAt: Date;
}

export interface StorageProvider {
  objectExists(storageKey: string): Promise<boolean>;
  getSignedDownloadUrl(
    storageKey: string,
    expiresInSeconds?: number,
  ): Promise<SignedUrlResult>;
  putObject(
    storageKey: string,
    body: Buffer | string,
    contentType: string,
  ): Promise<void>;
}

export const STORAGE_PROVIDER = Symbol("STORAGE_PROVIDER");

@Injectable()
export class S3StorageProvider implements StorageProvider {
  private readonly logger = new Logger(S3StorageProvider.name);
  private readonly client: S3Client;
  private readonly bucket: string;

  constructor(env: EnvService) {
    this.bucket = env.s3Bucket;
    this.client = new S3Client({
      endpoint: env.s3Endpoint,
      region: env.s3Region,
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.s3AccessKey,
        secretAccessKey: env.s3SecretKey,
      },
    });
  }

  async ensureBucketExists(): Promise<void> {
    try {
      await this.client.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch (error: unknown) {
      if (!isS3NotFoundError(error)) {
        throw error;
      }

      try {
        await this.client.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Đã khởi tạo bucket riêng tư: ${this.bucket}`);
      } catch (createError: unknown) {
        if (!isS3BucketAlreadyExistsError(createError)) {
          throw createError;
        }
      }
    }
  }

  async objectExists(storageKey: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
        }),
      );
      return true;
    } catch (error: unknown) {
      if (isS3NotFoundError(error)) {
        return false;
      }
      throw new StorageUnavailableError(
        "Không thể kiểm tra tệp trên kho lưu trữ.",
        error,
      );
    }
  }

  async putObject(
    storageKey: string,
    body: Buffer | string,
    contentType: string,
  ): Promise<void> {
    await this.ensureBucketExists();
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: storageKey,
        Body: typeof body === "string" ? Buffer.from(body, "utf8") : body,
        ContentType: contentType,
      }),
    );
  }

  async getSignedDownloadUrl(
    storageKey: string,
    requestedSeconds = MAX_SIGNED_URL_TTL_SECONDS,
  ): Promise<SignedUrlResult> {
    const expiresInSeconds = Math.min(
      MAX_SIGNED_URL_TTL_SECONDS,
      Math.max(30, Math.floor(requestedSeconds)),
    );

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
    });
    const url = await getSignedUrl(this.client, command, {
      expiresIn: expiresInSeconds,
    });

    return {
      url,
      expiresInSeconds,
      expiresAt: new Date(Date.now() + expiresInSeconds * 1000),
    };
  }
}

@Injectable()
export class StorageService {
  constructor(
    @Inject(STORAGE_PROVIDER) private readonly provider: StorageProvider,
  ) {}

  objectExists(storageKey: string): Promise<boolean> {
    return this.provider.objectExists(storageKey);
  }

  getSignedDownloadUrl(
    storageKey: string,
    expiresInSeconds = MAX_SIGNED_URL_TTL_SECONDS,
  ): Promise<SignedUrlResult> {
    return this.provider.getSignedDownloadUrl(storageKey, expiresInSeconds);
  }

  putObject(
    storageKey: string,
    body: Buffer | string,
    contentType: string,
  ): Promise<void> {
    return this.provider.putObject(storageKey, body, contentType);
  }
}

@Global()
@Module({
  providers: [
    S3StorageProvider,
    {
      provide: STORAGE_PROVIDER,
      useExisting: S3StorageProvider,
    },
    StorageService,
  ],
  exports: [STORAGE_PROVIDER, StorageService],
})
export class StorageModule {}
