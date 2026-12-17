import type { Config } from "jest";

const config: Config = {
  moduleFileExtensions: ["js", "json", "ts"],
  rootDir: "src",
  testRegex: ".*\\.spec\\.ts$",
  transform: {
    "^.+\\.(t|j)s$": ["ts-jest", { tsconfig: "<rootDir>/../tsconfig.json" }],
  },
  moduleNameMapper: {
    "^@learnchemix/api-contracts$": "<rootDir>/../../../packages/api-contracts/src/index.ts",
    "^@learnchemix/shared-validation$": "<rootDir>/../../../packages/shared-validation/src/index.ts",
  },
  testEnvironment: "node",
};

export default config;
