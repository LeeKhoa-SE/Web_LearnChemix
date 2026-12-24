import { Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { CurriculumModule } from "../curriculum/curriculum.module";
import { AdminExperimentsController } from "./admin-experiments.controller";
import { AdminExperimentsService } from "./admin-experiments.service";
import { AdminGamesController } from "./admin-games.controller";
import { AdminGamesService } from "./admin-games.service";
import { ContentManagementController } from "./content-management.controller";
import { ContentManagementService } from "./content-management.service";

@Module({
  imports: [AdminModule, CurriculumModule],
  controllers: [
    ContentManagementController,
    AdminExperimentsController,
    AdminGamesController,
  ],
  providers: [
    ContentManagementService,
    AdminExperimentsService,
    AdminGamesService,
  ],
  exports: [
    ContentManagementService,
    AdminExperimentsService,
    AdminGamesService,
  ],
})
export class ContentManagementModule {}
