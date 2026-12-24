import { SetMetadata } from "@nestjs/common";
import type { RoleCode } from "@learnchemix/api-contracts";

export const ROLES_KEY = "learnchemix:roles";

export const Roles = (...roles: RoleCode[]) => SetMetadata(ROLES_KEY, roles);
