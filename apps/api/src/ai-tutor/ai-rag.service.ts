import { Injectable } from "@nestjs/common";
import type { AiCitationDto } from "@learnchemix/api-contracts";
import { KnowledgeSourceType } from "@prisma/client";
import { PrismaService } from "../database/database.module";

export interface RetrievedKnowledgeChunk {
  chunkId: string;
  sourceType: "LESSON_SECTION" | "EXPERIMENT";
  sourceId: string;
  title: string;
  chunkText: string;
  snippet: string;
  href: string | null;
}

interface RawChunkSearchRow {
  id: string;
  source_type: KnowledgeSourceType;
  source_id: string;
  title: string;
  chunk_text: string;
  rank: number;
}

const VIETNAMESE_STOPWORDS = new Set([
  "la",
  "gi",
  "cua",
  "va",
  "cho",
  "hoi",
  "em",
  "minh",
  "toi",
  "ban",
  "hay",
  "giai",
  "thich",
  "ve",
  "nhu",
  "the",
  "nao",
  "tai",
  "sao",
  "co",
  "khong",
  "duoc",
  "trong",
  "voi",
  "mot",
  "cac",
  "khi",
  "phan",
  "ung",
  "chat",
  "dung",
  "dich",
  "che",
  "tong",
  "hop",
  "he",
  "vao",
  "nho",
  "mau",
  "hien",
  "tuong",
  "bao",
  "nhieu",
]);

function normalizeSubscriptsForFts(input: string): string {
  const map: Record<string, string> = {
    "₀": "0",
    "₁": "1",
    "₂": "2",
    "₃": "3",
    "₄": "4",
    "₅": "5",
    "₆": "6",
    "₇": "7",
    "₈": "8",
    "₉": "9",
  };
  return input.replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (c) => map[c] ?? c);
}

function buildOrTsQueryText(question: string): string | null {
  const normalized = normalizeSubscriptsForFts(question)
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ");

  const tokens = Array.from(
    new Set(
      normalized
        .split(/\s+/)
        .map((t) => t.trim())
        .filter((t) => t.length >= 2 && !VIETNAMESE_STOPWORDS.has(t)),
    ),
  ).slice(0, 12);

  if (tokens.length === 0) {
    return null;
  }

  return tokens.join(" | ");
}

function makeSnippet(text: string, maxLen = 220): string {
  const compact = text.replace(/\s+/g, " ").trim();
  if (compact.length <= maxLen) return compact;
  return `${compact.slice(0, maxLen - 1)}…`;
}

/**
 * Truy xuất RAG từ kho knowledge_chunks ĐÃ DUYỆT (is_approved = true)
 * bằng PostgreSQL Full-Text Search GIN (idx_knowledge_chunks_search_tsv_gin).
 */
@Injectable()
export class AiRagService {
  constructor(private readonly prisma: PrismaService) {}

  async retrieveApprovedChunks(params: {
    question: string;
    gradeId?: string | null;
    limit?: number;
  }): Promise<RetrievedKnowledgeChunk[]> {
    const limit = params.limit ?? 4;
    const orQuery = buildOrTsQueryText(params.question);
    if (!orQuery) {
      return [];
    }

    const rows = params.gradeId
      ? await this.prisma.$queryRaw<RawChunkSearchRow[]>`
          SELECT
            id,
            source_type,
            source_id,
            title,
            chunk_text,
            (
              ts_rank(search_tsv, to_tsquery('simple', ${orQuery}))
              + CASE WHEN grade_id = ${params.gradeId}::uuid THEN 0.15 ELSE 0 END
            ) AS rank
          FROM knowledge_chunks
          WHERE is_approved = true
            AND search_tsv @@ to_tsquery('simple', ${orQuery})
          ORDER BY rank DESC, updated_at DESC
          LIMIT ${limit}
        `
      : await this.prisma.$queryRaw<RawChunkSearchRow[]>`
          SELECT
            id,
            source_type,
            source_id,
            title,
            chunk_text,
            ts_rank(search_tsv, to_tsquery('simple', ${orQuery})) AS rank
          FROM knowledge_chunks
          WHERE is_approved = true
            AND search_tsv @@ to_tsquery('simple', ${orQuery})
          ORDER BY rank DESC, updated_at DESC
          LIMIT ${limit}
        `;

    if (rows.length === 0) {
      return [];
    }

    const hrefMap = await this.resolveHrefs(
      rows.map((r) => ({ sourceType: r.source_type, sourceId: r.source_id })),
    );

    return rows.map((r) => ({
      chunkId: r.id,
      sourceType: r.source_type,
      sourceId: r.source_id,
      title: r.title,
      chunkText: r.chunk_text,
      snippet: makeSnippet(r.chunk_text),
      href: hrefMap.get(`${r.source_type}:${r.source_id}`) ?? null,
    }));
  }

  async resolveCitationsByChunkIds(
    chunkIds: string[],
  ): Promise<Map<string, AiCitationDto>> {
    const uniqueIds = Array.from(new Set(chunkIds));
    if (uniqueIds.length === 0) {
      return new Map();
    }

    const chunks = await this.prisma.knowledgeChunk.findMany({
      where: {
        id: { in: uniqueIds },
        isApproved: true,
      },
      select: {
        id: true,
        sourceType: true,
        sourceId: true,
        title: true,
        chunkText: true,
      },
    });

    const hrefMap = await this.resolveHrefs(
      chunks.map((c) => ({ sourceType: c.sourceType, sourceId: c.sourceId })),
    );

    const map = new Map<string, AiCitationDto>();
    for (const c of chunks) {
      map.set(c.id, {
        chunkId: c.id,
        sourceType: c.sourceType,
        sourceId: c.sourceId,
        title: c.title,
        snippet: makeSnippet(c.chunkText),
        href: hrefMap.get(`${c.sourceType}:${c.sourceId}`) ?? null,
      });
    }
    return map;
  }

  private async resolveHrefs(
    refs: Array<{ sourceType: KnowledgeSourceType; sourceId: string }>,
  ): Promise<Map<string, string>> {
    const sectionIds = refs
      .filter((r) => r.sourceType === KnowledgeSourceType.LESSON_SECTION)
      .map((r) => r.sourceId);
    const experimentIds = refs
      .filter((r) => r.sourceType === KnowledgeSourceType.EXPERIMENT)
      .map((r) => r.sourceId);

    const [sections, experiments] = await Promise.all([
      sectionIds.length > 0
        ? this.prisma.lessonSection.findMany({
            where: { id: { in: sectionIds } },
            select: { id: true, lesson: { select: { slug: true } } },
          })
        : Promise.resolve([]),
      experimentIds.length > 0
        ? this.prisma.experiment.findMany({
            where: { id: { in: experimentIds } },
            select: { id: true, slug: true },
          })
        : Promise.resolve([]),
    ]);

    const map = new Map<string, string>();
    for (const s of sections) {
      map.set(
        `${KnowledgeSourceType.LESSON_SECTION}:${s.id}`,
        `/lessons/${s.lesson.slug}/read`,
      );
    }
    for (const e of experiments) {
      map.set(`${KnowledgeSourceType.EXPERIMENT}:${e.id}`, `/experiments/${e.slug}`);
    }
    return map;
  }
}
