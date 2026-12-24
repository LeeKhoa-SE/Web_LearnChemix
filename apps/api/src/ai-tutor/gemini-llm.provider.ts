import { Injectable, Logger, ServiceUnavailableException } from "@nestjs/common";
import { API_ERROR_CODES } from "@learnchemix/shared-validation";
import { EnvService } from "../config/env.module";
import type {
  LlmGenerateInput,
  LlmGenerateOutput,
  LlmProvider,
} from "./llm-provider.interface";

interface GeminiGenerateContentResponse {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string; thought?: boolean }>;
    };
    finishReason?: string;
  }>;
  usageMetadata?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
  };
  error?: {
    code?: number;
    message?: string;
  };
}

/**
 * Adapter Google Gemini API qua fetch gốc của Node (QD-15).
 * - Khóa GEMINI_API_KEY chỉ gửi qua header x-goog-api-key ở backend, không ghi log.
 * - Có AbortController timeout và hỗ trợ hủy ngang khi người dùng mở game.
 */
@Injectable()
export class GeminiLlmProvider implements LlmProvider {
  private readonly logger = new Logger(GeminiLlmProvider.name);

  constructor(private readonly env: EnvService) {}

  isConfigured(): boolean {
    return Boolean(this.env.geminiApiKey);
  }

  getModelName(): string {
    return this.env.geminiModel;
  }

  async generate(input: LlmGenerateInput): Promise<LlmGenerateOutput> {
    const apiKey = this.env.geminiApiKey;
    const model = this.env.geminiModel;

    if (!apiKey) {
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message:
          "Trợ lý AI chưa được cấu hình khóa API trên máy chủ. Vui lòng thử lại sau.",
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), input.timeoutMs);

    const onExternalAbort = () => controller.abort();
    if (input.abortSignal) {
      if (input.abortSignal.aborted) {
        clearTimeout(timer);
        controller.abort();
      } else {
        input.abortSignal.addEventListener("abort", onExternalAbort, {
          once: true,
        });
      }
    }

    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

    const contents = [
      ...input.history.map((turn) => ({
        role: turn.role,
        parts: [{ text: turn.text }],
      })),
      {
        role: "user",
        parts: [{ text: input.userPrompt }],
      },
    ];

    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          systemInstruction: {
            parts: [{ text: input.systemInstruction }],
          },
          contents,
          generationConfig: {
            temperature: 0.3,
            maxOutputTokens: 2048,
          },
          safetySettings: [
            { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_LOW_AND_ABOVE" },
            { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_LOW_AND_ABOVE" },
            {
              category: "HARM_CATEGORY_SEXUALLY_EXPLICIT",
              threshold: "BLOCK_LOW_AND_ABOVE",
            },
            {
              category: "HARM_CATEGORY_DANGEROUS_CONTENT",
              threshold: "BLOCK_LOW_AND_ABOVE",
            },
          ],
        }),
        signal: controller.signal,
      });

      const body = (await response
        .json()
        .catch(() => ({}))) as GeminiGenerateContentResponse;

      if (!response.ok) {
        this.logger.warn(
          `Gemini API trả lỗi HTTP ${response.status} cho model=${model}`,
        );
        throw new ServiceUnavailableException({
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message:
            "Trợ lý AI đang tạm bận hoặc mô hình chưa phản hồi. Vui lòng thử lại sau ít phút.",
        });
      }

      const firstCandidate = body.candidates?.[0];
      const text = (firstCandidate?.content?.parts ?? [])
        .filter((p) => !p.thought)
        .map((p) => p.text ?? "")
        .join("")
        .trim();

      if (!text) {
        throw new ServiceUnavailableException({
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message:
            "Trợ lý AI không thể tạo câu trả lời phù hợp cho yêu cầu này. Hãy thử diễn đạt lại câu hỏi Hóa học rõ hơn.",
        });
      }

      return {
        text,
        modelName: model,
        tokensIn: body.usageMetadata?.promptTokenCount ?? 0,
        tokensOut: body.usageMetadata?.candidatesTokenCount ?? 0,
      };
    } catch (error: unknown) {
      if (error instanceof ServiceUnavailableException) {
        throw error;
      }
      if (error instanceof Error && error.name === "AbortError") {
        throw new ServiceUnavailableException({
          code: API_ERROR_CODES.INTERNAL_ERROR,
          message:
            "Trợ lý AI phản hồi quá thời gian quy định. Vui lòng thử lại với câu hỏi ngắn gọn hơn.",
        });
      }
      this.logger.warn(
        `Lỗi kết nối Gemini API cho model=${model}: ${error instanceof Error ? error.name : "UnknownError"}`,
      );
      throw new ServiceUnavailableException({
        code: API_ERROR_CODES.INTERNAL_ERROR,
        message: "Không thể kết nối tới dịch vụ Trợ lý AI lúc này.",
      });
    } finally {
      clearTimeout(timer);
      if (input.abortSignal) {
        input.abortSignal.removeEventListener("abort", onExternalAbort);
      }
    }
  }
}
