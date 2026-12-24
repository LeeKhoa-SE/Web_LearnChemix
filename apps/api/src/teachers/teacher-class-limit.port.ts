import { Injectable } from "@nestjs/common";
import { MonetizationService } from "../monetization/monetization.service";

export const TEACHER_CLASS_LIMIT_PORT = Symbol("TEACHER_CLASS_LIMIT_PORT");

export interface TeacherClassLimitPort {
  getMaxClassesForTeacher(userId: string): Promise<number>;
}

/**
 * Đọc giới hạn lớp học của giáo viên từ bảng `subscription_plans` (`FREE` = 2 lớp, `TEACHER_PRO` = 20 lớp — QD-21).
 */
@Injectable()
export class DatabaseTeacherClassLimitAdapter implements TeacherClassLimitPort {
  constructor(private readonly monetizationService: MonetizationService) {}

  async getMaxClassesForTeacher(userId: string): Promise<number> {
    const { plan } = await this.monetizationService.getEffectivePlanForUser(userId);
    return plan.maxTeacherClasses;
  }
}

@Injectable()
export class DefaultTeacherClassLimitAdapter implements TeacherClassLimitPort {
  async getMaxClassesForTeacher(_userId: string): Promise<number> {
    return 2;
  }
}
