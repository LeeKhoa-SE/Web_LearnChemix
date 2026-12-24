import { Global, Module } from "@nestjs/common";
import { AdminModule } from "../admin/admin.module";
import { UsersModule } from "../users/users.module";
import { AdminPaymentsController } from "./admin-payments.controller";
import { MonetizationController } from "./monetization.controller";
import { MonetizationService } from "./monetization.service";
import {
  PAYMENT_GATEWAY_PORT,
  SandboxPaymentGatewayAdapter,
} from "./payment-gateway.port";
import { QuotasService } from "./quotas.service";

@Global()
@Module({
  imports: [AdminModule, UsersModule],
  controllers: [MonetizationController, AdminPaymentsController],
  providers: [
    QuotasService,
    SandboxPaymentGatewayAdapter,
    {
      provide: PAYMENT_GATEWAY_PORT,
      useExisting: SandboxPaymentGatewayAdapter,
    },
    MonetizationService,
  ],
  exports: [MonetizationService, QuotasService],
})
export class MonetizationModule {}
