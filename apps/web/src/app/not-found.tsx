import type { Metadata } from "next";
import Link from "next/link";
import { BookOpen, Compass, Home } from "lucide-react";
import {
  Badge,
  Card,
  CardContent,
  MoleculeGlyph,
  buttonVariants,
} from "@learnchemix/ui";
import { CompactFooter } from "@/components/layout/footer";
import { LearnChemixBrand } from "@/components/layout/brand-logo";

export const metadata: Metadata = {
  title: "Không tìm thấy trang (404) — LearnChemix",
  description:
    "Trang bạn đang tìm không tồn tại hoặc đã được di chuyển trên LearnChemix.",
};

export default function NotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg-canvas)] text-[var(--text-ink)]">
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex min-h-[72px] w-full max-w-[1200px] items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
          <Link
            href="/"
            aria-label="LearnChemix — Trang chủ"
            className="inline-flex min-h-[44px] shrink-0 items-center rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
          >
            <LearnChemixBrand variant="light" size="md" />
          </Link>
          <Link
            href="/help"
            className="inline-flex min-h-[44px] items-center whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold text-[var(--text-ink)] transition-colors hover:bg-[var(--tint-periwinkle)] hover:text-[var(--brand-periwinkle)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)]"
          >
            Trung tâm trợ giúp
          </Link>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-[1200px] flex-1 items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
        <Card className="w-full max-w-xl">
          <CardContent className="flex flex-col items-center gap-5 p-6 text-center sm:p-10">
            <div className="flex flex-col items-center gap-3">
              <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]">
                <Compass className="h-7 w-7" aria-hidden="true" />
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <Badge variant="periwinkle">
                  Mã lỗi 404 · Không tìm thấy trang
                </Badge>
                <MoleculeGlyph variant="h2o" />
              </div>
            </div>

            <div className="max-w-md space-y-2">
              <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-ink)] sm:text-3xl">
                Không tìm thấy trang bạn yêu cầu
              </h1>
              <p className="text-sm leading-relaxed text-[var(--text-soft)] sm:text-base">
                Đường dẫn này có thể đã thay đổi, bị xóa hoặc được nhập chưa
                chính xác. Bạn hãy quay về trang chủ hoặc chọn một mục học tập
                bên dưới.
              </p>
            </div>

            <div className="flex w-full flex-col items-stretch justify-center gap-3 pt-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
              <Link
                href="/"
                className={buttonVariants({ variant: "primary", size: "md" })}
              >
                <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                Về trang chủ
              </Link>
              <Link
                href="/lessons"
                className={buttonVariants({ variant: "secondary", size: "md" })}
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                Khám phá bài học
              </Link>
              <Link
                href="/help"
                className={buttonVariants({ variant: "ghost", size: "md" })}
              >
                Trung tâm trợ giúp
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>

      <CompactFooter />
    </div>
  );
}
