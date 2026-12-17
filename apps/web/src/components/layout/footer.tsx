import * as React from "react";
import Link from "next/link";
import { Beaker, ShieldCheck } from "lucide-react";

export function CompactFooter() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto flex min-h-[64px] w-full max-w-[1200px] flex-col items-start justify-between gap-3 px-4 py-4 text-xs text-[var(--text-soft)] sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <p className="font-semibold text-[var(--text-ink)]">
          © 2026 LearnChemix · Hóa học THCS &amp; THPT (Lớp 8–12)
        </p>
        <div className="flex flex-wrap items-center gap-4">
          <Link
            href="/design-system"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Design System
          </Link>
          <Link
            href="/design-system#states"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            An toàn học sinh
          </Link>
          <Link
            href="/design-system#safe-ad"
            className="font-semibold hover:text-[var(--brand-periwinkle)]"
          >
            Chính sách quảng cáo
          </Link>
        </div>
      </div>
    </footer>
  );
}

export function FullFooter() {
  return (
    <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)]">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-10 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]">
                <Beaker className="h-5 w-5" aria-hidden="true" />
              </span>
              <span className="text-base font-extrabold text-[var(--text-ink)]">
                LearnChemix Web
              </span>
            </div>
            <p className="text-sm leading-relaxed text-[var(--text-soft)]">
              Nền tảng học Hóa học lớp 8–12 chuẩn chương trình GDPT 2018 với lý
              thuyết trực quan, thí nghiệm 2D an toàn và trò chơi mô phỏng.
            </p>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[var(--text-ink)]">
              Học tập (Lớp 8–12)
            </h3>
            <ul className="space-y-2 text-sm text-[var(--text-soft)]">
              <li>Thư viện bài học &amp; Video YouTube</li>
              <li>Thí nghiệm mô phỏng 2D an toàn</li>
              <li>Trò chơi kéo-thả &amp; Bộ Quiz</li>
              <li>Bảng xếp hạng &amp; Nhóm học tập</li>
            </ul>
          </div>

          <div className="space-y-2.5">
            <h3 className="text-sm font-extrabold text-[var(--text-ink)]">
              Giáo viên &amp; Gói học
            </h3>
            <ul className="space-y-2 text-sm text-[var(--text-soft)]">
              <li>Không gian Giáo viên đã xác minh</li>
              <li>Học sinh Premium (49.000đ/tháng)</li>
              <li>Giáo viên Pro (79.000đ/tháng)</li>
              <li>Tiết kiệm 10% khi đăng ký theo năm</li>
            </ul>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-[var(--border-warm)] bg-[var(--tint-mint)]/45 p-4">
            <div className="flex items-center gap-2 text-sm font-extrabold text-[var(--text-ink)]">
              <ShieldCheck
                className="h-4 w-4 text-[var(--state-leaf)]"
                aria-hidden="true"
              />
              Cam kết an toàn học sinh
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-soft)]">
              Thu thập dữ liệu tối thiểu, không quảng cáo trong giờ học/chơi/thi,
              khóa cứng Trợ lý AI khi đang làm bài và yêu cầu xác nhận phụ huynh
              với giao dịch của học sinh dưới 16 tuổi.
            </p>
          </div>
        </div>

        <div className="mt-8 flex flex-col items-start justify-between gap-3 border-t border-[var(--border-subtle)] pt-5 text-xs text-[var(--text-soft)] sm:flex-row sm:items-center">
          <p>© 2026 LearnChemix · Múi giờ chuẩn Asia/Ho_Chi_Minh.</p>
          <p>Danh pháp Hóa học tuân thủ Chương trình GDPT 2018.</p>
        </div>
      </div>
    </footer>
  );
}
