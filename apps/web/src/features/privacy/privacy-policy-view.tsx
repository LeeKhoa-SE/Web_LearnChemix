import * as React from "react";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { CURRENT_PARENTAL_POLICY_VERSION } from "@learnchemix/shared-validation";
import { Alert, Badge, Card, CardContent } from "@learnchemix/ui";

const POLICY_SECTIONS = [
  { id: "minimal-data", label: "1. Nguyên tắc thu thập dữ liệu tối thiểu" },
  { id: "minors", label: "2. Bảo vệ học sinh <16t & Đồng ý phụ huynh" },
  { id: "ai-game", label: "3. Minh bạch Trợ lý AI & Công bằng trò chơi" },
  { id: "ads", label: "4. Tiêu chuẩn quảng cáo giáo dục an toàn" },
  { id: "data-rights", label: "5. Quyền xem, xuất & xóa dữ liệu cá nhân" },
  { id: "terms", label: "6. Điều khoản sử dụng & Liên hệ bảo mật" },
] as const;

/**
 * W27 — Chính sách quyền riêng tư, Điều khoản & An toàn học sinh.
 * Có thông báo TODO(chủ dự án) rà soát pháp lý trước khi mở công khai (QD-08).
 * 0 quảng cáo.
 */
export function PrivacyPolicyView() {
  return (
    <div className="space-y-8">
      <section className="bg-[var(--brand-periwinkle)] px-4 py-12 text-white sm:px-6 lg:px-8">
        <div className="mx-auto w-full max-w-[1200px]">
          <Badge variant="sun" className="mb-4">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            PHÁP LÝ &amp; BẢO VỆ HỌC SINH · PHIÊN BẢN{" "}
            {CURRENT_PARENTAL_POLICY_VERSION}
          </Badge>
          <h1 className="max-w-[780px] text-3xl font-extrabold tracking-tight sm:text-4xl">
            Chính sách quyền riêng tư, Điều khoản &amp; An toàn học sinh
          </h1>
          <p className="mt-3 max-w-[680px] text-sm leading-relaxed text-white/85 sm:text-base">
            LearnChemix cam kết thu thập dữ liệu tối thiểu, minh bạch với phụ
            huynh và bảo vệ môi trường học Hóa học trực tuyến an toàn cho học
            sinh THCS–THPT (Lớp 8–12).
          </p>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1200px] space-y-6 px-4 pb-12 sm:px-6 lg:px-8">
        <Alert
          variant="warning"
          title="Lưu ý phiên bản dự thảo trước mở công khai (QD-08)"
        >
          {/* TODO(chủ dự án): Luật sư rà soát chính thức văn bản pháp lý theo Luật BVDLCN 91/2025/QH15, NĐ 356/2025/NĐ-CP, Luật ANM 2025 và NĐ 147/2024/NĐ-CP trước khi phát hành công khai. */}
          Văn bản này phản ánh đúng các cơ chế kỹ thuật đang thực thi trên
          LearnChemix và đang ở giai đoạn rà soát pháp lý chính thức trước khi
          mở đăng ký công khai rộng rãi.
        </Alert>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Cột trái: Mục lục sticky (desktop) / danh sách neo gọn (mobile) */}
          <aside className="lg:col-span-4" aria-label="Mục lục chính sách">
            <Card className="lg:sticky lg:top-24">
              <CardContent className="space-y-2 pt-5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-[var(--text-soft)]">
                  Mục lục chính sách
                </p>
                <nav className="flex flex-col gap-1">
                  {POLICY_SECTIONS.map((sec, idx) => (
                    <a
                      key={sec.id}
                      href={`#${sec.id}`}
                      className={
                        idx === 0
                          ? "flex min-h-[44px] items-center rounded-xl bg-[var(--tint-periwinkle)] px-3 py-2 text-xs font-bold text-[var(--brand-periwinkle)]"
                          : "flex min-h-[44px] items-center rounded-xl px-3 py-2 text-xs font-semibold text-[var(--text-soft)] hover:bg-[var(--bg-canvas)] hover:text-[var(--text-ink)]"
                      }
                    >
                      {sec.label}
                    </a>
                  ))}
                </nav>
              </CardContent>
            </Card>
          </aside>

          {/* Cột phải: 6 thẻ nội dung chính sách */}
          <div className="space-y-5 lg:col-span-8">
            <Card id="minimal-data">
              <CardContent className="space-y-2.5 pt-6">
                <h2 className="text-lg font-extrabold text-[var(--brand-periwinkle)]">
                  1. Nguyên tắc thu thập dữ liệu tối thiểu
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-ink)]">
                  LearnChemix chỉ lưu trữ những thông tin tối thiểu cần thiết để
                  vận hành việc học: tên hiển thị, khối lớp (Lớp 8–12), ngày
                  sinh (để xác định quy tắc bảo vệ học sinh dưới 16 tuổi), email
                  xác thực và lịch sử học tập/điểm XP.
                </p>
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">
                  Chúng tôi <strong>không thu thập</strong> địa chỉ nhà, vị trí
                  GPS, danh bạ hay yêu cầu ảnh chân dung. Trên Bảng xếp hạng
                  toàn server chỉ hiển thị tên hiển thị, khối lớp, chuỗi ngày và
                  XP — không bao giờ công khai email hay tên lớp cụ thể.
                </p>
              </CardContent>
            </Card>

            <Card id="minors">
              <CardContent className="space-y-2.5 pt-6">
                <h2 className="text-lg font-extrabold text-[var(--brand-periwinkle)]">
                  2. Bảo vệ học sinh dưới 16 tuổi &amp; Đồng ý của phụ huynh
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-ink)]">
                  Theo quy tắc hệ thống (QD-08), học sinh dưới 16 tuổi cần xác
                  nhận đồng ý của phụ huynh hoặc người giám hộ thông qua liên
                  kết xác thực email một lần trước khi phát sinh bất kỳ giao
                  dịch mua gói trả phí hay gia hạn nào. Phụ huynh có quyền rút
                  lại đồng ý bất cứ lúc nào ngay trong trang Tài khoản.
                </p>
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">
                  LearnChemix không có tin nhắn riêng 1-1 giữa người dùng. Hệ
                  thống không bao giờ cung cấp hướng dẫn điều chế chất nổ, khí
                  độc, ma túy hay thí nghiệm nguy hiểm tại nhà; mọi thí nghiệm
                  có rủi ro đều bắt buộc gắn cảnh báo an toàn trước khi xuất
                  bản.
                </p>
              </CardContent>
            </Card>

            <Card id="ai-game">
              <CardContent className="space-y-2.5 pt-6">
                <h2 className="text-lg font-extrabold text-[var(--brand-periwinkle)]">
                  3. Minh bạch Trợ lý Hóa học AI &amp; Công bằng trò chơi
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-ink)]">
                  Trợ lý Hóa học AI ưu tiên trích nguồn từ học liệu Hóa học đã
                  được kiểm duyệt (RAG), tuân thủ danh pháp IUPAC tiếng Anh theo
                  Chương trình GDPT 2018 và áp dụng bộ lọc an toàn học sinh (hỗ
                  trợ kết nối ngay Tổng đài Quốc gia Bảo vệ Trẻ em{" "}
                  <strong>111</strong> khi phát hiện dấu hiệu khủng hoảng).
                </p>
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">
                  Để đảm bảo công bằng (QD-07), API Trợ lý AI tự động khóa tuyệt
                  đối khi bạn đang có phiên trò chơi hoặc bài kiểm tra đang mở.
                  Email, tên thật hay trường lớp của học sinh{" "}
                  <strong>không bao giờ</strong> được gửi sang mô hình ngôn ngữ
                  lớn (LLM) hay công cụ quảng cáo.
                </p>
              </CardContent>
            </Card>

            <Card id="ads">
              <CardContent className="space-y-2.5 pt-6">
                <h2 className="text-lg font-extrabold text-[var(--brand-periwinkle)]">
                  4. Tiêu chuẩn quảng cáo giáo dục an toàn lứa tuổi
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-ink)]">
                  Theo quy tắc 3 vị trí cố định (QD-23), khu vực tài trợ giáo
                  dục an toàn chỉ được phép xuất hiện ở cuối danh mục (Thư viện
                  bài học, Thư viện thí nghiệm, Sảnh trò chơi) với nội dung phù
                  hợp lứa tuổi và liên kết HTTPS đã kiểm duyệt.
                </p>
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">
                  <strong>Tuyệt đối không hiển thị quảng cáo</strong> bên trong
                  bài học, thí nghiệm chi tiết, phòng chơi game, bài Quiz, Bảng
                  xếp hạng hay Trợ lý AI; không dùng quảng cáo cá nhân hóa theo
                  dõi hành vi trẻ em và không bật popup che nội dung học.
                </p>
              </CardContent>
            </Card>

            {/* Hộp nổi bật màu xanh bạc hà giống Figma W27 Mục 5 */}
            <div
              id="data-rights"
              className="rounded-2xl border border-[var(--brand-mint)]/35 bg-[var(--tint-mint)]/75 p-6 shadow-[var(--shadow-card)]"
            >
              <h2 className="text-lg font-extrabold text-[var(--text-ink)]">
                5. Quyền kiểm soát, xuất &amp; xóa dữ liệu của học sinh và phụ
                huynh
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-ink)]/90">
                Bạn và phụ huynh có toàn quyền xem hồ sơ đã lưu, tải bản sao dữ
                liệu học tập ở định dạng JSON hoặc gửi yêu cầu xóa &amp; ẩn danh
                hóa tài khoản bất cứ lúc nào ngay trong trang Cài đặt tài khoản.
                Khi xóa tài khoản, toàn bộ thông tin định danh và lịch sử trò
                chuyện AI sẽ bị xóa/ẩn danh hóa ngay lập tức và gỡ khỏi bảng xếp
                hạng.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href="/account#privacy"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white shadow-xs hover:opacity-95"
                >
                  Quản lý quyền riêng tư tài khoản →
                </Link>
                <Link
                  href="/help#contact-form"
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-canvas)]"
                >
                  Gửi yêu cầu cho đội ngũ hỗ trợ
                </Link>
              </div>
            </div>

            <Card id="terms">
              <CardContent className="space-y-2.5 pt-6">
                <h2 className="text-lg font-extrabold text-[var(--brand-periwinkle)]">
                  6. Điều khoản sử dụng &amp; Liên hệ đội ngũ bảo mật
                </h2>
                <p className="text-sm leading-relaxed text-[var(--text-ink)]">
                  Người dùng cam kết sử dụng LearnChemix đúng mục đích học tập,
                  tôn trọng quy tắc công bằng khi chơi mô phỏng và không cố gắng
                  can thiệp hệ thống hoặc khai thác trái phép dữ liệu của người
                  khác. Giáo viên chỉ được mở quyền lớp học sau khi hoàn tất
                  xác minh danh tính (`VERIFIED`, QD-14).
                </p>
                <p className="text-sm leading-relaxed text-[var(--text-soft)]">
                  Mọi thắc mắc về bảo mật, quyền riêng tư hoặc yêu cầu từ phụ
                  huynh xin gửi trực tiếp qua{" "}
                  <Link
                    href="/help#contact-form"
                    className="font-bold text-[var(--brand-periwinkle)] underline"
                  >
                    biểu mẫu Trung tâm trợ giúp
                  </Link>
                  . Trong trường hợp khẩn cấp liên quan đến trẻ em, gọi{" "}
                  <strong className="text-[var(--text-ink)]">
                    Tổng đài 111
                  </strong>{" "}
                  (miễn phí, 24/7).
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
