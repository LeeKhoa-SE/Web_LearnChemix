"use client";

import * as React from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, Clock, RefreshCw, XCircle } from "lucide-react";
import type { PaymentTransactionItemDto } from "@learnchemix/api-contracts";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ErrorState,
  ForbiddenState,
  LoadingState,
} from "@learnchemix/ui";
import { fetchTransactionByRef } from "@/lib/api-client/monetization";
import {
  getBrowserSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/auth/supabase-browser";

export function PricingReturnView() {
  const searchParams = useSearchParams();
  const txnRef = searchParams.get("txnRef") ?? searchParams.get("vnp_TxnRef") ?? "";

  const [tx, setTx] = React.useState<PaymentTransactionItemDto | null>(null);
  const [state, setState] = React.useState<
    "loading" | "unauthenticated" | "error" | "ready"
  >("loading");
  const [errorMessage, setErrorMessage] = React.useState("");

  const load = React.useCallback(async () => {
    if (!txnRef.trim()) {
      setErrorMessage("Thiếu mã đối soát giao dịch (txnRef) trên đường dẫn.");
      setState("error");
      return;
    }

    setState("loading");
    if (!isSupabaseConfigured()) {
      setState("unauthenticated");
      return;
    }

    const supabase = getBrowserSupabaseClient();
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? null;
    if (!token) {
      setState("unauthenticated");
      return;
    }

    const res = await fetchTransactionByRef(token, txnRef.trim());
    if (!res.ok) {
      if (res.status === 401) {
        setState("unauthenticated");
        return;
      }
      setErrorMessage(res.message);
      setState("error");
      return;
    }

    setTx(res.data);
    setState("ready");
  }, [txnRef]);

  React.useEffect(() => {
    void load();
  }, [load]);

  if (state === "loading") {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <LoadingState title="Đang đối chiếu trạng thái giao dịch từ máy chủ..." />
      </div>
    );
  }

  if (state === "unauthenticated") {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <ForbiddenState
          title="Đăng nhập để kiểm tra trạng thái giao dịch"
          description="Trạng thái kích hoạt gói chỉ được xác nhận trực tiếp từ máy chủ sau khi đăng nhập đúng tài khoản thực hiện giao dịch."
          action={
            <Link
              href="/login"
              className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-5 py-2.5 text-sm font-bold text-white"
            >
              Đăng nhập ngay
            </Link>
          }
        />
      </div>
    );
  }

  if (state === "error" || !tx) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12">
        <ErrorState
          title="Không thể tra cứu giao dịch"
          description={errorMessage}
          onRetry={() => void load()}
        />
      </div>
    );
  }

  const statusMeta =
    tx.status === "SUCCEEDED"
      ? {
          icon: <CheckCircle2 className="h-8 w-8 text-[var(--brand-mint-deep)]" />,
          badge: <Badge variant="mint">Đã thanh toán &amp; kích hoạt gói</Badge>,
          headline: "Chúc mừng! Gói dịch vụ đã được kích hoạt",
        }
      : tx.status === "PENDING"
        ? {
            icon: <Clock className="h-8 w-8 text-[#9A6300]" />,
            badge: <Badge variant="sun">Đang chờ xác nhận từ cổng thanh toán</Badge>,
            headline: "Giao dịch đang chờ đối soát Webhook/Ngân hàng",
          }
        : {
            icon: <XCircle className="h-8 w-8 text-[var(--state-danger)]" />,
            badge: (
              <Badge variant="danger">
                {tx.status === "REFUNDED" ? "Đã hoàn tiền" : "Thanh toán thất bại"}
              </Badge>
            ),
            headline:
              tx.status === "REFUNDED"
                ? "Giao dịch đã được hoàn tiền"
                : "Giao dịch chưa hoàn tất",
          };

  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            {statusMeta.icon}
            {statusMeta.badge}
          </div>
          <CardTitle>{statusMeta.headline}</CardTitle>
          <CardDescription>
            Trạng thái hiển thị dưới đây được đọc trực tiếp từ cơ sở dữ liệu máy
            chủ sau khi xác minh chữ ký thanh toán (không kích hoạt theo tham số
            URL).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <span className="text-[var(--text-soft)]">Mã đối soát</span>
            <span className="font-mono font-bold text-[var(--text-ink)]">
              {tx.providerTxnRef}
            </span>
          </div>
          <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <span className="text-[var(--text-soft)]">Gói dịch vụ</span>
            <span className="font-bold text-[var(--text-ink)]">
              {tx.planName} ({tx.billingCycle === "YEARLY" ? "Năm" : "Tháng"})
            </span>
          </div>
          <div className="flex justify-between gap-2 border-b border-[var(--border-subtle)] pb-2">
            <span className="text-[var(--text-soft)]">Cổng thanh toán</span>
            <span className="font-bold text-[var(--text-ink)]">{tx.provider}</span>
          </div>
          <div className="flex justify-between gap-2">
            <span className="text-[var(--text-soft)]">Số tiền</span>
            <span className="font-extrabold text-[var(--brand-periwinkle)]">
              {tx.amountVnd.toLocaleString("vi-VN")} đ
            </span>
          </div>
        </CardContent>
        <CardFooter className="flex flex-wrap gap-2.5">
          {tx.status === "PENDING" ? (
            <Button type="button" variant="secondary" onClick={() => void load()}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Kiểm tra lại
            </Button>
          ) : null}
          <Link
            href="/account"
            className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[var(--brand-periwinkle)] px-4 py-2.5 text-sm font-bold text-white"
          >
            Xem gói tại Tài khoản
          </Link>
          <Link
            href="/pricing"
            className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm font-semibold text-[var(--text-ink)]"
          >
            Về bảng giá
          </Link>
        </CardFooter>
      </Card>
    </div>
  );
}
