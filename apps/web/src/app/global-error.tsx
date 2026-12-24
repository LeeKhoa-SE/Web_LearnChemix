"use client";

import "./globals.css";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  MoleculeGlyph,
  buttonVariants,
} from "@learnchemix/ui";

export interface GlobalErrorProps {
  error: unknown;
  retry?: () => void;
  reset?: () => void;
}

export default function GlobalError({ retry, reset }: GlobalErrorProps) {
  const handleRetry = () => {
    if (typeof retry === "function") {
      retry();
      return;
    }
    if (typeof reset === "function") {
      reset();
      return;
    }
    window.location.reload();
  };

  return (
    <html lang="vi">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>Đã xảy ra sự cố — LearnChemix</title>
      </head>
      <body className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-ink)] antialiased">
        <main className="mx-auto flex min-h-screen w-full max-w-[1200px] items-center justify-center px-4 py-10 sm:px-6 lg:px-8">
          <Card className="w-full max-w-xl border-[var(--state-danger)]/25">
            <CardContent
              role="alert"
              aria-live="assertive"
              className="flex flex-col items-center gap-5 p-6 text-center sm:p-10"
            >
              <div className="flex flex-col items-center gap-3">
                <div className="inline-flex items-center gap-2.5">
                  <span className="text-xl font-extrabold tracking-tight text-[var(--brand-periwinkle)]">
                    LearnChemix
                  </span>
                  <MoleculeGlyph variant="nacl" />
                </div>
                <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--tint-danger)] text-[var(--state-danger)]">
                  <AlertTriangle className="h-7 w-7" aria-hidden="true" />
                </div>
                <Badge variant="danger">Sự cố hệ thống · 500</Badge>
              </div>

              <div className="max-w-md space-y-2">
                <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text-ink)] sm:text-3xl">
                  Hệ thống đang gặp sự cố
                </h1>
                <p className="text-sm leading-relaxed text-[var(--text-soft)] sm:text-base">
                  Rất tiếc, LearnChemix vừa gặp lỗi ngoài ý muốn nên chưa thể
                  hiển thị trang này. Bạn hãy thử tải lại hoặc quay về trang
                  chủ.
                </p>
              </div>

              <div className="flex w-full flex-col items-stretch justify-center gap-3 pt-2 sm:w-auto sm:flex-row sm:flex-wrap sm:items-center">
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={handleRetry}
                >
                  <RotateCcw className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Thử lại
                </Button>
                <a
                  href="/"
                  className={buttonVariants({
                    variant: "secondary",
                    size: "md",
                  })}
                >
                  <Home className="h-4 w-4 shrink-0" aria-hidden="true" />
                  Về trang chủ
                </a>
              </div>
            </CardContent>
          </Card>
        </main>
      </body>
    </html>
  );
}
