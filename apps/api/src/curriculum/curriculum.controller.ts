import { Controller, Get, Query } from "@nestjs/common";
import { ApiOkResponse, ApiOperation, ApiTags } from "@nestjs/swagger";
import type { GradeDto, TopicDto } from "@learnchemix/api-contracts";
import { topicsQuerySchema, type TopicsQuery } from "@learnchemix/shared-validation";
import { Public } from "../common/decorators/public.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { CurriculumService } from "./curriculum.service";

@ApiTags("curriculum")
@Controller("curriculum")
export class CurriculumController {
  constructor(private readonly curriculumService: CurriculumService) {}

  @Public()
  @Get("grades")
  @ApiOperation({
    summary: "Lấy danh mục khối lớp Hóa học THCS-THPT (Lớp 8-12 theo QD-09)",
  })
  @ApiOkResponse({ description: "Danh sách khối lớp từ Lớp 8 đến Lớp 12" })
  async listGrades(): Promise<GradeDto[]> {
    return this.curriculumService.listGrades();
  }

  @Public()
  @Get("topics")
  @ApiOperation({
    summary: "Lấy danh mục chuyên đề Hóa học đang hoạt động theo khối lớp",
  })
  async listTopics(
    @Query(new ZodValidationPipe(topicsQuerySchema)) query: TopicsQuery,
  ): Promise<TopicDto[]> {
    return this.curriculumService.listActiveTopics(query);
  }
}
