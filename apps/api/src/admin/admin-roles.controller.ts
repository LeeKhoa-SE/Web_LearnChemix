import { Body, Controller, Get, Param, Put, Query, Req } from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdminAuditLogDto,
  AdminUserListItemDto,
  ApiSuccessResponse,
  RoleDefinitionDto,
} from "@learnchemix/api-contracts";
import {
  adminAuditLogsQuerySchema,
  adminUpdateUserRolesSchema,
  uuidParamSchema,
  type AdminAuditLogsQuery,
  type AdminUpdateUserRolesRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { RequireAdmin2fa } from "../common/decorators/require-admin-2fa.decorator";
import { Roles } from "../common/decorators/roles.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdminRolesService } from "./admin-roles.service";

@ApiTags("admin-roles")
@ApiBearerAuth()
@RequireAdmin2fa()
@Roles("SUPER_ADMIN")
@Controller("admin")
export class AdminRolesController {
  constructor(private readonly adminRolesService: AdminRolesService) {}

  @Get("roles")
  @ApiOperation({
    summary: "Danh mục 6 vai trò RBAC kèm yêu cầu 2FA và số tài khoản (chỉ SUPER_ADMIN + 2FA — QD-04)",
  })
  async listRoles(): Promise<RoleDefinitionDto[]> {
    return this.adminRolesService.listRoles();
  }

  @Put("users/:userId/roles")
  @RateLimit({
    keyPrefix: "admin:update-roles",
    limit: 30,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary: "Phân quyền RBAC cho tài khoản (chỉ SUPER_ADMIN + 2FA, bắt buộc ghi audit log)",
  })
  async updateUserRoles(
    @CurrentUser() admin: AuthenticatedUser,
    @Param("userId", new ZodValidationPipe(uuidParamSchema)) userId: string,
    @Body(new ZodValidationPipe(adminUpdateUserRolesSchema))
    body: AdminUpdateUserRolesRequest,
    @Req() request: RequestWithId,
  ): Promise<AdminUserListItemDto> {
    return this.adminRolesService.updateUserRoles(
      admin.userId,
      userId,
      body,
      request.ip,
    );
  }

  @Get("audit-logs")
  @ApiOperation({
    summary: "Nhật ký kiểm toán quản trị bất biến phân trang (chỉ SUPER_ADMIN + 2FA)",
  })
  async listAuditLogs(
    @Query(new ZodValidationPipe(adminAuditLogsQuerySchema))
    query: AdminAuditLogsQuery,
  ): Promise<ApiSuccessResponse<AdminAuditLogDto[]>> {
    return this.adminRolesService.listAuditLogs(query);
  }
}
