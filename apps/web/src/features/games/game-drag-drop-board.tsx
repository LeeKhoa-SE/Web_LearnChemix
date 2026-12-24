"use client";

import * as React from "react";
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Hand, X } from "lucide-react";
import type {
  GameDropZoneDto,
  GameQuestionOptionPublicDto,
} from "@learnchemix/api-contracts";
import { Badge, ChemFormula } from "@learnchemix/ui";

export interface DragDropBoardProps {
  options: GameQuestionOptionPublicDto[];
  zones: GameDropZoneDto[];
  /** Bản đồ optionId -> zoneId hiện tại */
  placements: Record<string, string>;
  onChangePlacements: (next: Record<string, string>) => void;
  disabled?: boolean;
}

function DraggableOptionCard({
  option,
  isSelected,
  placedZoneLabel,
  disabled,
  onToggleSelect,
}: {
  option: GameQuestionOptionPublicDto;
  isSelected: boolean;
  placedZoneLabel: string | null;
  disabled: boolean;
  onToggleSelect: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: option.id,
      disabled,
    });

  const style: React.CSSProperties = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.65 : 1,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={
        isSelected
          ? "flex min-h-[52px] items-center justify-between gap-2 rounded-xl border-2 border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] px-3 py-2 shadow-xs"
          : "flex min-h-[52px] items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
      }
    >
      <button
        type="button"
        disabled={disabled}
        onClick={onToggleSelect}
        aria-pressed={isSelected}
        className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--brand-periwinkle)] disabled:cursor-not-allowed"
      >
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-[var(--text-ink)]">
            {option.label}
          </span>
          {option.chemicalFormula ? (
            <span className="mt-0.5 block text-xs text-[var(--text-soft)]">
              <ChemFormula expression={option.chemicalFormula} />
            </span>
          ) : null}
          {placedZoneLabel ? (
            <span className="mt-1 inline-block max-w-full">
              <Badge variant="mint" className="max-w-full whitespace-normal">
                Đã đặt: {placedZoneLabel}
              </Badge>
            </span>
          ) : null}
        </span>
      </button>

      <button
        type="button"
        disabled={disabled}
        aria-label={`Kéo thả ${option.label}`}
        {...listeners}
        {...attributes}
        className="inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-grab items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-soft)] hover:text-[var(--text-ink)] active:cursor-grabbing disabled:cursor-not-allowed"
      >
        <GripVertical className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}

function DroppableZoneCard({
  zone,
  placedOptions,
  hasSelectedOption,
  disabled,
  onTapZone,
  onRemoveOption,
}: {
  zone: GameDropZoneDto;
  placedOptions: GameQuestionOptionPublicDto[];
  hasSelectedOption: boolean;
  disabled: boolean;
  onTapZone: () => void;
  onRemoveOption: (optionId: string) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: zone.id,
    disabled,
  });

  return (
    <div
      ref={setNodeRef}
      data-drop-zone={zone.id}
      className={
        isOver
          ? "rounded-2xl border-2 border-dashed border-[var(--brand-periwinkle)] bg-[var(--tint-periwinkle)] p-3.5 transition-colors"
          : hasSelectedOption
            ? "rounded-2xl border-2 border-dashed border-[var(--brand-mint)] bg-[var(--tint-mint)]/40 p-3.5 transition-colors"
            : "rounded-2xl border-2 border-dashed border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5 transition-colors"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-extrabold text-[var(--text-ink)]">
          {zone.label}
        </p>
        {hasSelectedOption ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onTapZone}
            className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-xl bg-[var(--brand-periwinkle)] px-3 py-1.5 text-xs font-bold text-white"
          >
            <Hand className="h-3.5 w-3.5" aria-hidden="true" />
            Đặt vào vùng này
          </button>
        ) : (
          <span className="text-xs font-semibold text-[var(--text-soft)]">
            Kéo thả hoặc chạm chọn mục để đặt
          </span>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        {placedOptions.length === 0 ? (
          <p className="text-xs text-[var(--text-soft)]">
            Chưa có hóa chất / dụng cụ nào trong vùng này.
          </p>
        ) : (
          placedOptions.map((opt) => (
            <span
              key={opt.id}
              className="inline-flex min-h-[44px] max-w-full items-center gap-2 break-words rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-bold text-[var(--text-ink)]"
            >
              <span>{opt.label}</span>
              <button
                type="button"
                disabled={disabled}
                onClick={() => onRemoveOption(opt.id)}
                aria-label={`Bỏ ${opt.label} khỏi ${zone.label}`}
                className="inline-flex h-6 w-6 cursor-pointer items-center justify-center rounded-full bg-[var(--bg-canvas)] text-[var(--text-soft)] hover:text-rose-600"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </span>
          ))
        )}
      </div>
    </div>
  );
}

/**
 * Bảng tương tác kéo-thả cho bước DRAG_DROP_REAGENT & DRAG_DROP_APPARATUS:
 * - Hỗ trợ dnd-kit với chuột (PointerSensor), cảm ứng (TouchSensor), bàn phím (KeyboardSensor).
 * - Bắt buộc có thêm chế độ chạm-chọn rồi chạm-vùng-thả cho mobile 360px & trợ năng (QD-10).
 */
export function GameDragDropBoard({
  options,
  zones,
  placements,
  onChangePlacements,
  disabled = false,
}: DragDropBoardProps) {
  const [selectedOptionId, setSelectedOptionId] = React.useState<string | null>(
    null,
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 6 },
    }),
    useSensor(KeyboardSensor),
  );

  const zoneLabelMap = React.useMemo(
    () => new Map(zones.map((z) => [z.id, z.label])),
    [zones],
  );

  const handlePlace = (optionId: string, zoneId: string) => {
    onChangePlacements({
      ...placements,
      [optionId]: zoneId,
    });
    setSelectedOptionId(null);
  };

  const handleRemove = (optionId: string) => {
    const next = { ...placements };
    delete next[optionId];
    onChangePlacements(next);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over) return;
    const optionId = String(active.id);
    const zoneId = String(over.id);
    if (zoneLabelMap.has(zoneId)) {
      handlePlace(optionId, zoneId);
    }
  };

  const selectedOption = selectedOptionId
    ? (options.find((o) => o.id === selectedOptionId) ?? null)
    : null;

  return (
    <DndContext sensors={sensors} onDragEnd={handleDragEnd}>
      <div className="space-y-4">
        <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--tint-periwinkle)]/50 px-3.5 py-2.5 text-xs font-semibold text-[var(--text-ink)]">
          {selectedOption ? (
            <span>
              Đang chọn: <strong>{selectedOption.label}</strong> — chạm nút{" "}
              <strong>“Đặt vào vùng này”</strong> ở vùng đích tương ứng bên dưới.
            </span>
          ) : (
            <span>
              Mẹo: Kéo nút tay cầm để thả vào vùng đích, hoặc{" "}
              <strong>chạm chọn</strong> một thẻ rồi chạm vùng thả (hỗ trợ tốt trên
              điện thoại &amp; bàn phím).
            </span>
          )}
        </div>

        <div className="space-y-2">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-soft)]">
            Khay hóa chất / dụng cụ ({options.length})
          </p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {options.map((opt) => {
              const placedZoneId = placements[opt.id];
              return (
                <DraggableOptionCard
                  key={opt.id}
                  option={opt}
                  isSelected={selectedOptionId === opt.id}
                  placedZoneLabel={
                    placedZoneId ? (zoneLabelMap.get(placedZoneId) ?? null) : null
                  }
                  disabled={disabled}
                  onToggleSelect={() =>
                    setSelectedOptionId((prev) =>
                      prev === opt.id ? null : opt.id,
                    )
                  }
                />
              );
            })}
          </div>
        </div>

        <div className="space-y-2.5">
          <p className="text-xs font-extrabold uppercase tracking-wide text-[var(--text-soft)]">
            Vùng đặt trên bàn thí nghiệm ({zones.length})
          </p>
          <div className="grid grid-cols-1 gap-3">
            {zones.map((zone) => {
              const placedOptions = options.filter(
                (o) => placements[o.id] === zone.id,
              );
              return (
                <DroppableZoneCard
                  key={zone.id}
                  zone={zone}
                  placedOptions={placedOptions}
                  hasSelectedOption={selectedOptionId !== null}
                  disabled={disabled}
                  onTapZone={() => {
                    if (selectedOptionId) {
                      handlePlace(selectedOptionId, zone.id);
                    }
                  }}
                  onRemoveOption={handleRemove}
                />
              );
            })}
          </div>
        </div>
      </div>
    </DndContext>
  );
}
