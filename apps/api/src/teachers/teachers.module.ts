import { Module } from "@nestjs/common";
import { CurriculumModule } from "../curriculum/curriculum.module";
import { GroupsModule } from "../groups/groups.module";
import { GradebookExportService } from "./gradebook-export.service";
import { StudentAssignmentsController } from "./student-assignments.controller";
import { TeacherAssignmentsService } from "./teacher-assignments.service";
import {
  DatabaseTeacherClassLimitAdapter,
  TEACHER_CLASS_LIMIT_PORT,
} from "./teacher-class-limit.port";
import { TeacherClassesController } from "./teacher-classes.controller";
import { TeachersController } from "./teachers.controller";
import { TeachersService } from "./teachers.service";

@Module({
  imports: [CurriculumModule, GroupsModule],
  controllers: [
    TeachersController,
    TeacherClassesController,
    StudentAssignmentsController,
  ],
  providers: [
    TeachersService,
    DatabaseTeacherClassLimitAdapter,
    {
      provide: TEACHER_CLASS_LIMIT_PORT,
      useExisting: DatabaseTeacherClassLimitAdapter,
    },
    TeacherAssignmentsService,
    GradebookExportService,
  ],
  exports: [TeachersService, TeacherAssignmentsService],
})
export class TeachersModule {}
