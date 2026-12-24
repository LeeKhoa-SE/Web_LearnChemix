"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Plus } from "lucide-react";
import type { GradeDto } from "@learnchemix/api-contracts";
import {
  Alert,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ForbiddenState,
  FormField,
  Input,
  LoadingState,
  Select,
} from "@learnchemix/ui";
import { fetchGrades } from "@/lib/api-client/auth";
import { createStudyGroup, joinGroupByCode } from "@/lib/api-client/groups-teachers";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

/**
 * W22 — Tạo nhóm học riêng tư hoặc Tham gia lớp/nhóm bằng mã mời.
 */
export function GroupsJoinCreateView() {
  const router = useRouter();
  const [accessToken, setAccessToken] = React.useState<string | null>(null);
  const [grades, setGrades] = React.useState<GradeDto[]>([]);
  const [viewState, setViewState] = React.useState<
    "loading" | "unauthenticated" | "ready"
  >("loading");

  const [inviteCode, setInviteCode] = React.useState("");
  const [name, setName] = React.useState("");
  const [codeBadge, setCodeBadge] = React.useState("H8A");
  const [gradeId, setGradeId] = React.useState("");
  const [requireApproval, setRequireApproval] = React.useState(false);

  const [notice, setNotice] = React.useState<{
    variant: "success" | "danger" | "warning";
    text: string;
  } | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  React.useEffect(() => {
    let active = true;
    const init = async () => {
      if (!isSupabaseConfigured()) {
        if (active) setViewState("unauthenticated");
        return;
      }
      const supabase = getBrowserSupabaseClient();
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token ?? null;
      if (!token) {
        if (active) setViewState("unauthenticated");
        return;
      }
      if (!active) return;
      setAccessToken(token);
      const gradesRes = await fetchGrades();
      if (active && gradesRes.ok) {
        setGrades(gradesRes.data);
        if (gradesRes.data[0]) setGradeId(gradesRes.data[0].id);
      }
      if (active) setViewState("ready");
    };
    void init();
    return () => {
      active = false;
    };
  }, []);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !inviteCode.trim()) return;
    setSubmitting(true);
    setNotice(null);
    const res = await joinGroupByCode(accessToken, {
      inviteCode: inviteCode.trim().toUpperCase(),
    });
    setSubmitting(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    if (res.data.membershipStatus === "PENDING") {
      setNotice({
        variant: "warning",
        text: `Đã gửi yêu cầu vào "${res.data.group.name}". Chờ giáo viên/chủ nhóm duyệt thành viên.`,
      });
      return;
    }
    router.push("/groups");
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accessToken || !gradeId) return;
    setSubmitting(true);
    setNotice(null);
    const res = await createStudyGroup(accessToken, {
      name: name.trim(),
      codeBadge: codeBadge.trim().toUpperCase(),
      gradeId,
      maxMembers: 50,
      isChatLocked: false,
      requireMemberApproval: requireApproval,
      autoRemindDue: true,
    });
    setSubmitting(false);
    if (!res.ok) {
      setNotice({ variant: "danger", text: res.message });
      return;
    }
    router.push("/groups");
  };

  if (viewState === "loading") {
    return <LoadingState title="Đang mở trang tạo & tham gia nhóm..." />;
  }
  if (viewState === "unauthenticated") {
    return (
      <ForbiddenState
        title="Đăng nhập để tạo hoặc tham gia nhóm học"
        description="Vui lòng đăng nhập tài khoản LearnChemix trước khi nhập mã mời."
        action={
          <Link
            href="/login"
            className="inline-flex min-h-[44px] items-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
          >
            Đăng nhập
          </Link>
        }
      />
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/groups"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-sm font-bold text-[var(--brand-periwinkle)] hover:underline"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Quay lại Nhóm học tập
        </Link>
        <h1 className="mt-1 text-2xl font-extrabold text-[var(--text-ink)] sm:text-3xl">
          Tạo hoặc Tham gia Nhóm / Lớp học
        </h1>
      </div>

      {notice ? <Alert variant={notice.variant}>{notice.text}</Alert> : null}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Tham gia bằng mã mời</CardTitle>
            <CardDescription>
              Nhập mã mời 10 ký tự từ giáo viên hoặc nhóm trưởng của bạn.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleJoin(e)} className="space-y-4">
              <FormField label="Mã mời nhóm / lớp" id="join-invite-code" required>
                <Input
                  id="join-invite-code"
                  required
                  minLength={6}
                  maxLength={32}
                  placeholder="VD: AB12CD34EF"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                />
              </FormField>
              <Button
                type="submit"
                variant="primary"
                className="w-full"
                disabled={submitting}
              >
                <KeyRound className="h-4 w-4" aria-hidden="true" />
                Tham gia nhóm ngay
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Tạo nhóm học riêng tư mới</CardTitle>
            <CardDescription>
              Mặc định riêng tư để bảo vệ an toàn học sinh; chỉ thành viên có mã mời mới vào được.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
              <FormField label="Tên nhóm học" id="create-group-name" required>
                <Input
                  id="create-group-name"
                  required
                  minLength={3}
                  maxLength={150}
                  placeholder="VD: Nhóm Ôn Hóa Lớp 9 - Thi vào 10"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </FormField>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <FormField label="Mã hiển thị ngắn" id="create-group-badge" required>
                  <Input
                    id="create-group-badge"
                    required
                    minLength={2}
                    maxLength={16}
                    value={codeBadge}
                    onChange={(e) => setCodeBadge(e.target.value.toUpperCase())}
                  />
                </FormField>

                <FormField label="Khối lớp" id="create-group-grade" required>
                  <Select
                    id="create-group-grade"
                    value={gradeId}
                    onChange={(e) => setGradeId(e.target.value)}
                  >
                    {grades.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.name}
                      </option>
                    ))}
                  </Select>
                </FormField>
              </div>

              <label className="flex min-h-[44px] cursor-pointer items-center gap-2 text-sm font-semibold text-[var(--text-ink)]">
                <input
                  type="checkbox"
                  checked={requireApproval}
                  onChange={(e) => setRequireApproval(e.target.checked)}
                />
                Yêu cầu chủ nhóm duyệt thành viên mới trước khi vào
              </label>

              <Button
                type="submit"
                variant="secondary"
                className="w-full"
                disabled={submitting || !gradeId}
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Tạo nhóm học
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
