import { describe, expect, it } from "vitest";
import {
  createTeacherAssignmentSchema,
  deterministicShuffleItems,
  escapeExcelFormulaCell,
} from "./groups-teachers";

describe("groups-teachers shared-validation & Excel formula safety", () => {
  it("thoát toàn bộ ký tự mở đầu công thức Excel (=, +, -, @, tab, cr) để chống Formula Injection", () => {
    expect(escapeExcelFormulaCell("=CMD|' /C calc'!A0")).toBe(
      "'=CMD|' /C calc'!A0",
    );
    expect(escapeExcelFormulaCell("+1+1")).toBe("'+1+1");
    expect(escapeExcelFormulaCell("-2+3")).toBe("'-2+3");
    expect(escapeExcelFormulaCell("@SUM(A1:A5)")).toBe("'@SUM(A1:A5)");
    expect(escapeExcelFormulaCell("\t=HYPERLINK()")).toBe("'\t=HYPERLINK()");
    expect(escapeExcelFormulaCell("Nguyễn Văn An")).toBe("Nguyễn Văn An");
  });

  it("xáo trộn xác định giữ nguyên phần tử và lặp lại kết quả giống hệt cùng seed", () => {
    const input = ["A", "B", "C", "D", "E"];
    const first = deterministicShuffleItems(input, "attempt-seed-123");
    const second = deterministicShuffleItems(input, "attempt-seed-123");
    expect(first).toEqual(second);
    expect([...first].sort()).toEqual([...input].sort());
  });

  it("hỗ trợ đủ 4 loại giao bài QUIZ, LESSON, GAME_LEVEL, EXPERIMENT (QD-22) và chặn trường lạ", () => {
    const ok = createTeacherAssignmentSchema.safeParse({
      groupId: "00000000-0000-4000-8000-000000000001",
      assignmentType: "EXPERIMENT",
      targetId: "00000000-0000-4000-8000-000000000002",
      title: "Quan sát thí nghiệm Zn + HCl",
      maxAttempts: 2,
      shuffleQuestions: true,
      shuffleOptions: true,
      showAnswersAfterDue: true,
    });
    expect(ok.success).toBe(true);

    const extra = createTeacherAssignmentSchema.safeParse({
      groupId: "00000000-0000-4000-8000-000000000001",
      assignmentType: "QUIZ",
      targetId: "00000000-0000-4000-8000-000000000002",
      title: "Bài tập",
      teacherId: "hack",
    });
    expect(extra.success).toBe(false);
  });
});
