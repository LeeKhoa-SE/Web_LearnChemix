"use client";

import * as React from "react";
import { ExternalLink, PlayCircle, Tv } from "lucide-react";
import { Button } from "@learnchemix/ui";

export interface LazyYouTubePlayerProps {
  title: string;
  embedUrl: string;
  watchUrl: string | null;
  channelName: string | null;
  durationSeconds: number | null;
}

function formatDuration(seconds: number | null): string | null {
  if (!seconds || seconds <= 0) {
    return null;
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

/**
 * Thành phần nhúng YouTube tải lười theo .agents/rules/20-frontend-nextjs.md:
 * Chỉ nạp iframe youtube-nocookie.com khi người dùng bấm phát;
 * luôn hiển thị tiêu đề, tên kênh và link dự phòng mở trên YouTube.
 */
export function LazyYouTubePlayer({
  title,
  embedUrl,
  watchUrl,
  channelName,
  durationSeconds,
}: LazyYouTubePlayerProps) {
  const [loaded, setLoaded] = React.useState(false);
  const isSafeEmbed = embedUrl.startsWith(
    "https://www.youtube-nocookie.com/embed/",
  );
  const formattedDuration = formatDuration(durationSeconds);

  if (!isSafeEmbed) {
    return null;
  }

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[var(--text-ink)]">{title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[var(--text-soft)]">
            <span className="inline-flex items-center gap-1">
              <Tv className="h-3.5 w-3.5" aria-hidden="true" />
              {channelName ?? "Kênh bài giảng Hóa học"}
            </span>
            {formattedDuration ? <span>· {formattedDuration}</span> : null}
          </p>
        </div>
      </div>

      {loaded ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-black">
          <iframe
            src={embedUrl}
            title={title}
            loading="lazy"
            allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
            className="h-full w-full border-0"
          />
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-6 text-center">
          <PlayCircle
            className="h-10 w-10 text-[var(--brand-periwinkle)]"
            aria-hidden="true"
          />
          <p className="text-xs text-[var(--text-soft)]">
            Video chỉ tải khi bạn bấm phát để tiết kiệm dữ liệu (nhúng qua
            youtube-nocookie.com).
          </p>
          <Button
            type="button"
            size="sm"
            variant="primary"
            onClick={() => setLoaded(true)}
          >
            Phát video bài giảng
          </Button>
        </div>
      )}

      {watchUrl ? (
        <a
          href={watchUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[44px] items-center gap-1.5 text-xs font-semibold text-[var(--brand-periwinkle)] hover:underline"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          Mở liên kết dự phòng trên YouTube (khi video không hiển thị)
        </a>
      ) : null}
    </div>
  );
}
