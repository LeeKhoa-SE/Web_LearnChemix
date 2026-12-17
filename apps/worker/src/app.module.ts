import { Module } from "@nestjs/common";
import { WorkerEnvModule } from "./config/env";

@Module({
  imports: [WorkerEnvModule],
})
export class WorkerAppModule {}
