import { Controller, Get } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { HealthStatusData } from "@learnchemix/api-contracts";
import { Public } from "../common/decorators/public.decorator";
import { EnvService } from "../config/env.module";

@ApiTags("health")
@Controller("health")
export class HealthController {
  constructor(private readonly env: EnvService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: "Kiểm tra trạng thái hoạt động của API LearnChemix" })
  @ApiOkResponse({
    description: "API đang hoạt động bình thường",
    schema: {
      type: "object",
      properties: {
        data: {
          type: "object",
          properties: {
            status: { type: "string", example: "ok" },
            service: { type: "string", example: "learnchemix-api" },
            environment: { type: "string", example: "development" },
            timezone: { type: "string", example: "Asia/Ho_Chi_Minh" },
            timestamp: { type: "string", format: "date-time" },
          },
        },
        meta: {
          type: "object",
          properties: {
            requestId: { type: "string" },
          },
        },
      },
    },
  })
  getHealth(): HealthStatusData {
    return {
      status: "ok",
      service: "learnchemix-api",
      environment: this.env.nodeEnv,
      timezone: this.env.timezone,
      timestamp: new Date().toISOString(),
    };
  }
}
