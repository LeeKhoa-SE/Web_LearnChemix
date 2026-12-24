import { Injectable } from "@nestjs/common";
import { auditSnapshotJsonSchema } from "@learnchemix/shared-validation";
import { AdminAuditActionCode, Prisma } from "@prisma/client";
import { PrismaService } from "../database/database.module";

export interface RecordAuditLogInput {
  adminUserId: string;
  actionCode: AdminAuditActionCode;
  entityType: string;
  entityId: string;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
  ipAddress?: string | null;
}

type PrismaExecutor = PrismaService | Prisma.TransactionClient;

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(
    input: RecordAuditLogInput,
    tx?: Prisma.TransactionClient,
  ): Promise<void> {
    const client: PrismaExecutor = tx ?? this.prisma;
    const before =
      input.beforeSnapshot != null
        ? (auditSnapshotJsonSchema.parse(
            input.beforeSnapshot,
          ) as Prisma.InputJsonValue)
        : Prisma.JsonNull;
    const after =
      input.afterSnapshot != null
        ? (auditSnapshotJsonSchema.parse(
            input.afterSnapshot,
          ) as Prisma.InputJsonValue)
        : Prisma.JsonNull;

    await client.adminAuditLog.create({
      data: {
        adminUserId: input.adminUserId,
        actionCode: input.actionCode,
        entityType: input.entityType,
        entityId: input.entityId,
        beforeSnapshot: before,
        afterSnapshot: after,
        ipAddress: input.ipAddress ?? null,
      },
    });
  }
}
