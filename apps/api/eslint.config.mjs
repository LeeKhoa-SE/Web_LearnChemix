import { createNestConfig } from "@learnchemix/eslint-config/nest";

export default createNestConfig(["src/database/prisma/generated/**"]);
