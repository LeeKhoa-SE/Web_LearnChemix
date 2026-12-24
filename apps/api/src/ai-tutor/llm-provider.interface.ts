export const LLM_PROVIDER = Symbol("LLM_PROVIDER");

export interface LlmHistoryTurn {
  role: "user" | "model";
  text: string;
}

export interface LlmGenerateInput {
  systemInstruction: string;
  history: LlmHistoryTurn[];
  userPrompt: string;
  timeoutMs: number;
  abortSignal?: AbortSignal;
}

export interface LlmGenerateOutput {
  text: string;
  modelName: string;
  tokensIn: number;
  tokensOut: number;
}

/**
 * Interface chung cho nhà cung cấp LLM (QD-15, lc-ai-tutor).
 * Giúp dễ kiểm thử bằng mock trong test và thay đổi nhà cung cấp mà không sửa nghiệp vụ AI Tutor.
 */
export interface LlmProvider {
  isConfigured(): boolean;
  getModelName(): string;
  generate(input: LlmGenerateInput): Promise<LlmGenerateOutput>;
}
