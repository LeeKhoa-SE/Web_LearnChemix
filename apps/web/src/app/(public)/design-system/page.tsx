import type { Metadata } from "next";
import { FullFooter, PublicNavbar } from "@/components/layout";
import { DesignSystemShowcase } from "./design-system-showcase";

export const metadata: Metadata = {
  title: "Design System & UI Kit — LearnChemix",
  description:
    "Thư viện Design Tokens, component nền packages/ui và Layout Shells chuẩn Web Responsive của LearnChemix.",
};

export default function DesignSystemPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <PublicNavbar activeHref="/design-system" />
      <main className="flex-1">
        <DesignSystemShowcase />
      </main>
      <FullFooter />
    </div>
  );
}
