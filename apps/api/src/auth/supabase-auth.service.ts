import {
  ConflictException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { EnvService } from "../config/env.module";

export interface CreateSupabaseAuthUserInput {
  email: string;
  password: string;
  displayName: string;
}

export interface CreateSupabaseAuthUserResult {
  authUserId: string;
  emailVerificationRequired: boolean;
}

export interface SupabaseAuthProvider {
  createAuthUser(
    input: CreateSupabaseAuthUserInput,
  ): Promise<CreateSupabaseAuthUserResult>;
  deleteAuthUser(authUserId: string): Promise<void>;
  sendPasswordResetEmail(email: string, redirectTo: string): Promise<void>;
}

export const SUPABASE_AUTH_PROVIDER = Symbol("SUPABASE_AUTH_PROVIDER");

@Injectable()
export class SupabaseAuthClientProvider implements SupabaseAuthProvider {
  private readonly logger = new Logger(SupabaseAuthClientProvider.name);
  private readonly adminClient: SupabaseClient | null;
  private readonly publicClient: SupabaseClient | null;

  constructor(private readonly env: EnvService) {
    if (env.supabaseUrl && env.supabaseServiceRoleKey) {
      this.adminClient = createClient(
        env.supabaseUrl,
        env.supabaseServiceRoleKey,
        {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        },
      );
    } else {
      this.adminClient = null;
    }

    if (env.supabaseUrl && env.supabaseAnonKey) {
      this.publicClient = createClient(env.supabaseUrl, env.supabaseAnonKey, {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      });
    } else {
      this.publicClient = null;
    }
  }

  async createAuthUser(
    input: CreateSupabaseAuthUserInput,
  ): Promise<CreateSupabaseAuthUserResult> {
    if (!this.adminClient) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message:
          "Dịch vụ xác thực Supabase chưa được cấu hình đầy đủ trên máy chủ.",
      });
    }

    // Dùng admin.createUser để không lưu mật khẩu ở DB app và kiểm soát hoàn tác khi lỗi DB
    const { data, error } = await this.adminClient.auth.admin.createUser({
      email: input.email,
      password: input.password,
      email_confirm: false,
      user_metadata: {
        display_name: input.displayName,
      },
    });

    if (error) {
      const normalized = error.message.toLowerCase();
      if (
        normalized.includes("already registered") ||
        normalized.includes("already exists") ||
        normalized.includes("duplicate")
      ) {
        throw new ConflictException({
          code: API_ERROR_CODES.CONFLICT,
          message: "Email này đã được đăng ký tài khoản trên hệ thống.",
        });
      }
      this.logger.error(`Supabase createUser thất bại: ${error.message}`);
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Không thể tạo tài khoản xác thực lúc này. Vui lòng thử lại sau.",
      });
    }

    if (!data.user?.id) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Phản hồi từ dịch vụ xác thực không hợp lệ.",
      });
    }

    // Gửi email xác nhận (best-effort, không chặn hoàn tất tạo tài khoản nếu SMTP Supabase cấu hình khác)
    if (this.publicClient) {
      const redirectTo = `${this.env.appUrl.replace(/\/+$/, "")}/api/auth/callback`;
      const resendRes = await this.publicClient.auth.resend({
        type: "signup",
        email: input.email,
        options: { emailRedirectTo: redirectTo },
      });
      if (resendRes.error) {
        this.logger.warn(
          `Không thể kích hoạt gửi lại email xác nhận cho authUserId=${data.user.id}: ${resendRes.error.message}`,
        );
      }
    }

    return {
      authUserId: data.user.id,
      emailVerificationRequired: !data.user.email_confirmed_at,
    };
  }

  async deleteAuthUser(authUserId: string): Promise<void> {
    if (!this.adminClient) {
      return;
    }
    const { error } = await this.adminClient.auth.admin.deleteUser(authUserId);
    if (error) {
      this.logger.error(
        `Không thể rollback Supabase authUserId=${authUserId}: ${error.message}`,
      );
    }
  }

  async sendPasswordResetEmail(email: string, redirectTo: string): Promise<void> {
    const client = this.publicClient ?? this.adminClient;
    if (!client) {
      this.logger.warn(
        "Bỏ qua sendPasswordResetEmail vì chưa cấu hình Supabase client.",
      );
      return;
    }

    const { error } = await client.auth.resetPasswordForEmail(email, {
      redirectTo,
    });
    if (error) {
      // Không để lộ lỗi chi tiết (email tồn tại hay không) ra ngoài
      this.logger.warn(`resetPasswordForEmail trả cảnh báo: ${error.message}`);
    }
  }
}

@Injectable()
export class SupabaseAuthService {
  constructor(
    @Inject(SUPABASE_AUTH_PROVIDER)
    private readonly provider: SupabaseAuthProvider,
  ) {}

  createAuthUser(
    input: CreateSupabaseAuthUserInput,
  ): Promise<CreateSupabaseAuthUserResult> {
    return this.provider.createAuthUser(input);
  }

  deleteAuthUser(authUserId: string): Promise<void> {
    return this.provider.deleteAuthUser(authUserId);
  }

  sendPasswordResetEmail(email: string, redirectTo: string): Promise<void> {
    return this.provider.sendPasswordResetEmail(email, redirectTo);
  }
}
