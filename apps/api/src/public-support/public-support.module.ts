import { Module } from "@nestjs/common";
import { PublicSupportController } from "./public-support.controller";
import { PublicSupportService } from "./public-support.service";

@Module({
  controllers: [PublicSupportController],
  providers: [PublicSupportService],
  exports: [PublicSupportService],
})
export class PublicSupportModule {}
