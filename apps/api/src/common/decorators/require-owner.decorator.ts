import { SetMetadata } from "@nestjs/common";

export const REQUIRE_OWNER_PARAM_KEY = "learnchemix:requireOwnerParam";

/**
 * Chống IDOR: yêu cầu tham số URL (mặc định :id) khớp userId của người gọi.
 */
export const RequireOwner = (paramKey = "id") =>
  SetMetadata(REQUIRE_OWNER_PARAM_KEY, paramKey);
