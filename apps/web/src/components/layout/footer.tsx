import * as React from "react";
import Link from "next/link";
import { LearnChemixBrand } from "./brand-logo";

export function CompactFooter() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex min-h-[64px] w-full max-w-[1200px] flex-col items-start justify-between gap-3 px-4 py-4 text-xs text-[var(--text-soft)] sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <p className="font-semibold text-[var(--text-ink)]">
          © 2026 LearnChemix · Nền tảng học Hóa học THCS &amp; THPT (Lớp 8–12)
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Trang giới thiệu
          </Link>
          <Link
            href="/help"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Trung tâm trợ giúp
          </Link>
          <Link
            href="/privacy"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Chính sách quyền riêng tư
          </Link>
          <Link
            href="/privacy#minors"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            An toàn học sinh
          </Link>
          <Link
            href="/privacy#ads"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Chính sách quảng cáo
          </Link>
        </div>
      </div>
    </footer>
  );
}

export interface FullFooterProps {
  systemStatus?: "ok" | "error";
  systemTimezone?: string;
}

export function FullFooter({
  systemStatus,
  systemTimezone = "Asia/Ho_Chi_Minh",
}: FullFooterProps) {
  return (
    <footer className="bg-[var(--text-ink)] text-white">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <Link href="/" aria-label="LearnChemix — Trang chủ">
              <LearnChemixBrand variant="dark" size="md" />
            </Link>
            <p className="text-sm leading-relaxed text-white/75">
              Nền tảng học Hóa học trực tuyến dành cho học sinh lớp 8–12 với lý
              thuyết chuẩn GDPT 2018, thí nghiệm 2D an toàn, trò chơi mô phỏng
              và Trợ lý AI có kiểm soát.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white/90">
              Học tập
            </h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <Link href="/lessons" className="hover:text-white">
                  Thư viện bài học Lớp 8–12
                </Link>
              </li>
              <li>
                <Link href="/experiments" className="hover:text-white">
                  Thí nghiệm 2D &amp; Video thực tế
                </Link>
              </li>
              <li>
                <Link href="/games" className="hover:text-white">
                  Trò chơi mô phỏng ôn bài
                </Link>
              </li>
              <li>
                <Link href="/leaderboard" className="hover:text-white">
                  Bảng xếp hạng toàn server
                </Link>
              </li>
              <li>
                <Link href="/ai-tutor" className="hover:text-white">
                  Trợ lý Hóa học AI
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white/90">
              Hỗ trợ &amp; Pháp lý
            </h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <Link href="/help" className="hover:text-white">
                  Trung tâm trợ giúp
                </Link>
              </li>
              <li>
                <Link href="/privacy" className="hover:text-white">
                  Chính sách quyền riêng tư
                </Link>
              </li>
              <li>
                <Link href="/privacy#terms" className="hover:text-white">
                  Điều khoản sử dụng
                </Link>
              </li>
              <li>
                <Link href="/privacy#minors" className="hover:text-white">
                  An toàn học sinh &amp; Phụ huynh
                </Link>
              </li>
              <li>
                <Link href="/privacy#ads" className="hover:text-white">
                  Tiêu chuẩn quảng cáo an toàn
                </Link>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-extrabold uppercase tracking-wider text-white/90">
              Vận hành &amp; Liên hệ
            </h3>
            <ul className="space-y-2 text-sm text-white/75">
              <li>
                <Link href="/help#contact-form" className="hover:text-white">
                  Gửi yêu cầu hỗ trợ qua Email
                </Link>
              </li>
              <li>
                <Link href="/account#privacy" className="hover:text-white">
                  Xuất &amp; Xóa dữ liệu cá nhân
                </Link>
              </li>
              <li>
                <span>Tổng đài Bảo vệ Trẻ em: 111 (24/7)</span>
              </li>
              {systemStatus ? (
                <li className="pt-1">
                  <span
                    className={
                      systemStatus === "ok"
                        ? "inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 px-2.5 py-1 text-xs font-bold text-emerald-200"
                        : "inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-1 text-xs font-bold text-amber-200"
                    }
                  >
                    <span
                      className={
                        systemStatus === "ok"
                          ? "h-2 w-2 rounded-full bg-emerald-400"
                          : "h-2 w-2 rounded-full bg-amber-400"
                      }
                      aria-hidden="true"
                    />
                    {systemStatus === "ok"
                      ? "Trạng thái hệ thống: Đang hoạt động"
                      : "Trạng thái hệ thống: Chưa kết nối"}
                  </span>
                </li>
              ) : null}
            </ul>
          </div>
        </div>

        <div className="mt-10 flex flex-col items-start justify-between gap-3 border-t border-white/15 pt-5 text-xs text-white/65 sm:flex-row sm:items-center">
          <p>© 2026 LearnChemix · Múi giờ chuẩn {systemTimezone}.</p>
          <p>Tiếng Việt · Chương trình GDPT 2018 (THCS &amp; THPT · Lớp 8–12).</p>
        </div>
      </div>
    </footer>
  );
}
