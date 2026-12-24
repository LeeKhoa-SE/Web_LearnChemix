import { SetMetadata } from "@nestjs/common";

export const IS_PUBLIC_KEY = "learnchemix:isPublic";

/**
 * Đánh dấu endpoint công khai không yêu cầu JWT.
 * Mọi endpoint không gắn @Public() đều mặc định yêu cầu đăng nhập.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
