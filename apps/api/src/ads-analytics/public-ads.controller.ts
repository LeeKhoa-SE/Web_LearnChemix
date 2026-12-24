import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Req,
} from "@nestjs/common";
import { ApiBearerAuth, ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  AdSlotCode,
  ServedAdBannerDto,
} from "@learnchemix/api-contracts";
import {
  adSlotCodeSchema,
  recordAdEventSchema,
  type RecordAdEventRequest,
} from "@learnchemix/shared-validation";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import type { AuthenticatedUser } from "../common/types/authenticated-user";
import type { RequestWithId } from "../common/types/request-with-id";
import { AdsAnalyticsService } from "./ads-analytics.service";

@ApiTags("ads")
@ApiBearerAuth()
@Controller("ads")
export class PublicAdsController {
  constructor(private readonly service: AdsAnalyticsService) {}

  @Get("placement/:slotCode")
  @ApiOperation({
    summary:
      "Lấy banner tài trợ giáo dục an toàn cho đúng 1 trong 3 slot hợp lệ (server trả null nếu Premium hoặc đang chơi game/Quiz — QD-23)",
  })
  async getPlacement(
    @CurrentUser() user: AuthenticatedUser,
    @Param("slotCode", new ZodValidationPipe(adSlotCodeSchema))
    slotCode: AdSlotCode,
  ): Promise<ServedAdBannerDto | null> {
    return this.service.getServedAdForUser(user, slotCode);
  }

  @Post("events")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "ads:events",
    limit: 60,
    windowSeconds: 60,
    byUser: true,
  })
  @ApiOperation({
    summary:
      "Ghi nhận lượt hiển thị / nhấn banner tài trợ (chống đếm lặp theo giờ bằng Redis dedup, không theo dõi cá nhân)",
  })
  async recordEvent(
    @CurrentUser() user: AuthenticatedUser,
    @Body(new ZodValidationPipe(recordAdEventSchema))
    body: RecordAdEventRequest,
    @Req() req: RequestWithId,
  ): Promise<{ counted: boolean }> {
    return this.service.recordAdEvent(user, body, req.ip);
  }
}
