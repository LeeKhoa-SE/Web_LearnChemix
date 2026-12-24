"use client";

import * as React from "react";
import Link from "next/link";
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Gamepad2,
  HelpCircle,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  UserCheck,
} from "lucide-react";
import type {
  SupportTicketDetailDto,
  SupportTicketStatus,
  SupportTicketSummaryDto,
} from "@learnchemix/api-contracts";
import {
  SUPPORT_CONTACT_CATEGORIES,
  type SupportContactCategory,
} from "@learnchemix/shared-validation";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  EmptyState,
  FormField,
  Input,
  Select,
  Textarea,
} from "@learnchemix/ui";
import {
  createSupportTicket,
  fetchMySupportTicketDetail,
  fetchMySupportTickets,
  replyMySupportTicket,
} from "@/lib/api-client/support-moderation";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

interface FaqItem {
  id: string;
  category: "ACCOUNT" | "LESSON" | "GAME" | "SAFETY";
  question: string;
  answer: string;
}

const FAQ_CATEGORIES = [
  {
    id: "ACCOUNT" as const,
    code: "A",
    title: "Tài khoản & Đăng nhập",
    description: "Mật khẩu, hồ sơ học sinh và xác nhận phụ huynh",
    tint: "bg-[var(--tint-periwinkle)] text-[var(--brand-periwinkle)]",
    icon: UserCheck,
  },
  {
    id: "LESSON" as const,
    code: "H",
    title: "Bài học & Tiến độ",
    description: "Tài liệu lý thuyết, video YouTube và điểm XP",
    tint: "bg-[var(--tint-mint)] text-[var(--brand-mint)]",
    icon: BookOpen,
  },
  {
    id: "GAME" as const,
    code: "G",
    title: "Trò chơi & Xếp hạng",
    description: "Luật mô phỏng 2D, cách tính sao và khóa AI khi chơi",
    tint: "bg-[var(--tint-peach)] text-[var(--brand-coral)]",
    icon: Gamepad2,
  },
  {
    id: "SAFETY" as const,
    code: "N",
    title: "An toàn & Quyền riêng tư",
    description: "Xuất/xóa dữ liệu, Tổng đài 111 và bảo vệ học sinh <16t",
    tint: "bg-[var(--tint-butter)] text-[#9A6300]",
    icon: ShieldCheck,
  },
] as const;

const FAQ_ITEMS: readonly FaqItem[] = [
  {
    id: "faq-reset-password",
    category: "ACCOUNT",
    question: "Làm sao lấy lại mật khẩu tài khoản học sinh?",
    answer:
      "Mở trang Đăng nhập (/login) và chọn \"Quên mật khẩu\", sau đó nhập email đã đăng ký để nhận liên kết đặt lại mật khẩu dùng một lần. Nếu bạn dưới 16 tuổi và cần hỗ trợ thêm, hãy nhờ phụ huynh liên hệ đội ngũ hỗ trợ qua biểu mẫu bên cạnh.",
  },
  {
    id: "faq-parental-consent",
    category: "ACCOUNT",
    question: "Học sinh dưới 16 tuổi cần xác nhận phụ huynh khi nào?",
    answer:
      "Theo quy định bảo vệ học sinh (QD-08), bạn vẫn có thể tự tạo tài khoản học miễn phí với dữ liệu tối thiểu. Khi nâng cấp gói trả phí hoặc phát sinh giao dịch thanh toán, hệ thống bắt buộc gửi email xác nhận một lần tới phụ huynh/người giám hộ và phụ huynh có thể rút đồng ý bất cứ lúc nào trong trang Tài khoản.",
  },
  {
    id: "faq-xp-leaderboard",
    category: "GAME",
    question: "Điểm XP, số sao trò chơi và bảng xếp hạng được tính như thế nào?",
    answer:
      "Toàn bộ XP đi qua sổ cái bất biến ở máy chủ (không thưởng tốc độ bấm vội — QD-16). Đúng lần 1 nhận 100% XP bước, đúng lần 2 nhận 50%, chơi lại chỉ cộng phần chênh lệch so với kỷ lục tốt nhất. Bảng xếp hạng toàn server chỉ hiển thị tên hiển thị, khối lớp, chuỗi ngày và XP — tuyệt đối không lộ email hay tên lớp cụ thể.",
  },
  {
    id: "faq-ai-locked",
    category: "GAME",
    question: "Vì sao không dùng được Trợ lý AI khi đang chơi trò chơi?",
    answer:
      "Để giữ môi trường học tập và thi đua công bằng (QD-07), Trợ lý Hóa học AI tự động khóa ở tầng máy chủ (ActiveGameGuard) trong suốt thời gian bạn có phiên trò chơi đang mở. Ngay sau khi bạn hoàn thành hoặc bỏ dở phiên chơi, Trợ lý AI sẽ tự động mở khóa lại.",
  },
  {
    id: "faq-lesson-progress",
    category: "LESSON",
    question: "Mỗi bài học được cộng XP bao nhiêu lần?",
    answer:
      "Mỗi bài học đã xuất bản được cộng XP hoàn thành tối đa 1 lần duy nhất sau khi bạn hoàn tất đầy đủ các phần học và câu Thử nhớ nhanh. Bạn vẫn có thể mở đọc lại tài liệu và xem lại video YouTube bất kỳ lúc nào hoàn toàn miễn phí.",
  },
  {
    id: "faq-export-delete",
    category: "SAFETY",
    question: "Tôi muốn tải bản sao hoặc yêu cầu xóa dữ liệu cá nhân?",
    answer:
      "Hãy đăng nhập và mở trang Tài khoản & Quyền riêng tư (/account#privacy). Bạn có thể bấm \"Tải bản sao dữ liệu cá nhân (JSON)\" để xuất toàn bộ hồ sơ học tập của mình hoặc gửi yêu cầu xóa & ẩn danh hóa tài khoản bất cứ lúc nào.",
  },
  {
    id: "faq-child-safety-111",
    category: "SAFETY",
    question: "Nếu gặp nội dung không an toàn hoặc cần hỗ trợ khẩn cấp cho trẻ em thì làm gì?",
    answer:
      "Hãy chọn chủ đề \"Báo cáo nội dung / An toàn học sinh\" ở biểu mẫu bên cạnh để đội ngũ quản trị ưu tiên xử lý. Trong tình huống khẩn cấp liên quan đến an toàn trẻ em, hãy gọi ngay Tổng đài Quốc gia Bảo vệ Trẻ em 111 (miễn phí, 24/7) hoặc 115.",
  },
];

const CONTACT_CATEGORY_LABELS: Record<SupportContactCategory, string> = {
  ACCOUNT: "Tài khoản, Đăng nhập & Xác nhận phụ huynh",
  LESSON_CONTENT: "Bài học, Phương trình & Thí nghiệm 2D",
  GAME_XP: "Trò chơi mô phỏng, Điểm XP & Xếp hạng",
  SAFETY_REPORT: "Báo cáo nội dung / An toàn học sinh",
  PRIVACY_DATA: "Quyền riêng tư, Xuất & Xóa dữ liệu cá nhân",
  OTHER: "Yêu cầu hỗ trợ khác",
};

const TICKET_STATUS_META: Record<
  SupportTicketStatus,
  { label: string; variant: "sun" | "periwinkle" | "mint" | "neutral" }
> = {
  OPEN: { label: "Đang mở", variant: "sun" },
  IN_PROGRESS: { label: "Đang xử lý", variant: "periwinkle" },
  RESOLVED: { label: "Đã giải quyết", variant: "mint" },
  CLOSED: { label: "Đã đóng", variant: "neutral" },
};

/**
 * W14 — Trung tâm trợ giúp & Liên hệ (gửi qua Email ở Lát 1.7 theo ROADMAP.md).
 * 0 quảng cáo, có trạng thái tìm kiếm rỗng, rate limit và không yêu cầu dữ liệu nhạy cảm.
 */
export function HelpCenterView() {
  const [searchQuery, setSearchQuery] = React.useState("");
  const [selectedCategory, setSelectedCategory] = React.useState<
    "ALL" | "ACCOUNT" | "LESSON" | "GAME" | "SAFETY"
  >("ALL");
  const [openFaqId, setOpenFaqId] = React.useState<string | null>(
    FAQ_ITEMS[0]?.id ?? null,
  );

  // Form gửi hỗ trợ qua Email
  const [category, setCategory] =
    React.useState<SupportContactCategory>("ACCOUNT");
  const [replyEmail, setReplyEmail] = React.useState("");
  const [subject, setSubject] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [submitResult, setSubmitResult] = React.useState<{
    ok: boolean;
    title: string;
    text: string;
  } | null>(null);

  const filteredFaqs = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return FAQ_ITEMS.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) {
        return true;
      }
      return (
        item.question.toLowerCase().includes(q) ||
        item.answer.toLowerCase().includes(q)
      );
    });
  }, [searchQuery, selectedCategory]);

  const [myTickets, setMyTickets] = React.useState<SupportTicketSummaryDto[]>(
    [],
  );
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [selectedTicketId, setSelectedTicketId] = React.useState<string | null>(
    null,
  );
  const [selectedTicket, setSelectedTicket] =
    React.useState<SupportTicketDetailDto | null>(null);
  const [loadingTicketDetail, setLoadingTicketDetail] = React.useState(false);
  const [ticketDetailError, setTicketDetailError] = React.useState<
    string | null
  >(null);
  const [replyBody, setReplyBody] = React.useState("");
  const [sendingReply, setSendingReply] = React.useState(false);
  const [replyError, setReplyError] = React.useState<string | null>(null);
  const ticketDetailRequestSeqRef = React.useRef(0);
  const selectedTicketIdRef = React.useRef<string | null>(null);
  const sendingReplyRef = React.useRef(false);

  React.useEffect(() => {
    if (!isSupabaseConfigured()) return;
    const supabase = getBrowserSupabaseClient();
    void supabase.auth.getSession().then(async ({ data }) => {
      const token = data.session?.access_token ?? null;
      setAccessToken(token);
      if (token) {
        const res = await fetchMySupportTickets(token, 1, 10);
        if (res.ok) setMyTickets(res.data);
      }
    });
  }, []);

  const handleOpenTicket = async (ticketId: string) => {
    if (!accessToken || sendingReplyRef.current) return;
    const isSwitchingTicket = selectedTicketIdRef.current !== ticketId;
    const reqSeq = ++ticketDetailRequestSeqRef.current;
    selectedTicketIdRef.current = ticketId;
    setSelectedTicketId(ticketId);
    if (isSwitchingTicket) {
      setSelectedTicket(null);
      setReplyBody("");
    }
    setLoadingTicketDetail(true);
    setTicketDetailError(null);
    setReplyError(null);
    const res = await fetchMySupportTicketDetail(accessToken, ticketId);
    if (
      ticketDetailRequestSeqRef.current !== reqSeq ||
      selectedTicketIdRef.current !== ticketId
    ) {
      return;
    }
    setLoadingTicketDetail(false);
    if (!res.ok) {
      setSelectedTicket(null);
      setTicketDetailError(res.message);
      return;
    }
    setSelectedTicket(res.data);
  };

  const handleReplyTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetTicketId = selectedTicket?.id;
    if (
      !accessToken ||
      !targetTicketId ||
      targetTicketId !== selectedTicketIdRef.current ||
      sendingReplyRef.current
    ) {
      return;
    }
    const trimmed = replyBody.trim();
    if (trimmed.length < 2) {
      setReplyError("Vui lòng nhập nội dung phản hồi (tối thiểu 2 ký tự).");
      return;
    }
    sendingReplyRef.current = true;
    setSendingReply(true);
    setReplyError(null);
    const res = await replyMySupportTicket(accessToken, targetTicketId, {
      body: trimmed,
    });
    sendingReplyRef.current = false;
    setSendingReply(false);
    if (!res.ok) {
      setReplyError(res.message);
      return;
    }
    setReplyBody("");
    await handleOpenTicket(targetTicketId);
    const next = await fetchMySupportTickets(accessToken, 1, 10);
    if (next.ok) setMyTickets(next.data);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setSubmitResult(null);

    const mappedCategory:
      | "ACCOUNT"
      | "LEARNING_XP"
      | "GROUP"
      | "TECHNICAL"
      | "PRIVACY" =
      category === "ACCOUNT"
        ? "ACCOUNT"
        : category === "LESSON_CONTENT" || category === "GAME_XP"
          ? "LEARNING_XP"
          : category === "PRIVACY_DATA" || category === "SAFETY_REPORT"
            ? "PRIVACY"
            : "TECHNICAL";

    const res = await createSupportTicket(
      {
        contactEmail: replyEmail.trim(),
        category: mappedCategory,
        subject:
          subject.trim().length >= 5
            ? subject.trim()
            : `Yêu cầu hỗ trợ (${mappedCategory})`,
        body: message.trim(),
      },
      accessToken ?? undefined,
    );

    setSubmitting(false);

    if (!res.ok) {
      setSubmitResult({
        ok: false,
        title:
          res.status === 429
            ? "Bạn vừa gửi quá nhiều yêu cầu"
            : "Không thể gửi yêu cầu hỗ trợ",
        text: res.message,
      });
      return;
    }

    setSubmitResult({
      ok: true,
      title: `Đã tạo Ticket hỗ trợ (${res.data.ticketCode})`,
      text: "Yêu cầu của bạn đã được lưu vào hệ thống hỗ trợ LearnChemix và chuyển tới đội ngũ phụ trách.",
    });
    setSubject("");
    setMessage("");
    if (accessToken) {
      if (!sendingReplyRef.current) {
        ticketDetailRequestSeqRef.current += 1;
        selectedTicketIdRef.current = res.data.id;
        setSelectedTicketId(res.data.id);
        setSelectedTicket(res.data);
        setLoadingTicketDetail(false);
        setReplyBody("");
        setTicketDetailError(null);
        setReplyError(null);
      }
      const next = await fetchMySupportTickets(accessToken, 1, 10);
      if (next.ok) setMyTickets(next.data);
    }
  };

  return (
    <div className="space-y-10">
      {/* Hero tìm kiếm giống Figma W14 */}
      <section className="bg-[var(--brand-periwinkle)] px-4 py-12 text-white sm:px-6 lg:px-8">
        <div className="mx-auto flex w-full max-w-[820px] flex-col items-center text-center">
          <Badge variant="sun" className="mb-4">
            <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
            TRUNG TÂM TRỢ GIÚP LEARNCHEMIX
          </Badge>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Chúng mình có thể giúp gì cho bạn?
          </h1>
          <p className="mt-2.5 max-w-[600px] text-sm text-white/85 sm:text-base">
            Tìm câu trả lời nhanh về tài khoản, bài học, điểm XP, khóa Trợ lý AI
            và chính sách bảo vệ học sinh THCS–THPT.
          </p>

          <div className="mt-6 w-full max-w-[600px]">
            <label htmlFor="faq-search" className="sr-only">
              Tìm kiếm câu hỏi thường gặp
            </label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--text-soft)]"
                aria-hidden="true"
              />
              <input
                id="faq-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Nhập từ khóa: quên mật khẩu, tính điểm XP, khóa AI, xóa dữ liệu..."
                className="min-h-[48px] w-full rounded-2xl border-0 bg-[var(--bg-surface)] py-3 pl-12 pr-4 text-sm font-medium text-[var(--text-ink)] shadow-[var(--shadow-card)] placeholder:text-[var(--text-soft)] focus:outline-2 focus:outline-offset-2 focus:outline-[var(--state-sun)]"
              />
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto w-full max-w-[1200px] space-y-8 px-4 pb-12 sm:px-6 lg:px-8">
        {/* 4 thẻ danh mục lọc nhanh */}
        <section aria-label="Danh mục trợ giúp">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {FAQ_CATEGORIES.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    setSelectedCategory((prev) =>
                      prev === cat.id ? "ALL" : cat.id,
                    )
                  }
                  aria-pressed={active}
                  className={
                    active
                      ? "flex min-h-[120px] cursor-pointer flex-col items-start rounded-2xl border-2 border-[var(--brand-periwinkle)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition-all"
                      : "flex min-h-[120px] cursor-pointer flex-col items-start rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 text-left shadow-[var(--shadow-card)] transition-all hover:border-[var(--brand-periwinkle)]/50"
                  }
                >
                  <span
                    className={`inline-flex h-10 w-10 items-center justify-center rounded-xl text-sm font-extrabold ${cat.tint}`}
                  >
                    {cat.code}
                  </span>
                  <h2 className="mt-3 text-base font-extrabold text-[var(--text-ink)]">
                    {cat.title}
                  </h2>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-soft)]">
                    {cat.description}
                  </p>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2 cột: FAQ + Form liên hệ qua Email */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-7" aria-label="Câu hỏi thường gặp">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle>Câu hỏi thường gặp</CardTitle>
                  <CardDescription>
                    {selectedCategory === "ALL"
                      ? `Hiển thị ${filteredFaqs.length}/${FAQ_ITEMS.length} câu hỏi phổ biến.`
                      : `Đang lọc theo danh mục đã chọn (${filteredFaqs.length} kết quả).`}
                  </CardDescription>
                </div>
                {selectedCategory !== "ALL" || searchQuery.trim().length > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setSelectedCategory("ALL");
                      setSearchQuery("");
                    }}
                  >
                    Xem tất cả
                  </Button>
                ) : null}
              </CardHeader>
              <CardContent className="space-y-3">
                {filteredFaqs.length === 0 ? (
                  <EmptyState
                    title="Không tìm thấy câu hỏi phù hợp"
                    description="Hãy thử từ khóa ngắn hơn hoặc gửi trực tiếp câu hỏi của bạn cho đội ngũ hỗ trợ ở khung bên cạnh."
                    action={
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => {
                          setSearchQuery("");
                          setSelectedCategory("ALL");
                        }}
                      >
                        Xóa bộ lọc tìm kiếm
                      </Button>
                    }
                  />
                ) : (
                  filteredFaqs.map((item) => {
                    const isOpen = openFaqId === item.id;
                    return (
                      <div
                        key={item.id}
                        className={
                          isOpen
                            ? "rounded-2xl border border-[var(--brand-periwinkle)]/35 bg-[var(--tint-periwinkle)]/45 p-4"
                            : "rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 p-4"
                        }
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() =>
                            setOpenFaqId((prev) =>
                              prev === item.id ? null : item.id,
                            )
                          }
                          className="flex min-h-[44px] w-full cursor-pointer items-center justify-between gap-3 text-left"
                        >
                          <span className="text-sm font-extrabold text-[var(--text-ink)]">
                            {item.question}
                          </span>
                          {isOpen ? (
                            <ChevronUp
                              className="h-4 w-4 shrink-0 text-[var(--brand-periwinkle)]"
                              aria-hidden="true"
                            />
                          ) : (
                            <ChevronDown
                              className="h-4 w-4 shrink-0 text-[var(--brand-periwinkle)]"
                              aria-hidden="true"
                            />
                          )}
                        </button>
                        {isOpen ? (
                          <p className="mt-2 border-t border-[var(--border-subtle)]/70 pt-2.5 text-sm leading-relaxed text-[var(--text-soft)]">
                            {item.answer}
                          </p>
                        ) : null}
                      </div>
                    );
                  })
                )}

                <div className="rounded-2xl border border-[var(--border-warm)] bg-[var(--tint-butter)]/50 p-4 text-xs leading-relaxed text-[var(--text-ink)]">
                  <p className="font-extrabold">
                    Kênh bảo vệ trẻ em khẩn cấp 24/7
                  </p>
                  <p className="mt-1 text-[var(--text-soft)]">
                    Nếu học sinh gặp nguy cơ xâm hại hoặc khủng hoảng tâm lý,
                    hãy gọi ngay{" "}
                    <strong className="text-[var(--text-ink)]">
                      Tổng đài Quốc gia 111
                    </strong>{" "}
                    (miễn phí) hoặc{" "}
                    <Link
                      href="/privacy"
                      className="font-bold text-[var(--brand-periwinkle)] underline"
                    >
                      xem Chính sách an toàn học sinh
                    </Link>
                    .
                  </p>
                </div>
              </CardContent>
            </Card>
          </section>

          <section
            id="contact-form"
            className="lg:col-span-5"
            aria-label="Liên hệ đội ngũ hỗ trợ"
          >
            <Card>
              <CardHeader>
                <CardTitle>Liên hệ đội ngũ hỗ trợ</CardTitle>
                <CardDescription>
                  Gửi yêu cầu trực tiếp qua Email. Trung bình phản hồi trong 1
                  ngày làm việc. Tuyệt đối không gửi mật khẩu hay thông tin nhạy
                  cảm.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <FormField id="support-category" label="Chủ đề yêu cầu" required>
                    <Select
                      id="support-category"
                      value={category}
                      onChange={(e) =>
                        setCategory(e.target.value as SupportContactCategory)
                      }
                    >
                      {SUPPORT_CONTACT_CATEGORIES.map((code) => (
                        <option key={code} value={code}>
                          {CONTACT_CATEGORY_LABELS[code]}
                        </option>
                      ))}
                    </Select>
                  </FormField>

                  <FormField
                    id="support-email"
                    label="Email nhận phản hồi"
                    required
                  >
                    <Input
                      id="support-email"
                      type="email"
                      required
                      value={replyEmail}
                      onChange={(e) => setReplyEmail(e.target.value)}
                      placeholder="hocsinh@example.edu.vn"
                    />
                  </FormField>

                  <FormField
                    id="support-subject"
                    label="Tiêu đề ngắn (tùy chọn)"
                  >
                    <Input
                      id="support-subject"
                      type="text"
                      maxLength={120}
                      value={subject}
                      onChange={(e) => setSubject(e.target.value)}
                      placeholder="VD: Không mở được video thí nghiệm Lớp 8"
                    />
                  </FormField>

                  <FormField
                    id="support-message"
                    label="Mô tả vấn đề của bạn"
                    required
                    hint="Tối thiểu 10 ký tự, tối đa 2.000 ký tự."
                  >
                    <Textarea
                      id="support-message"
                      rows={5}
                      required
                      minLength={10}
                      maxLength={2000}
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      placeholder="Hãy cho chúng mình biết điều gì đã xảy ra (tên bài học, thí nghiệm hoặc lỗi gặp phải)..."
                    />
                  </FormField>

                  {submitResult ? (
                    <Alert
                      variant={submitResult.ok ? "success" : "danger"}
                      title={submitResult.title}
                    >
                      {submitResult.text}
                    </Alert>
                  ) : null}

                  <Button
                    type="submit"
                    variant="coral"
                    className="w-full"
                    disabled={submitting}
                  >
                    {submitting ? (
                      "Đang gửi yêu cầu..."
                    ) : (
                      <>
                        <Send className="h-4 w-4" aria-hidden="true" />
                        Gửi yêu cầu hỗ trợ
                      </>
                    )}
                  </Button>

                  <p className="flex items-center gap-1.5 text-xs text-[var(--text-soft)]">
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-[var(--state-leaf)]"
                      aria-hidden="true"
                    />
                    Giới hạn 5 yêu cầu mỗi 15 phút để chống spam và bảo vệ hệ
                    thống.
                  </p>
                </form>
              </CardContent>
            </Card>
          </section>
        </div>

        {myTickets.length > 0 ? (
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                Yêu cầu hỗ trợ của bạn ({myTickets.length})
              </CardTitle>
              <CardDescription>
                Chọn một yêu cầu để đọc phản hồi từ nhân viên hỗ trợ và gửi trao
                đổi tiếp. Chỉ hiển thị các ticket thuộc tài khoản của chính bạn.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
                <div className="min-w-0 space-y-2.5 lg:col-span-5">
                  {myTickets.map((t) => {
                    const isSelected = selectedTicketId === t.id;
                    const statusMeta = TICKET_STATUS_META[t.status];
                    return (
                      <button
                        key={t.id}
                        type="button"
                        disabled={sendingReply}
                        aria-pressed={isSelected}
                        onClick={() => void handleOpenTicket(t.id)}
                        className={
                          isSelected
                            ? "flex min-h-[44px] w-full cursor-pointer flex-col gap-2 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)]/40 px-4 py-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60"
                            : "flex min-h-[44px] w-full cursor-pointer flex-col gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 text-left transition-colors hover:border-[var(--brand-periwinkle)]/50 disabled:cursor-not-allowed disabled:opacity-60"
                        }
                      >
                        <div className="flex w-full flex-wrap items-center justify-between gap-2">
                          <span className="font-mono text-xs font-bold text-[var(--brand-periwinkle)]">
                            {t.ticketCode}
                          </span>
                          <Badge variant={statusMeta.variant}>
                            {statusMeta.label}
                          </Badge>
                        </div>
                        <p className="w-full break-words text-sm font-bold text-[var(--text-ink)]">
                          {t.subject}
                        </p>
                        <div className="flex w-full flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-soft)]">
                          <span>{t.messageCount} tin nhắn</span>
                          <span className="font-semibold text-[var(--brand-periwinkle)]">
                            {isSelected ? "Đang xem" : "Xem phản hồi"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>

                <div className="min-w-0 lg:col-span-7">
                  {loadingTicketDetail ? (
                    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center text-sm text-[var(--text-soft)]">
                      Đang tải nội dung phản hồi...
                    </div>
                  ) : ticketDetailError ? (
                    <div className="space-y-3 rounded-xl border border-[var(--state-danger)]/35 bg-[var(--tint-danger)]/40 p-4">
                      <Alert variant="danger" title="Không thể tải chi tiết ticket">
                        {ticketDetailError}
                      </Alert>
                      {selectedTicketId ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={sendingReply || loadingTicketDetail}
                          onClick={() => void handleOpenTicket(selectedTicketId)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Thử lại
                        </Button>
                      ) : null}
                    </div>
                  ) : selectedTicket && selectedTicket.id === selectedTicketId ? (
                    <div className="space-y-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[var(--border-subtle)] pb-3">
                        <div className="min-w-0 space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs font-bold text-[var(--brand-periwinkle)]">
                              {selectedTicket.ticketCode}
                            </span>
                            <Badge
                              variant={TICKET_STATUS_META[selectedTicket.status].variant}
                            >
                              {TICKET_STATUS_META[selectedTicket.status].label}
                            </Badge>
                          </div>
                          <h3 className="break-words text-base font-extrabold text-[var(--text-ink)]">
                            {selectedTicket.subject}
                          </h3>
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={sendingReply || loadingTicketDetail}
                          onClick={() => void handleOpenTicket(selectedTicket.id)}
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                          Tải lại
                        </Button>
                      </div>

                      <div className="max-h-[360px] space-y-2.5 overflow-y-auto pr-1">
                        {selectedTicket.messages.map((m) => {
                          const isAdmin = m.senderType === "ADMIN";
                          const isSystem = m.senderType === "SYSTEM";
                          return (
                            <div
                              key={m.id}
                              className={
                                isAdmin
                                  ? "rounded-xl border border-[var(--brand-periwinkle)]/30 bg-[var(--tint-periwinkle)]/45 p-3 text-sm"
                                  : isSystem
                                    ? "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)]/80 p-3 text-sm"
                                    : "rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-sm"
                              }
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex flex-wrap items-center gap-2">
                                  {isAdmin ? (
                                    <Badge variant="periwinkle">
                                      Nhân viên hỗ trợ
                                    </Badge>
                                  ) : isSystem ? (
                                    <Badge variant="neutral">Hệ thống</Badge>
                                  ) : null}
                                  <span className="text-xs font-bold text-[var(--text-ink)]">
                                    {isAdmin
                                      ? (m.senderDisplayName ?? "Đội ngũ LearnChemix")
                                      : isSystem
                                        ? "Thông báo hệ thống"
                                        : m.senderDisplayName
                                          ? `Bạn (${m.senderDisplayName})`
                                          : "Bạn"}
                                  </span>
                                </div>
                                <span className="text-[11px] text-[var(--text-soft)]">
                                  {new Date(m.createdAt).toLocaleString("vi-VN")}
                                </span>
                              </div>
                              <p className="mt-1.5 whitespace-pre-wrap break-words leading-relaxed text-[var(--text-ink)]">
                                {m.body}
                              </p>
                            </div>
                          );
                        })}

                        {!selectedTicket.messages.some(
                          (m) => m.senderType === "ADMIN",
                        ) ? (
                          <p className="rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 text-xs text-[var(--text-soft)]">
                            Chưa có phản hồi từ nhân viên hỗ trợ. Bạn có thể bấm{" "}
                            <strong>Tải lại</strong> để kiểm tra cập nhật mới.
                          </p>
                        ) : null}
                      </div>

                      {selectedTicket.status === "CLOSED" ? (
                        <Alert variant="info" title="Ticket đã đóng">
                          Yêu cầu hỗ trợ này đã được đóng. Nếu bạn cần hỗ trợ
                          thêm, vui lòng gửi yêu cầu mới ở biểu mẫu bên trên.
                        </Alert>
                      ) : (
                        <form
                          onSubmit={(e) => void handleReplyTicket(e)}
                          className="space-y-2.5 border-t border-[var(--border-subtle)] pt-3"
                        >
                          <FormField
                            id="support-ticket-reply"
                            label="Gửi phản hồi tiếp"
                          >
                            <Textarea
                              id="support-ticket-reply"
                              rows={3}
                              maxLength={2000}
                              disabled={sendingReply}
                              value={replyBody}
                              onChange={(e) => setReplyBody(e.target.value)}
                              placeholder="Nhập thông tin bổ sung hoặc câu hỏi tiếp theo cho nhân viên hỗ trợ..."
                            />
                          </FormField>
                          {replyError ? (
                            <Alert variant="danger">{replyError}</Alert>
                          ) : null}
                          <Button
                            type="submit"
                            size="sm"
                            variant="primary"
                            disabled={sendingReply || !replyBody.trim()}
                          >
                            <Send className="h-4 w-4" aria-hidden="true" />
                            {sendingReply ? "Đang gửi..." : "Gửi phản hồi"}
                          </Button>
                        </form>
                      )}
                    </div>
                  ) : (
                    <div className="flex min-h-[160px] flex-col items-center justify-center rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-6 text-center">
                      <MessageSquare
                        className="mb-2 h-6 w-6 text-[var(--brand-periwinkle)]"
                        aria-hidden="true"
                      />
                      <p className="text-sm font-bold text-[var(--text-ink)]">
                        Chọn một ticket để đọc phản hồi từ nhân viên hỗ trợ
                      </p>
                      <p className="mt-1 text-xs text-[var(--text-soft)]">
                        Toàn bộ hội thoại và câu trả lời của đội ngũ LearnChemix
                        sẽ hiển thị tại đây.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
