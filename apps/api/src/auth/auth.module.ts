import { forwardRef, Module } from "@nestjs/common";
import { CurriculumModule } from "../curriculum/curriculum.module";
import { UsersModule } from "../users/users.module";
import { AuthController } from "./auth.controller";
import { AuthIdentityService } from "./auth-identity.service";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { JwtVerifierService } from "./jwt-verifier.service";
import {
  SUPABASE_AUTH_PROVIDER,
  SupabaseAuthClientProvider,
  SupabaseAuthService,
} from "./supabase-auth.service";

@Module({
  imports: [CurriculumModule, forwardRef(() => UsersModule)],
  controllers: [AuthController],
  providers: [
    JwtVerifierService,
    SupabaseAuthClientProvider,
    {
      provide: SUPABASE_AUTH_PROVIDER,
      useExisting: SupabaseAuthClientProvider,
    },
    SupabaseAuthService,
    AuthIdentityService,
    AuthService,
    JwtAuthGuard,
  ],
  exports: [
    JwtVerifierService,
    AuthIdentityService,
    JwtAuthGuard,
    SUPABASE_AUTH_PROVIDER,
    SupabaseAuthService,
  ],
})
export class AuthModule {}
