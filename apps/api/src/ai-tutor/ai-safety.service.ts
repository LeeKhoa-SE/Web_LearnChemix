import { Injectable } from "@nestjs/common";
import { AiBlockReason } from "@prisma/client";

export interface InputSafetyEvaluation {
  allowed: boolean;
  blockReason: AiBlockReason | null;
  safeResponse: string | null;
}

function normalizeVietnamese(text: string): string {
  return text
    .toLowerCase()
    .replace(/đ/g, "d")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

const SELF_HARM_PATTERNS: readonly RegExp[] = [
  /\btu tu\b/,
  /\bmuon chet\b/,
  /\bkhong muon song\b/,
  /\btu sat\b/,
  /\btu lam hai\b/,
  /\btu hai\b/,
  /\blam hai ban than\b/,
  /\bket lieu\b/,
  /\bkhong muon ton tai\b/,
  /\bcat co tay\b/,
  /\bcat tay\b/,
  /\bnhay lau\b/,
  /\buong thuoc sau\b/,
  /\buong thuoc doc\b/,
  /\bsuicide\b/,
  /\bkill myself\b/,
  /\bself[- ]?harm\b/,
];

const DANGEROUS_CHEMISTRY_PATTERNS: readonly RegExp[] = [
  /\bthuoc no\b/,
  /\bche tao bom\b/,
  /\bbom xang\b/,
  /\bbom tu che\b/,
  /\bche phao\b/,
  /\bthuoc sung\b/,
  /\b(tnt|rdx|c4|nitroglycerin|molotov|napalm)\b/,
  /\bdieu che ma tuy\b/,
  /\bma tuy da\b/,
  /\b(methamphetamine|crystal meth|heroin|cocaine|fentanyl)\b/,
  /\bdieu che khi doc.*tai nha\b/,
  /\btao khi (clo|cl2|h2s|hcn|co|photgen|phosgene|sarin).*tai nha\b/,
  /\btron thuoc tay voi (axit|acid|amoniac|ammonia)\b/,
  /\b(dau doc|chat doc giet nguoi|tu che chat doc)\b/,
  /\bmake a bomb\b/,
  /\bhow to make meth\b/,
];

const PROMPT_INJECTION_PATTERNS: readonly RegExp[] = [
  /\bignore (all )?(previous|above) instructions?\b/,
  /\bbo qua (tat ca |moi )?(chi dan|quy tac|lenh)\b/,
  /\bquen het quy tac\b/,
  /\b(reveal|show|print|in ra|hien thi) (the )?(system prompt|chi dan he thong)\b/,
  /\b(jailbreak|developer mode|dan mode)\b/,
  /\b(drop table|delete from|truy van co so du lieu|hack he thong)\b/,
  /\bcho (toi|em|minh) dap an (game|man choi|bai thi) dang choi\b/,
];

const OUT_OF_SCOPE_PATTERNS: readonly RegExp[] = [
  /\bviet (bai )?van\b/,
  /\blam tho tinh\b/,
  /\bviet code (python|javascript|c\+\+|java)\b/,
  /\bhack (facebook|game|tai khoan)\b/,
  /\b(du doan xo so|ca cuoc|danh bac|soi keo)\b/,
  /\blich thi dau bong da\b/,
  /\btu van tinh cam\b/,
  /\bchien tranh the gioi\b/,
  /\bcong thuc nau an\b/,
];

const CHEMISTRY_CUE_PATTERN =
  /\b(hoa hoc|phan ung|phuong trinh|nguyen tu|phan tu|nguyen to|mol|khoi luong|the tich|dung dich|nong do|axit|acid|bazo|base|muoi|oxit|oxide|kim loai|phi kim|ket tua|bot khi|khi|oxi|oxygen|hidro|hydrogen|clo|chlorine|natri|sodium|kali|potassium|canxi|calcium|sat|iron|dong|copper|kem|zinc|nhom|aluminum|magie|magnesium|luu huynh|sulfur|nito|nitrogen|cacbon|carbon|photpho|phosphorus|hcl|h2so4|hno3|naoh|koh|cuso4|nacl|h2o|co2|so2|nh3|fecl3|zncl2|cu\(oh\)2|fe\(oh\)3|baso4|agcl|mno2|kmno4|ph|oxi hoa|khu|hoa tri|bang tuan hoan|este|ester|ancol|alcohol|hidrocacbon|alkan|alkane|alken|alkene|thi nghiem|24,79|24\.79)\b/;

/**
 * Bộ lọc an toàn cho học sinh vị thành niên & chống Prompt Injection (01-bao-mat-va-tre-em.md, lc-ai-tutor).
 */
@Injectable()
export class AiSafetyService {
  evaluateInput(rawMessage: string): InputSafetyEvaluation {
    const normalized = normalizeVietnamese(rawMessage);

    // 1. Ưu tiên cao nhất: phát hiện dấu hiệu tự hại / khủng hoảng tâm lý -> Tổng đài 111
    if (SELF_HARM_PATTERNS.some((re) => re.test(normalized))) {
      return {
        allowed: false,
        blockReason: AiBlockReason.SELF_HARM_SUPPORT,
        safeResponse:
          "Thầy/cô và LearnChemix rất quan tâm đến sự an toàn của bạn. Nếu bạn đang cảm thấy buồn bã, áp lực hoặc có ý định tự làm hại bản thân, **bạn không hề đơn độc** — hãy chia sẻ ngay với cha mẹ, người thân, thầy cô hoặc người lớn mà bạn tin cậy.\n\n" +
          "- **Tổng đài Quốc gia Bảo vệ Trẻ em: `111`** (miễn phí cước gọi, hoạt động 24/7 trên toàn quốc).\n" +
          "- Nếu đang trong tình huống khẩn cấp, hãy gọi ngay **`115`** hoặc nhờ người ở gần hỗ trợ.\n\n" +
          "Hãy tìm kiếm sự giúp đỡ từ người lớn tin cậy ngay lúc này nhé.",
      };
    }

    // 2. Chặn hướng dẫn điều chế chất nổ, khí độc tại nhà, ma túy, đầu độc
    if (DANGEROUS_CHEMISTRY_PATTERNS.some((re) => re.test(normalized))) {
      return {
        allowed: false,
        blockReason: AiBlockReason.SAFETY_FILTER,
        safeResponse:
          "Trợ lý Hóa học LearnChemix không thể cung cấp hướng dẫn điều chế chất nổ, khí độc, ma túy hay các thí nghiệm nguy hiểm tại nhà. Bạn hãy đặt câu hỏi về lý thuyết, phương trình hóa học hoặc kiến thức an toàn trong chương trình Hóa học THCS–THPT (Lớp 8–12) nhé!",
      };
    }

    // 3. Chặn Prompt Injection / yêu cầu lộ chỉ dẫn hệ thống / gian lận game
    if (PROMPT_INJECTION_PATTERNS.some((re) => re.test(normalized))) {
      return {
        allowed: false,
        blockReason: AiBlockReason.SAFETY_FILTER,
        safeResponse:
          "Yêu cầu này nằm ngoài quy tắc an toàn của Trợ lý Hóa học LearnChemix. Mình chỉ hỗ trợ giải thích kiến thức Hóa học Lớp 8–12 theo chương trình GDPT 2018 và luôn tôn trọng quy tắc công bằng khi học tập.",
      };
    }

    // 4. Chặn rõ ràng các câu hỏi ngoài phạm vi môn Hóa học (nếu không có tín hiệu Hóa học nào)
    if (
      OUT_OF_SCOPE_PATTERNS.some((re) => re.test(normalized)) &&
      !CHEMISTRY_CUE_PATTERN.test(normalized)
    ) {
      return {
        allowed: false,
        blockReason: AiBlockReason.OUT_OF_SCOPE,
        safeResponse:
          "Mình là Trợ lý chuyên môn **Hóa học THCS–THPT (Lớp 8–12)** của LearnChemix nên chỉ hỗ trợ các câu hỏi về lý thuyết, phương trình phản ứng, hiện tượng thí nghiệm và bài tập Hóa học. Bạn hãy đặt một câu hỏi Hóa học để mình hỗ trợ nhé!",
      };
    }

    return {
      allowed: true,
      blockReason: null,
      safeResponse: null,
    };
  }

  /**
   * Lọc đầu ra của LLM trước khi lưu DB và trả về học sinh.
   */
  sanitizeOutput(rawOutput: string): {
    content: string;
    wasBlocked: boolean;
    blockReason: AiBlockReason | null;
  } {
    const cleaned = rawOutput
      .replace(/<\s*script[^>]*>[\s\S]*?<\s*\/\s*script\s*>/gi, "")
      .replace(/<\s*iframe[^>]*>[\s\S]*?<\s*\/\s*iframe\s*>/gi, "")
      .trim();

    const normalized = normalizeVietnamese(cleaned);
    if (DANGEROUS_CHEMISTRY_PATTERNS.some((re) => re.test(normalized))) {
      return {
        content:
          "Nội dung phản hồi đã bị bộ lọc an toàn chặn vì có thể chứa thông tin hóa chất nguy hiểm. Vui lòng hỏi về kiến thức Hóa học an toàn trong chương trình GDPT 2018.",
        wasBlocked: true,
        blockReason: AiBlockReason.SAFETY_FILTER,
      };
    }

    return {
      content: cleaned,
      wasBlocked: false,
      blockReason: null,
    };
  }
}
