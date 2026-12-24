import { BadRequestException, Injectable, PipeTransform } from "@nestjs/common";
import type { ApiErrorDetail } from "@learnchemix/api-contracts";
import { API_ERROR_CODES, type ZodType } from "@learnchemix/shared-validation";

@Injectable()
export class ZodValidationPipe<T> implements PipeTransform<unknown, T> {
  constructor(private readonly schema: ZodType<T>) {}

  transform(value: unknown): T {
    const parsed = this.schema.safeParse(value);
    if (!parsed.success) {
      const details: ApiErrorDetail[] = parsed.error.issues.map((issue) => ({
        field: issue.path.length > 0 ? issue.path.join(".") : undefined,
        issue: issue.message,
      }));
      throw new BadRequestException({
        code: API_ERROR_CODES.VALIDATION_FAILED,
        message: "Dữ liệu đầu vào không hợp lệ.",
        details,
      });
    }
    return parsed.data;
  }
}
