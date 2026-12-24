"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import {
  Alert,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@learnchemix/ui";
import { verifyParentalConsentToken } from "@/lib/api-client/auth";

export function ParentalConsentVerifyPanel() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [status, setStatus] = React.useState<
    "idle" | "submitting" | "verified" | "error"
  >("idle");
  const [message, setMessage] = React.useState<string | null>(null);
  const [policyVersion, setPolicyVersion] = React.useState<string | null>(null);

  const handleConfirm = async () => {
    if (!token) {
      setStatus("error");
      setMessage("Thiếu mã xác nhận trong đường dẫn.");
      return;
    }

    setStatus("submitting");
    setMessage(null);
    const res = await verifyParentalConsentToken(token);
    if (!res.ok) {
      setStatus("error");
      setMessage(res.message);
      return;
    }

    setStatus("verified");
    setPolicyVersion(res.data.policyVersion);
    setMessage(res.data.message);
  };

  return (
    <Card className="mx-auto w-full max-w-[560px]">
      <CardHeader className="space-y-2">
        <Badge variant="mint" className="w-fit">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Bảo vệ học sinh dưới 16 tuổi (QD-08)
        </Badge>
        <CardTitle className="text-2xl">
          Xác nhận đồng ý của Phụ huynh / Người giám hộ
        </CardTitle>
        <CardDescription>
          Liên kết này chỉ có hiệu lực một lần nhằm xác nhận phụ huynh đồng ý
          cho học sinh dưới 16 tuổi thực hiện giao dịch nâng cấp gói học tập
          trên LearnChemix.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 text-sm text-[var(--text-ink)]">
          <p className="font-bold">Cam kết an toàn dữ liệu của LearnChemix:</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-[var(--text-soft)]">
            <li>Thu thập dữ liệu tối thiểu, không quảng cáo cá nhân hóa.</li>
            <li>
              Không tự động gia hạn gói trả phí (`auto_renew = false` theo QD-12).
            </li>
            <li>
              Phụ huynh hoặc chủ tài khoản có thể rút lại đồng ý bất kỳ lúc nào
              để chặn ngay mọi giao dịch mới.
            </li>
          </ul>
        </div>

        {!token ? (
          <Alert variant="warning" title="Liên kết chưa đầy đủ">
            Không tìm thấy mã xác nhận trong địa chỉ trang. Vui lòng mở trực
            tiếp liên kết được gửi trong email xác nhận của LearnChemix.
          </Alert>
        ) : null}

        {status === "verified" ? (
          <Alert variant="success" title="Xác nhận thành công">
            <span className="inline-flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                {message}
                {policyVersion ? ` (Phiên bản chính sách: ${policyVersion})` : ""}
              </span>
            </span>
          </Alert>
        ) : null}

        {status === "error" && message ? (
          <Alert variant="danger" title="Không thể xác nhận">
            {message}
          </Alert>
        ) : null}

        {status !== "verified" ? (
          <Button
            type="button"
            variant="primary"
            className="w-full"
            disabled={!token || status === "submitting"}
            onClick={handleConfirm}
          >
            {status === "submitting"
              ? "Đang xác nhận..."
              : "Tôi là phụ huynh / người giám hộ — Xác nhận đồng ý"}
          </Button>
        ) : (
          <Link
            href="/"
            className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white"
          >
            Về trang chủ LearnChemix
          </Link>
        )}
      </CardContent>
    </Card>
  );
}
