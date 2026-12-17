"use client";

import * as React from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  FlaskConical,
  Lock,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import {
  ALLOWED_AD_SLOTS,
  Alert,
  Avatar,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  DataTable,
  Drawer,
  EmptyState,
  ErrorState,
  ForbiddenState,
  FormField,
  Input,
  LEARNCHEMIX_TOKENS,
  LoadingState,
  LockedState,
  ProgressBar,
  SafeAdBanner,
  Select,
  Tabs,
  Textarea,
  type AllowedAdSlot,
  type DataTableColumn,
} from "@learnchemix/ui";
import {
  ADMIN_ROLE_LABELS,
  AdminShell,
  PortalNavbar,
  type AdminRole,
  type PortalMode,
} from "@/components/layout";

interface SampleLessonRow {
  id: string;
  title: string;
  grade: string;
  nomenclatureNote: string;
  status: "PUBLISHED" | "DRAFT";
}

const SAMPLE_ROWS: readonly SampleLessonRow[] = [
  {
    id: "les-1",
    title: "Điều chế khí oxygen từ hydrogen peroxide",
    grade: "Lớp 8",
    nomenclatureNote: "2H₂O₂ —(MnO₂)→ 2H₂O + O₂ ↑",
    status: "PUBLISHED",
  },
  {
    id: "les-2",
    title: "Liên kết ion trong sodium chloride",
    grade: "Lớp 10",
    nomenclatureNote: "Na⁺ + Cl⁻ → NaCl",
    status: "PUBLISHED",
  },
  {
    id: "les-3",
    title: "Phản ứng kim loại với hydrochloric acid",
    grade: "Lớp 9",
    nomenclatureNote: "Fe + 2HCl → FeCl₂ + H₂ ↑",
    status: "DRAFT",
  },
];

const TABLE_COLUMNS: readonly DataTableColumn<SampleLessonRow>[] = [
  {
    key: "title",
    header: "Bài học (Chuẩn GDPT 2018)",
    cell: (row) => <span className="font-semibold">{row.title}</span>,
  },
  {
    key: "grade",
    header: "Khối lớp",
    cell: (row) => <Badge variant="periwinkle">{row.grade}</Badge>,
  },
  {
    key: "equation",
    header: "Phương trình minh họa",
    cell: (row) => <code className="font-mono text-xs">{row.nomenclatureNote}</code>,
  },
  {
    key: "status",
    header: "Trạng thái",
    align: "right",
    cell: (row) =>
      row.status === "PUBLISHED" ? (
        <Badge variant="mint">Đã xuất bản</Badge>
      ) : (
        <Badge variant="sun">Bản nháp</Badge>
      ),
  },
];

const COLOR_SWATCHES = [
  { name: "brand/periwinkle", hex: LEARNCHEMIX_TOKENS.colors.brandPeriwinkle },
  { name: "brand/coral", hex: LEARNCHEMIX_TOKENS.colors.brandCoral },
  { name: "brand/mint", hex: LEARNCHEMIX_TOKENS.colors.brandMint },
  { name: "web/bg-canvas", hex: LEARNCHEMIX_TOKENS.colors.bgCanvas },
  { name: "web/surface", hex: LEARNCHEMIX_TOKENS.colors.bgSurface },
  { name: "text/ink", hex: LEARNCHEMIX_TOKENS.colors.textInk },
  { name: "text/soft", hex: LEARNCHEMIX_TOKENS.colors.textSoft },
  { name: "web/border", hex: LEARNCHEMIX_TOKENS.colors.borderSubtle },
  { name: "border/warm", hex: LEARNCHEMIX_TOKENS.colors.borderWarm },
  { name: "state/leaf", hex: LEARNCHEMIX_TOKENS.colors.stateLeaf },
  { name: "state/sun", hex: LEARNCHEMIX_TOKENS.colors.stateSun },
  { name: "tint/periwinkle", hex: LEARNCHEMIX_TOKENS.colors.tintPeriwinkle },
  { name: "tint/mint", hex: LEARNCHEMIX_TOKENS.colors.tintMint },
  { name: "tint/butter", hex: LEARNCHEMIX_TOKENS.colors.tintButter },
  { name: "tint/peach", hex: LEARNCHEMIX_TOKENS.colors.tintPeach },
  { name: "state/danger", hex: LEARNCHEMIX_TOKENS.colors.stateDanger },
  { name: "tint/danger", hex: LEARNCHEMIX_TOKENS.colors.tintDanger },
] as const;

const ADMIN_ROLES: readonly AdminRole[] = [
  "SUPER_ADMIN",
  "CONTENT_EDITOR",
  "SUPPORT_AGENT",
  "ANALYST",
];

export function DesignSystemShowcase() {
  const [portalMode, setPortalMode] = React.useState<PortalMode>("student");
  const [aiLocked, setAiLocked] = React.useState(true);
  const [adminRole, setAdminRole] = React.useState<AdminRole>("SUPER_ADMIN");
  const [activeAdminMenu, setActiveAdminMenu] = React.useState("analytics");
  const [selectedAdSlot, setSelectedAdSlot] = React.useState<AllowedAdSlot>(
    ALLOWED_AD_SLOTS[0],
  );
  const [isPremiumPreview, setIsPremiumPreview] = React.useState(false);
  const [retryCount, setRetryCount] = React.useState(0);
  const [drawerOpen, setDrawerOpen] = React.useState(false);

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8">
      <section className="flex flex-col gap-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 shadow-[var(--shadow-card)] sm:p-8">
        <div className="flex flex-wrap items-center gap-2">
          <Badge variant="periwinkle">LÁT CẮT 0.2 · DESIGN SYSTEM</Badge>
          <Badge variant="mint">Figma WebUI 99:648</Badge>
          <Badge variant="neutral">Responsive 360px → 1440px+</Badge>
        </div>
        <h1 className="text-3xl font-extrabold leading-tight text-[var(--text-ink)] sm:text-4xl">
          LearnChemix Web Design System &amp; Component Nền
        </h1>
        <p className="max-w-3xl text-base leading-relaxed text-[var(--text-soft)]">
          Toàn bộ token màu, typography (Baloo 2 + Nunito), component dùng chung
          trong <code className="font-mono">packages/ui</code> và 8 Layout Shell
          chuẩn Web được đồng bộ từ trang Figma <code className="font-mono">WebUI</code>{" "}
          (40 màn + 2 màn bổ sung <code className="font-mono">QD-18</code>).
        </p>
      </section>

      <section aria-labelledby="section-colors" className="space-y-4">
        <div>
          <h2
            id="section-colors"
            className="text-2xl font-extrabold text-[var(--text-ink)]"
          >
            1. Bảng màu thương hiệu &amp; trạng thái
          </h2>
          <p className="text-sm text-[var(--text-soft)]">
            15 biến màu gốc từ Figma kèm 2 biến ngữ nghĩa báo lỗi.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5 lg:grid-cols-6">
          {COLOR_SWATCHES.map((swatch) => (
            <div
              key={swatch.name}
              className="flex flex-col overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
            >
              <div
                className="h-14 w-full border-b border-[var(--border-subtle)]"
                style={{ backgroundColor: swatch.hex }}
              />
              <div className="p-2.5">
                <p className="truncate text-xs font-bold text-[var(--text-ink)]">
                  {swatch.name}
                </p>
                <p className="font-mono text-[11px] text-[var(--text-soft)]">
                  {swatch.hex}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section
        id="pricing-tokens"
        aria-labelledby="section-primitives"
        className="space-y-4"
      >
        <div>
          <h2
            id="section-primitives"
            className="text-2xl font-extrabold text-[var(--text-ink)]"
          >
            2. Nút bấm, Nhãn, Biểu mẫu &amp; Tiến độ
          </h2>
          <p className="text-sm text-[var(--text-soft)]">
            Mọi nút bấm và ô nhập đạt vùng chạm tối thiểu 44px theo chuẩn{" "}
            <code className="font-mono">QD-10</code>.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Button &amp; Badge</CardTitle>
              <CardDescription>
                Biến thể hành động chính, phụ, giáo viên, cảnh báo và trạng thái
                đang xử lý.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap gap-2.5">
                <Button variant="primary">Bắt đầu học</Button>
                <Button variant="secondary">Xem chi tiết</Button>
                <Button variant="mint">Chế độ Giáo viên</Button>
                <Button variant="coral">Thử thách nhanh</Button>
                <Button variant="ghost">Hủy bỏ</Button>
                <Button variant="danger">Xóa bản nháp</Button>
                <Button isLoading loadingText="Đang lưu...">
                  Lưu bài
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                <Badge variant="periwinkle">Lớp 10 · GDPT 2018</Badge>
                <Badge variant="mint">Đã hoàn thành</Badge>
                <Badge variant="sun">HS Premium · 49.000đ</Badge>
                <Badge variant="coral">Chuỗi 6 ngày</Badge>
                <Badge variant="danger">Cần kiểm duyệt</Badge>
                <Badge variant="neutral">Bản nháp</Badge>
              </div>

              <div className="space-y-3 pt-1">
                <ProgressBar
                  value={4}
                  max={5}
                  label="Tiến độ tuần này (4 / 5 ngày)"
                  tone="periwinkle"
                  showValue
                />
                <ProgressBar
                  value={2}
                  max={3}
                  label="Hạn mức Quiz ngẫu nhiên gói Miễn phí (2 / 3 tuần)"
                  tone="sun"
                  showValue
                />
              </div>
            </CardContent>
            <CardFooter>
              <Button
                variant="secondary"
                onClick={() => setDrawerOpen(true)}
              >
                Mở hộp thoại / Drawer mẫu
              </Button>
              <Avatar displayName="Lê Minh Anh" size="md" tone="periwinkle" />
              <Avatar displayName="Nguyễn Lan Anh" size="md" tone="mint" />
            </CardFooter>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>FormField, Input, Select &amp; Alert</CardTitle>
              <CardDescription>
                Hỗ trợ mô tả gợi ý, báo lỗi truy cập (ARIA) và cảnh báo an toàn.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <FormField
                id="demo-display-name"
                label="Tên hiển thị (hiện trên Bảng xếp hạng)"
                required
                hint="Chỉ dùng tên hiển thị, không hiển thị email hay tên lớp cụ thể (QD-24)."
              >
                <Input
                  id="demo-display-name"
                  defaultValue="Lê Minh Anh"
                  placeholder="Nhập tên hiển thị..."
                />
              </FormField>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField id="demo-grade" label="Khối lớp (8–12)" required>
                  <Select id="demo-grade" defaultValue="GRADE_10">
                    <option value="GRADE_8">Lớp 8 (THCS)</option>
                    <option value="GRADE_9">Lớp 9 (THCS)</option>
                    <option value="GRADE_10">Lớp 10 (THPT)</option>
                    <option value="GRADE_11">Lớp 11 (THPT)</option>
                    <option value="GRADE_12">Lớp 12 (THPT)</option>
                  </Select>
                </FormField>

                <FormField
                  id="demo-invite-code"
                  label="Mã mời nhóm học"
                  error="Mã mời không hợp lệ hoặc đã bị chủ nhóm thu hồi."
                >
                  <Input
                    id="demo-invite-code"
                    hasError
                    defaultValue="INVALID-00"
                  />
                </FormField>
              </div>

              <FormField id="demo-note" label="Ghi chú thí nghiệm">
                <Textarea
                  id="demo-note"
                  placeholder="Mô tả hiện tượng quan sát được (màu sắc, kết tủa, bọt khí)..."
                />
              </FormField>

              <Alert
                variant="warning"
                title="Cảnh báo an toàn thí nghiệm"
                icon={<AlertTriangle className="h-4 w-4 text-[#9A6300]" aria-hidden="true" />}
              >
                Không tự ý thực hiện thí nghiệm với hóa chất mạnh tại nhà khi
                chưa có giáo viên hướng dẫn.
              </Alert>
            </CardContent>
          </Card>
        </div>
      </section>

      <section aria-labelledby="section-tabs-table" className="space-y-4">
        <div>
          <h2
            id="section-tabs-table"
            className="text-2xl font-extrabold text-[var(--text-ink)]"
          >
            3. Tabs &amp; DataTable responsive
          </h2>
          <p className="text-sm text-[var(--text-soft)]">
            Bảng cuộn ngang mượt bên trong khung card, không gây tràn ngang ở
            màn hình 360px.
          </p>
        </div>

        <Tabs
          ariaLabel="Chế độ xem học liệu mẫu"
          items={[
            {
              id: "lessons",
              label: "Danh sách bài học",
              badge: SAMPLE_ROWS.length,
              content: (
                <DataTable
                  caption="Bảng bài học Hóa học chuẩn GDPT 2018"
                  columns={TABLE_COLUMNS}
                  rows={SAMPLE_ROWS}
                  rowKey={(row) => row.id}
                />
              ),
            },
            {
              id: "empty-tab",
              label: "Bộ lọc rỗng",
              badge: 0,
              content: (
                <DataTable
                  caption="Bảng học liệu rỗng"
                  columns={TABLE_COLUMNS}
                  rows={[]}
                  rowKey={(row) => row.id}
                  emptyState={
                    <EmptyState
                      title="Không tìm thấy học liệu phù hợp"
                      description="Hãy thử đổi bộ lọc khối lớp (8–12) hoặc xóa từ khóa tìm kiếm."
                      icon={<BookOpen className="h-6 w-6" aria-hidden="true" />}
                    />
                  }
                />
              ),
            },
          ]}
        />
      </section>

      <section id="states" aria-labelledby="section-states" className="space-y-4">
        <div>
          <h2
            id="section-states"
            className="text-2xl font-extrabold text-[var(--text-ink)]"
          >
            4. Trạng thái bắt buộc (Loading · Empty · Error · Forbidden · Locked)
          </h2>
          <p className="text-sm text-[var(--text-soft)]">
            Mọi màn hình nghiệp vụ đều sử dụng cùng bộ trạng thái chuẩn hóa này.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <LoadingState
            title="Đang tải bài học Hóa học..."
            description="Đang đồng bộ tiến độ và tài liệu từ máy chủ."
          />

          <EmptyState
            title="Bạn chưa tham gia nhóm học nào"
            description="Nhập mã mời riêng tư của giáo viên hoặc tạo nhóm học mới để cùng ôn tập."
            icon={<FlaskConical className="h-6 w-6" aria-hidden="true" />}
            action={<Button variant="primary">Tham gia bằng mã mời</Button>}
          />

          <ErrorState
            title="Mất kết nối tới máy chủ"
            description={`Không thể tải danh sách bài tập lúc này. Số lần thử lại: ${retryCount}.`}
            icon={<AlertTriangle className="h-6 w-6" aria-hidden="true" />}
            onRetry={() => setRetryCount((count) => count + 1)}
          />

          <ForbiddenState
            title="Khu vực dành riêng cho Giáo viên đã xác minh"
            description="Tài khoản Giáo viên ở trạng thái PENDING chưa thể tạo lớp hoặc xem bảng điểm học sinh (QD-14)."
            icon={<ShieldAlert className="h-6 w-6" aria-hidden="true" />}
            action={<Button variant="secondary">Xem trạng thái xác minh</Button>}
          />
        </div>

        <LockedState
          reasonLabel="KHÓA TỰ ĐỘNG KHI ĐANG CHƠI / LÀM QUIZ"
          title="Trợ lý Hóa học AI tạm thời bị khóa"
          description="Hệ thống phát hiện bạn đang có phiên trò chơi hoặc bài Quiz chưa nộp. Hoàn thành hoặc thoát phiên hiện tại để mở khóa Trợ lý AI (Bất biến 3 · QD-06 · QD-07)."
          icon={<Lock className="h-6 w-6" aria-hidden="true" />}
          action={<Button variant="primary">Quay lại bài đang làm</Button>}
        />
      </section>

      <section
        id="safe-ad"
        aria-labelledby="section-safe-ad"
        className="space-y-4"
      >
        <div className="flex flex-col gap-3">
          <div>
            <h2
              id="section-safe-ad"
              className="text-2xl font-extrabold text-[var(--text-ink)]"
            >
              5. SafeAdBanner — Đúng 3 vị trí được phép (QD-23)
            </h2>
            <p className="text-sm text-[var(--text-soft)]">
              Khóa kiểu TypeScript đúng 3 slot thư viện; tự ẩn với người dùng
              Premium và tuyệt đối không đặt trong bài học/game/quiz.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {ALLOWED_AD_SLOTS.map((slot) => (
              <Button
                key={slot}
                size="sm"
                variant={selectedAdSlot === slot ? "primary" : "secondary"}
                onClick={() => setSelectedAdSlot(slot)}
              >
                {slot}
              </Button>
            ))}
            <Button
              size="sm"
              variant={isPremiumPreview ? "mint" : "secondary"}
              onClick={() => setIsPremiumPreview((prev) => !prev)}
            >
              {isPremiumPreview ? "Đang xem: Premium (Ẩn QC)" : "Đang xem: Free"}
            </Button>
          </div>
        </div>

        <SafeAdBanner
          slot={selectedAdSlot}
          sponsorName="Nhà xuất bản Giáo dục đối tác"
          headline="Bộ sách bài tập Hóa học lớp 8–12 chuẩn Chương trình GDPT 2018"
          description="Nội dung tài trợ đã kiểm duyệt an toàn lứa tuổi — không thu thập dữ liệu hành vi học sinh."
          ctaLabel="Xem giới thiệu"
          href="https://example.com"
          isPremiumUser={isPremiumPreview}
        />

        {isPremiumPreview ? (
          <Alert
            variant="success"
            icon={<CheckCircle2 className="h-4 w-4 text-[var(--state-leaf)]" aria-hidden="true" />}
          >
            Tài khoản Premium không hiển thị banner quảng cáo tại cả 3 vị trí
            thư viện.
          </Alert>
        ) : null}
      </section>

      <section aria-labelledby="section-shells" className="space-y-6">
        <div>
          <h2
            id="section-shells"
            className="text-2xl font-extrabold text-[var(--text-ink)]"
          >
            6. Layout Shells chuẩn Web (PortalNavbar &amp; AdminShell)
          </h2>
          <p className="text-sm text-[var(--text-soft)]">
            Hỗ trợ chuyển chế độ Học sinh / Giáo viên và lọc menu Admin theo 4
            vai trò RBAC (QD-04).
          </p>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant={portalMode === "student" ? "primary" : "secondary"}
              onClick={() => setPortalMode("student")}
            >
              PortalNavbar · Học sinh
            </Button>
            <Button
              size="sm"
              variant={portalMode === "teacher" ? "mint" : "secondary"}
              onClick={() => setPortalMode("teacher")}
            >
              PortalNavbar · Giáo viên
            </Button>
            {portalMode === "student" ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() => setAiLocked((prev) => !prev)}
              >
                {aiLocked ? "Trạng thái AI: Đang khóa" : "Trạng thái AI: Sẵn sàng"}
              </Button>
            ) : null}
          </div>

          <PortalNavbar
            mode={portalMode}
            displayName={
              portalMode === "teacher" ? "Cô Nguyễn Lan Anh" : "Lê Minh Anh"
            }
            aiLocked={aiLocked}
            onTogglePreviewStudent={() => setPortalMode("student")}
          />
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            {ADMIN_ROLES.map((role) => (
              <Button
                key={role}
                size="sm"
                variant={adminRole === role ? "primary" : "secondary"}
                onClick={() => {
                  setAdminRole(role);
                  setActiveAdminMenu(
                    role === "CONTENT_EDITOR"
                      ? "content"
                      : role === "SUPPORT_AGENT"
                        ? "reports"
                        : "analytics",
                  );
                }}
              >
                {ADMIN_ROLE_LABELS[role]}
              </Button>
            ))}
          </div>

          <AdminShell
            role={adminRole}
            displayName="Trần Quản Trị"
            title="Bảng điều khiển quản trị (RBAC + 2FA)"
            activeId={activeAdminMenu}
            onSelectItem={setActiveAdminMenu}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Vai trò đang kiểm tra</CardTitle>
                  <CardDescription>
                    Menu bên trái tự lọc theo quyền tối thiểu (Least Privilege)
                    của <strong className="text-[var(--text-ink)]">{adminRole}</strong>.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Badge variant="periwinkle">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Mục đang chọn: {activeAdminMenu}
                  </Badge>
                </CardContent>
              </Card>

              <Card warmBorder>
                <CardHeader>
                  <CardTitle>Lưu ý bảo mật Admin</CardTitle>
                  <CardDescription>
                    Ẩn mục trên giao diện chỉ để tiện thao tác — backend NestJS
                    bắt buộc kiểm <code className="font-mono">RolesGuard</code> +
                    2FA + <code className="font-mono">admin_audit_logs</code>{" "}
                    (Bất biến 5 · QD-04).
                  </CardDescription>
                </CardHeader>
              </Card>
            </div>
          </AdminShell>
        </div>
      </section>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title="Hộp thoại chuẩn LearnChemix"
        side="center"
      >
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-[var(--text-soft)]">
            Hộp thoại hỗ trợ đóng bằng phím <kbd className="rounded border px-1.5 py-0.5 text-xs">ESC</kbd>,
            chạm nền mờ hoặc nút đóng tối thiểu 44×44px, tương thích từ màn hình
            mobile 360px đến desktop 1440px.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setDrawerOpen(false)}>
              Đóng lại
            </Button>
          </div>
        </div>
      </Drawer>
    </div>
  );
}
