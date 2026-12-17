import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: [
    "@learnchemix/ui",
    "@learnchemix/api-contracts",
    "@learnchemix/shared-validation",
  ],
};

export default nextConfig;
