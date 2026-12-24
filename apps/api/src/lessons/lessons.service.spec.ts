import {
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import {
  AccessTier,
  LessonStatus,
  QuotaFeatureCode,
  ResourceAudience,
  SubscriptionPlanCode,
} from "@prisma/client";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { PrismaService } from "../database/database.module";
import type { LeaderboardService } from "../leaderboard/leaderboard.service";
import type { MonetizationService } from "../monetization/monetization.service";
import type { QuotasService } from "../monetization/quotas.service";
import {
  StorageUnavailableError,
  type StorageService,
} from "../storage/storage.module";
import type { TeacherAssignmentsService } from "../teachers/teacher-assignments.service";
import type { XpService } from "../xp/xp.service";
import { LessonsService } from "./lessons.service";

interface ResourceFixture {
  id: string;
  title: string;
  storageKey: string | null;
  accessTier: AccessTier;
  audience: ResourceAudience;
  lesson: {
    id: string;
    status: LessonStatus;
  };
}

function makeStudent(overrides?: Partial<AuthenticatedUser>): AuthenticatedUser {
  return {
    userId: "00000000-0000-4000-8000-000000000010",
    authUserId: "00000000-0000-4000-8000-000000000011",
    email: "student@test.local",
    displayName: "Hoc sinh thu",
    status: "ACTIVE",
    roles: ["STUDENT"],
    mfaVerified: false,
    aal: "aal1",
    dateOfBirth: null,
    isUnder16: false,
    teacherVerificationStatus: null,
    ...overrides,
  };
}

function makeResource(overrides?: Partial<ResourceFixture>): ResourceFixture {
  return {
    id: "00000000-0000-4000-8000-000000000101",
    title: "[DEMO] Phiếu tóm tắt (PDF)",
    storageKey: "demo/lop-8-bao-toan-khoi-luong.pdf",
    accessTier: AccessTier.FREE,
    audience: ResourceAudience.ALL,
    lesson: {
      id: "00000000-0000-4000-8000-000000000201",
      status: LessonStatus.PUBLISHED,
    },
    ...overrides,
  };
}

function createHarness(options: {
  resource: ResourceFixture | null;
  planCode?: SubscriptionPlanCode;
  canDownloadAdvancedDocs?: boolean;
}) {
  const txUpdate = jest.fn().mockResolvedValue({});
  const txCreateLog = jest.fn().mockResolvedValue({});
  const txClient = {
    lessonResource: { update: txUpdate },
    resourceDownloadLog: { create: txCreateLog },
  };
  const prismaTransaction = jest
    .fn()
    .mockImplementation(async (callback: (tx: typeof txClient) => Promise<unknown>) =>
      callback(txClient),
    );
  const prisma = {
    lessonResource: {
      findUnique: jest.fn().mockResolvedValue(options.resource),
    },
    $transaction: prismaTransaction,
  } as unknown as PrismaService;

  const storage = {
    objectExists: jest.fn().mockResolvedValue(true),
    getSignedDownloadUrl: jest.fn().mockResolvedValue({
      url: "http://127.0.0.1:9000/learnchemix-private/demo/file.pdf?X-Amz-Signature=abc",
      expiresInSeconds: 300,
      expiresAt: new Date("2026-12-24T09:00:00.000Z"),
    }),
    putObject: jest.fn(),
  } as unknown as StorageService;

  const monetization = {
    getEffectivePlanForUser: jest.fn().mockResolvedValue({
      plan: {
        code: options.planCode ?? SubscriptionPlanCode.FREE,
        canDownloadAdvancedDocs: options.canDownloadAdvancedDocs ?? false,
      },
    }),
  } as unknown as MonetizationService;

  const quotas = {
    consumeQuotaTx: jest.fn().mockResolvedValue({}),
  } as unknown as QuotasService;

  const service = new LessonsService(
    prisma,
    storage,
    {} as XpService,
    {} as LeaderboardService,
    monetization,
    quotas,
    {} as TeacherAssignmentsService,
  );

  return {
    service,
    prismaTransaction,
    txUpdate,
    txCreateLog,
    storage: storage as unknown as {
      objectExists: jest.Mock;
      getSignedDownloadUrl: jest.Mock;
    },
    quotas: quotas as unknown as {
      consumeQuotaTx: jest.Mock;
    },
  };
}

describe("LessonsService.issueResourceSignedUrl (offline)", () => {
  it("trả 404 NOT_FOUND và không ký URL hay tăng bộ đếm khi tệp thiếu trên storage", async () => {
    const h = createHarness({ resource: makeResource() });
    h.storage.objectExists.mockResolvedValue(false);

    await expect(
      h.service.issueResourceSignedUrl(makeStudent(), "00000000-0000-4000-8000-000000000101"),
    ).rejects.toMatchObject({
      constructor: NotFoundException,
      response: { code: "NOT_FOUND" },
    });

    expect(h.storage.objectExists).toHaveBeenCalledWith("demo/lop-8-bao-toan-khoi-luong.pdf");
    expect(h.storage.getSignedDownloadUrl).not.toHaveBeenCalled();
    expect(h.prismaTransaction).not.toHaveBeenCalled();
    expect(h.txUpdate).not.toHaveBeenCalled();
    expect(h.txCreateLog).not.toHaveBeenCalled();
    expect(h.quotas.consumeQuotaTx).not.toHaveBeenCalled();
  });

  it("trả 503 khi storage không khả dụng và không ký URL hay tăng bộ đếm", async () => {
    const h = createHarness({ resource: makeResource() });
    h.storage.objectExists.mockRejectedValue(
      new StorageUnavailableError("connect ECONNREFUSED"),
    );

    await expect(
      h.service.issueResourceSignedUrl(makeStudent(), "00000000-0000-4000-8000-000000000101"),
    ).rejects.toMatchObject({
      constructor: ServiceUnavailableException,
      response: { code: "INTERNAL_ERROR" },
    });

    expect(h.storage.getSignedDownloadUrl).not.toHaveBeenCalled();
    expect(h.prismaTransaction).not.toHaveBeenCalled();
    expect(h.txUpdate).not.toHaveBeenCalled();
    expect(h.txCreateLog).not.toHaveBeenCalled();
  });

  it("trả 503 khi ký URL thất bại và không tăng bộ đếm hay ghi log", async () => {
    const h = createHarness({ resource: makeResource() });
    h.storage.getSignedDownloadUrl.mockRejectedValue(new Error("signer error"));

    await expect(
      h.service.issueResourceSignedUrl(makeStudent(), "00000000-0000-4000-8000-000000000101"),
    ).rejects.toMatchObject({
      constructor: ServiceUnavailableException,
      response: { code: "INTERNAL_ERROR" },
    });

    expect(h.prismaTransaction).not.toHaveBeenCalled();
    expect(h.txUpdate).not.toHaveBeenCalled();
    expect(h.txCreateLog).not.toHaveBeenCalled();
  });

  it("kiểm tra tồn tại -> ký URL -> tăng downloadCount, ghi log và trừ quota với tài liệu PREMIUM", async () => {
    const callOrder: string[] = [];
    const resource = makeResource({
      accessTier: AccessTier.PREMIUM,
      storageKey: "demo/lop-8-bai-tap-nang-cao-premium.pdf",
    });
    const h = createHarness({
      resource,
      planCode: SubscriptionPlanCode.STUDENT_PREMIUM,
      canDownloadAdvancedDocs: true,
    });

    h.storage.objectExists.mockImplementation(async () => {
      callOrder.push("objectExists");
      return true;
    });
    h.storage.getSignedDownloadUrl.mockImplementation(async () => {
      callOrder.push("getSignedDownloadUrl");
      return {
        url: "http://127.0.0.1:9000/learnchemix-private/demo/prem.pdf?X-Amz-Signature=ok",
        expiresInSeconds: 300,
        expiresAt: new Date("2026-12-24T09:00:00.000Z"),
      };
    });
    h.txUpdate.mockImplementation(async () => {
      callOrder.push("downloadCount++");
      return {};
    });

    const result = await h.service.issueResourceSignedUrl(
      makeStudent(),
      resource.id,
      "127.0.0.1",
    );

    expect(result.resourceId).toBe(resource.id);
    expect(result.expiresInSeconds).toBe(300);
    expect(callOrder).toEqual([
      "objectExists",
      "getSignedDownloadUrl",
      "downloadCount++",
    ]);
    expect(h.txUpdate).toHaveBeenCalledWith({
      where: { id: resource.id },
      data: { downloadCount: { increment: 1 } },
    });
    expect(h.txCreateLog).toHaveBeenCalledTimes(1);
    expect(h.quotas.consumeQuotaTx).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        featureCode: QuotaFeatureCode.ADVANCED_DOC_DOWNLOAD,
      }),
    );
  });

  it("giữ nguyên thứ tự kiểm quyền trước khi chạm storage", async () => {
    const teacherResource = makeResource({
      audience: ResourceAudience.TEACHER_ONLY,
    });
    const hTeacher = createHarness({ resource: teacherResource });
    await expect(
      hTeacher.service.issueResourceSignedUrl(makeStudent(), teacherResource.id),
    ).rejects.toMatchObject({
      constructor: ForbiddenException,
      response: { code: "FORBIDDEN" },
    });
    expect(hTeacher.storage.objectExists).not.toHaveBeenCalled();

    const premiumResource = makeResource({
      accessTier: AccessTier.PREMIUM,
      audience: ResourceAudience.ALL,
    });
    const hPrem = createHarness({
      resource: premiumResource,
      planCode: SubscriptionPlanCode.FREE,
      canDownloadAdvancedDocs: false,
    });
    await expect(
      hPrem.service.issueResourceSignedUrl(makeStudent(), premiumResource.id),
    ).rejects.toMatchObject({
      constructor: ForbiddenException,
      response: { code: "PREMIUM_REQUIRED" },
    });
    expect(hPrem.storage.objectExists).not.toHaveBeenCalled();

    const noKeyResource = makeResource({ storageKey: null });
    const hNoKey = createHarness({ resource: noKeyResource });
    await expect(
      hNoKey.service.issueResourceSignedUrl(makeStudent(), noKeyResource.id),
    ).rejects.toMatchObject({
      constructor: BadRequestException,
      response: { code: "VALIDATION_FAILED" },
    });
    expect(hNoKey.storage.objectExists).not.toHaveBeenCalled();
  });
});
