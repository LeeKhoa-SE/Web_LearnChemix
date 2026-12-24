import { Body, Controller, Get, HttpCode, HttpStatus, Post } from "@nestjs/common";
import { ApiOperation, ApiTags } from "@nestjs/swagger";
import type {
  PublicHighlightsDto,
  SupportContactResponseDto,
} from "@learnchemix/api-contracts";
import {
  supportContactSchema,
  type SupportContactRequest,
} from "@learnchemix/shared-validation";
import { Public } from "../common/decorators/public.decorator";
import { RateLimit } from "../common/decorators/rate-limit.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { PublicSupportService } from "./public-support.service";

@ApiTags("public-support")
@Controller()
export class PublicSupportController {
  constructor(private readonly publicSupportService: PublicSupportService) {}

  @Public()
  @Get("public/highlights")
  @ApiOperation({
    summary:
      "Thống kê công khai bài học, thí nghiệm, trò chơi đã xuất bản và chuyên đề theo khối lớp 8–12 (W00)",
  })
  async getPublicHighlights(): Promise<PublicHighlightsDto> {
    return this.publicSupportService.getPublicHighlights();
  }

  @Public()
  @Post("support/contact")
  @HttpCode(HttpStatus.OK)
  @RateLimit({
    keyPrefix: "support:contact",
    limit: 5,
    windowSeconds: 900,
    byUser: false,
  })
  @ApiOperation({
    summary:
      "Gửi yêu cầu hỗ trợ qua Email cho đội ngũ LearnChemix (W14 — giới hạn 5 lần/15 phút/IP)",
  })
  async submitSupportContact(
    @Body(new ZodValidationPipe(supportContactSchema))
    body: SupportContactRequest,
  ): Promise<SupportContactResponseDto> {
    return this.publicSupportService.submitSupportContact(body);
  }
}
