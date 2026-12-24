import * as React from "react";
import { cn } from "../utils";
import { Alert } from "./alert";
import { Badge } from "./badge";

export interface Experiment2DVisualState {
  key: string;
  label: string;
  badgeText: string;
  textDescription: string;
  liquidColor: string | null;
  liquidLevel: number;
  gasEffect: "none" | "bubbles_clear" | "gas_yellow_green" | "smoke_brown";
  precipitateEffect: "none" | "white" | "blue" | "reddish_brown";
  flameEffect: "none" | "bright_white";
  solidPiece: "none" | "zinc" | "iron_nail_copper";
}

export interface Experiment2DCanvasProps {
  visualStateKey: string;
  state: Experiment2DVisualState | null;
  stepTitle?: string;
  phenomenonNote?: string;
  isPlaying?: boolean;
  className?: string;
}

const PRECIPITATE_COLORS: Record<
  Exclude<Experiment2DVisualState["precipitateEffect"], "none">,
  { fill: string; stroke: string }
> = {
  white: { fill: "#F8FAFC", stroke: "#CBD5E1" },
  blue: { fill: "#2563EB", stroke: "#1D4ED8" },
  reddish_brown: { fill: "#9A3412", stroke: "#7C2D12" },
};

/**
 * Khung mô phỏng thí nghiệm Hóa học 2D bằng SVG nhẹ (mượt trên máy học sinh cấu hình thấp).
 * - Khóa visualStateKey lạ (state === null) báo lỗi tường minh, không im lặng bỏ qua.
 * - Luôn kèm nhãn văn bản + ký hiệu hình học (hỗ trợ người mù màu & prefers-reduced-motion).
 */
export function Experiment2DCanvas({
  visualStateKey,
  state,
  stepTitle,
  phenomenonNote,
  isPlaying = false,
  className,
}: Experiment2DCanvasProps) {
  if (!state) {
    return (
      <div className={cn("rounded-2xl border border-[var(--state-danger)]/40 bg-[var(--bg-surface)] p-5", className)}>
        <Alert
          variant="danger"
          title="Lỗi cấu hình trạng thái thí nghiệm 2D"
        >
          Không nhận diện được mã trạng thái hiển thị{" "}
          <strong className="font-mono">{visualStateKey}</strong> trong bảng ánh
          xạ 2D hợp lệ. Vui lòng kiểm tra lại cấu hình bước thí nghiệm.
        </Alert>
      </div>
    );
  }

  const clampedLevel = Math.max(0, Math.min(0.75, state.liquidLevel));
  const liquidTopY = 236 - Math.round(clampedLevel * 126);
  const liquidHeight = 236 - liquidTopY;
  const precipColors =
    state.precipitateEffect !== "none"
      ? PRECIPITATE_COLORS[state.precipitateEffect]
      : null;

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-card)]",
        className,
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2.5">
        <span className="text-xs font-extrabold text-[var(--text-ink)]">
          {stepTitle ?? state.label}
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {isPlaying ? <Badge variant="mint">Đang phát mô phỏng</Badge> : null}
          <Badge variant="periwinkle">{state.badgeText}</Badge>
        </div>
      </div>

      <div className="relative bg-[var(--bg-canvas)]/45 px-4 py-5">
        <svg
          viewBox="0 0 360 280"
          role="img"
          aria-label={`Mô phỏng 2D: ${state.label}. ${phenomenonNote ?? state.textDescription}`}
          className="mx-auto h-auto w-full max-w-[360px]"
        >
          <defs>
            <clipPath id={`flask-clip-${state.key}`}>
              <path d="M148 56 L148 112 L94 214 Q86 238 112 242 L248 242 Q274 238 266 214 L212 112 L212 56 Z" />
            </clipPath>
            <radialGradient id={`flame-glow-${state.key}`} cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="45%" stopColor="#FEF08A" stopOpacity="0.92" />
              <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Mặt bàn phòng thí nghiệm */}
          <rect x="24" y="246" width="312" height="14" rx="7" fill="#E2E6EF" />
          <ellipse cx="180" cy="248" rx="92" ry="7" fill="#CBD5E1" opacity="0.7" />

          {/* Khí / Khói phía trong và trên miệng bình */}
          {state.gasEffect === "gas_yellow_green" ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              <rect x="84" y="64" width="192" height="180" fill="#BEF264" opacity="0.34" />
              <circle
                cx="155"
                cy="125"
                r="26"
                fill="#A3E635"
                opacity="0.35"
                className="animate-pulse motion-reduce:animate-none"
              />
              <circle
                cx="202"
                cy="146"
                r="30"
                fill="#84CC16"
                opacity="0.28"
                className="animate-pulse motion-reduce:animate-none"
              />
            </g>
          ) : null}

          {state.gasEffect === "smoke_brown" ? (
            <g>
              <g clipPath={`url(#flask-clip-${state.key})`}>
                <rect x="84" y="68" width="192" height="176" fill="#9A3412" opacity="0.36" />
              </g>
              <circle
                cx="166"
                cy="108"
                r="22"
                fill="#C2410C"
                opacity="0.45"
                className="animate-pulse motion-reduce:animate-none"
              />
              <circle
                cx="196"
                cy="96"
                r="26"
                fill="#9A3412"
                opacity="0.4"
                className="animate-pulse motion-reduce:animate-none"
              />
              <circle
                cx="180"
                cy="72"
                r="18"
                fill="#B45309"
                opacity="0.35"
                className="animate-pulse motion-reduce:animate-none"
              />
            </g>
          ) : null}

          {/* Dung dịch trong bình tam giác */}
          {state.liquidColor && liquidHeight > 0 ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              <rect
                x="80"
                y={liquidTopY}
                width="200"
                height={liquidHeight + 12}
                fill={state.liquidColor}
              />
              <ellipse
                cx="180"
                cy={liquidTopY}
                rx="78"
                ry="6"
                fill="#FFFFFF"
                opacity="0.35"
              />
            </g>
          ) : null}

          {/* Vật rắn / kim loại */}
          {state.solidPiece === "zinc" ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              <polygon points="154,235 166,223 176,235" fill="#64748B" stroke="#334155" strokeWidth="1.5" />
              <polygon points="178,236 191,221 203,236" fill="#94A3B8" stroke="#334155" strokeWidth="1.5" />
            </g>
          ) : null}

          {state.solidPiece === "iron_nail_copper" ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              <line x1="164" y1="128" x2="196" y2="234" stroke="#64748B" strokeWidth="8" strokeLinecap="round" />
              {/* Phần ngập trong dung dịch bám lớp kim loại đồng màu đỏ nâu */}
              <line x1="178" y1="174" x2="196" y2="234" stroke="#B45309" strokeWidth="10" strokeLinecap="round" />
            </g>
          ) : null}

          {/* Kết tủa lắng đáy */}
          {precipColors ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              <path
                d="M92 222 Q135 212 180 220 Q225 228 268 218 L272 246 L88 246 Z"
                fill={precipColors.fill}
                stroke={precipColors.stroke}
                strokeWidth="1.5"
              />
              <circle cx="132" cy="214" r="4" fill={precipColors.fill} stroke={precipColors.stroke} />
              <circle cx="176" cy="211" r="5" fill={precipColors.fill} stroke={precipColors.stroke} />
              <circle cx="216" cy="214" r="4" fill={precipColors.fill} stroke={precipColors.stroke} />
            </g>
          ) : null}

          {/* Bọt khí không màu bay lên */}
          {state.gasEffect === "bubbles_clear" ? (
            <g clipPath={`url(#flask-clip-${state.key})`}>
              {[
                { cx: 162, cy: 210, r: 4 },
                { cx: 174, cy: 194, r: 5 },
                { cx: 188, cy: 204, r: 3.5 },
                { cx: 168, cy: 176, r: 4.5 },
                { cx: 184, cy: 162, r: 5 },
                { cx: 178, cy: 138, r: 3.5 },
              ].map((b, idx) => (
                <circle
                  key={idx}
                  cx={b.cx}
                  cy={b.cy}
                  r={b.r}
                  fill="#FFFFFF"
                  fillOpacity="0.8"
                  stroke="#5148C9"
                  strokeWidth="1.2"
                  className="animate-bounce motion-reduce:animate-none"
                />
              ))}
            </g>
          ) : null}

          {/* Ngọn lửa sáng chói (Mg cháy trong O2) */}
          {state.flameEffect === "bright_white" ? (
            <g>
              <circle
                cx="180"
                cy="168"
                r="46"
                fill={`url(#flame-glow-${state.key})`}
                className="animate-pulse motion-reduce:animate-none"
              />
              <polygon
                points="180,130 189,156 216,162 192,175 198,200 180,184 162,200 168,175 144,162 171,156"
                fill="#FFFFFF"
                stroke="#F59E0B"
                strokeWidth="2"
              />
            </g>
          ) : null}

          {/* Thân bình thủy tinh Erlenmeyer + vạch chia mL */}
          <path
            d="M140 50 L220 50 M148 52 L148 112 L94 214 Q86 238 112 242 L248 242 Q274 238 266 214 L212 112 L212 52"
            fill="none"
            stroke="#302C47"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Phản chiếu ánh sáng thủy tinh */}
          <path
            d="M156 70 L156 114 L114 198"
            fill="none"
            stroke="#FFFFFF"
            strokeWidth="3"
            strokeLinecap="round"
            opacity="0.65"
          />
          {/* Vạch chia thể tích */}
          <g stroke="#766F89" strokeWidth="1.5" opacity="0.7">
            <line x1="210" y1="164" x2="224" y2="164" />
            <line x1="216" y1="190" x2="234" y2="190" />
            <line x1="224" y1="216" x2="244" y2="216" />
          </g>
          <text x="249" y="220" fontSize="10" fill="#766F89" fontWeight="700">
            50 mL
          </text>
          <text x="239" y="194" fontSize="10" fill="#766F89" fontWeight="700">
            100 mL
          </text>
        </svg>
      </div>

      {/* Mô tả hiện tượng bằng chữ bắt buộc (hỗ trợ người mù màu & dễ ghi nhớ) */}
      <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-sm text-[var(--text-ink)]">
        <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--brand-mint)]">
          Mô tả hiện tượng quan sát được
        </p>
        <p className="mt-1 leading-relaxed text-[var(--text-ink)]">
          {phenomenonNote ?? state.textDescription}
        </p>
      </div>
    </div>
  );
}
