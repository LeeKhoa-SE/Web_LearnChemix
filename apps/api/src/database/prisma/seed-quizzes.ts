import {
  AccessTier,
  GradeCode,
  PrismaClient,
  QuestionDifficulty,
  QuizDifficultyFilter,
  QuizOptionKey,
  QuizSource,
  QuizStatus,
  QuizVisibility,
} from "@prisma/client";

interface SeedBankOption {
  optionKey: QuizOptionKey;
  contentText: string;
  isCorrect: boolean;
  sortOrder: number;
}

interface SeedBankQuestion {
  id: string;
  gradeCode: GradeCode;
  topicSlug: string;
  difficulty: QuestionDifficulty;
  accessTier: AccessTier;
  isApproved: boolean;
  promptMarkdown: string;
  explanationMarkdown: string;
  options: readonly SeedBankOption[];
}

const DEMO_CURATED_QUIZ_ID = "00000000-0000-4000-8210-000000000001";

const DEMO_BANK_QUESTIONS: readonly SeedBankQuestion[] = [
  // ======================= LỚP 8 (8 câu: 7 duyệt + 1 nháp) =======================
  {
    id: "00000000-0000-4000-8200-000000000001",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Ở điều kiện chuẩn (25 °C và 1 bar theo GDPT 2018), 1 mol chất khí bất kỳ chiếm thể tích bao nhiêu?",
    explanationMarkdown:
      "Theo Chương trình GDPT 2018, ở điều kiện chuẩn (25 °C, 1 bar), thể tích mol của mọi chất khí đều bằng 24,79 L/mol.",
    options: [
      { optionKey: "A", contentText: "24,79 L", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "22,40 L", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "24,00 L", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "12,395 L", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000002",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Tên gọi đúng theo danh pháp IUPAC tiếng Anh (GDPT 2018) của dung dịch HCl là gì?",
    explanationMarkdown:
      "Theo danh pháp GDPT 2018, HCl ở dạng dung dịch được gọi là hydrochloric acid.",
    options: [
      { optionKey: "A", contentText: "Hydrochloric acid", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Sulfuric acid", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Nitric acid", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Sodium chloride", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000003",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Cho viên zinc (Zn) vào dung dịch hydrochloric acid (HCl) dư. Khí thoát ra không màu, nhẹ hơn không khí là khí nào?",
    explanationMarkdown:
      "Phản ứng: Zn + 2HCl -> ZnCl2 + H2↑. Khí sinh ra là hydrogen (H2).",
    options: [
      { optionKey: "A", contentText: "Hydrogen (H2)", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Oxygen (O2)", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Chlorine (Cl2)", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Carbon dioxide (CO2)", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000004",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Phương trình hóa học nào sau đây đã được cân bằng đúng khi đốt cháy magnesium trong khí oxygen?",
    explanationMarkdown:
      "Cân bằng nguyên tố Mg và O ở hai vế: 2Mg + O2 -> 2MgO (2 nguyên tử Mg, 2 nguyên tử O mỗi vế).",
    options: [
      { optionKey: "A", contentText: "Mg + O2 -> MgO", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "2Mg + O2 -> 2MgO", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "2Mg + 2O2 -> 2MgO", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Mg + 2O2 -> MgO2", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000005",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Cho 6,5 gam zinc (M = 65 g/mol) tác dụng hoàn toàn với dung dịch hydrochloric acid dư. Thể tích khí hydrogen thu được ở điều kiện chuẩn (25 °C, 1 bar) là bao nhiêu?",
    explanationMarkdown:
      "n(Zn) = 6,5 / 65 = 0,1 mol. Theo phương trình Zn + 2HCl -> ZnCl2 + H2↑, n(H2) = 0,1 mol => V(H2) = 0,1 × 24,79 = 2,479 L.",
    options: [
      { optionKey: "A", contentText: "2,479 L", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "4,958 L", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "1,2395 L", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "2,240 L", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000006",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Đốt cháy hoàn toàn 4,8 gam magnesium (M = 24 g/mol) trong khí oxygen dư. Khối lượng magnesium oxide (MgO, M = 40 g/mol) tạo thành là bao nhiêu?",
    explanationMarkdown:
      "n(Mg) = 4,8 / 24 = 0,2 mol. Theo 2Mg + O2 -> 2MgO, n(MgO) = 0,2 mol => m(MgO) = 0,2 × 40 = 8,0 gam.",
    options: [
      { optionKey: "A", contentText: "4,0 gam", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "8,0 gam", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "16,0 gam", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "6,4 gam", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000007",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.HIGH_APPLICATION,
    accessTier: AccessTier.PREMIUM,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Hòa tan hoàn toàn 5,4 gam aluminium (M = 27 g/mol) trong dung dịch hydrochloric acid dư. Thể tích khí hydrogen thu được ở điều kiện chuẩn (25 °C, 1 bar) là bao nhiêu?",
    explanationMarkdown:
      "n(Al) = 5,4 / 27 = 0,2 mol. Theo 2Al + 6HCl -> 2AlCl3 + 3H2↑, n(H2) = 1,5 × 0,2 = 0,3 mol => V(H2) = 0,3 × 24,79 = 7,437 L.",
    options: [
      { optionKey: "A", contentText: "4,958 L", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "7,437 L", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "6,720 L", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "2,479 L", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000008",
    gradeCode: GradeCode.GRADE_8,
    topicSlug: "phan-ung-hoa-hoc-va-mol-lop-8",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: false,
    promptMarkdown:
      "[DEMO-DRAFT] Câu hỏi nháp chưa duyệt về định luật bảo toàn khối lượng (không được xuất hiện trong Quiz ngẫu nhiên).",
    explanationMarkdown:
      "Bản nháp dùng kiểm chứng hệ thống chỉ sinh đề từ các câu đã duyệt is_approved = true.",
    options: [
      { optionKey: "A", contentText: "Tổng khối lượng chất sản phẩm bằng tổng khối lượng chất tham gia", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Tổng số phân tử luôn không đổi", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Tổng thể tích khí luôn không đổi", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Khối lượng sản phẩm luôn lớn hơn", isCorrect: false, sortOrder: 4 },
    ],
  },

  // ======================= LỚP 9 (6 câu) =======================
  {
    id: "00000000-0000-4000-8200-000000000009",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Kết tủa copper(II) hydroxide (Cu(OH)2) tạo thành khi cho dung dịch NaOH vào dung dịch CuSO4 có màu gì?",
    explanationMarkdown:
      "Phản ứng CuSO4 + 2NaOH -> Cu(OH)2↓ + Na2SO4 tạo kết tủa copper(II) hydroxide màu xanh lam.",
    options: [
      { optionKey: "A", contentText: "Xanh lam", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Trắng", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Nâu đỏ", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Vàng nhạt", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000010",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Dung dịch sodium hydroxide (NaOH) làm giấy quỳ tím chuyển sang màu nào?",
    explanationMarkdown:
      "Sodium hydroxide là base tan (kiềm), dung dịch có pH > 7 nên làm quỳ tím hóa xanh.",
    options: [
      { optionKey: "A", contentText: "Màu đỏ", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "Màu xanh", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "Không đổi màu", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Mất màu hoàn toàn", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000011",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Cho calcium carbonate (CaCO3) tác dụng với dung dịch hydrochloric acid (HCl). Hiện tượng quan sát được là gì?",
    explanationMarkdown:
      "Phản ứng CaCO3 + 2HCl -> CaCl2 + CO2↑ + H2O làm chất rắn tan dần và sủi bọt khí carbon dioxide không màu.",
    options: [
      { optionKey: "A", contentText: "Chất rắn tan dần, xuất hiện bọt khí không màu (CO2)", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Tạo kết tủa xanh lam", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Xuất hiện khí màu vàng lục", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Không có hiện tượng gì xảy ra", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000012",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Hòa tan bột copper(II) oxide (CuO) màu đen vào dung dịch sulfuric acid (H2SO4) loãng dư. Dung dịch thu được có màu gì?",
    explanationMarkdown:
      "CuO + H2SO4 -> CuSO4 + H2O. Muối copper(II) sulfate tan tạo dung dịch màu xanh lam.",
    options: [
      { optionKey: "A", contentText: "Không màu", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "Màu vàng nâu", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Màu xanh lam", isCorrect: true, sortOrder: 3 },
      { optionKey: "D", contentText: "Màu hồng cánh sen", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000013",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Cho dung dịch chứa 16,0 gam copper(II) sulfate (M = 160 g/mol) tác dụng với dung dịch sodium hydroxide dư. Khối lượng kết tủa Cu(OH)2 (M = 98 g/mol) thu được là bao nhiêu?",
    explanationMarkdown:
      "n(CuSO4) = 16,0 / 160 = 0,1 mol. Theo CuSO4 + 2NaOH -> Cu(OH)2↓ + Na2SO4, n(Cu(OH)2) = 0,1 mol => m = 0,1 × 98 = 9,8 gam.",
    options: [
      { optionKey: "A", contentText: "9,8 gam", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "4,9 gam", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "19,6 gam", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "8,0 gam", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000014",
    gradeCode: GradeCode.GRADE_9,
    topicSlug: "base-oxide-va-muoi-lop-9",
    difficulty: QuestionDifficulty.HIGH_APPLICATION,
    accessTier: AccessTier.PREMIUM,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Hòa tan hoàn toàn 10,0 gam calcium carbonate (M = 100 g/mol) trong dung dịch hydrochloric acid dư. Thể tích khí carbon dioxide thu được ở điều kiện chuẩn (25 °C, 1 bar) là bao nhiêu?",
    explanationMarkdown:
      "n(CaCO3) = 10,0 / 100 = 0,1 mol. Theo CaCO3 + 2HCl -> CaCl2 + CO2↑ + H2O, n(CO2) = 0,1 mol => V(CO2) = 0,1 × 24,79 = 2,479 L.",
    options: [
      { optionKey: "A", contentText: "2,240 L", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "2,479 L", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "4,958 L", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "1,2395 L", isCorrect: false, sortOrder: 4 },
    ],
  },

  // ======================= LỚP 10 (5 câu: 4 duyệt + 1 nháp) =======================
  {
    id: "00000000-0000-4000-8200-000000000015",
    gradeCode: GradeCode.GRADE_10,
    topicSlug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Trong hợp chất manganese(IV) oxide (MnO2), số oxi hóa của nguyên tố manganese (Mn) là bao nhiêu?",
    explanationMarkdown:
      "Số oxi hóa của oxygen trong oxide là -2. Đặt số oxi hóa của Mn là x: x + 2 × (-2) = 0 => x = +4.",
    options: [
      { optionKey: "A", contentText: "+2", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "+4", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "+6", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "+7", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000016",
    gradeCode: GradeCode.GRADE_10,
    topicSlug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Trong phản ứng 2Fe + 3Cl2 -> 2FeCl3 (t°), vai trò của khí chlorine (Cl2) là gì?",
    explanationMarkdown:
      "Số oxi hóa của Cl giảm từ 0 trong Cl2 xuống -1 trong iron(III) chloride (FeCl3), nên Cl2 nhận electron và là chất oxi hóa.",
    options: [
      { optionKey: "A", contentText: "Chất oxi hóa", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Chất khử", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Môi trường trung tính", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Chất xúc tác", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000017",
    gradeCode: GradeCode.GRADE_10,
    topicSlug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Đun nóng 8,7 gam manganese(IV) oxide (MnO2, M = 87 g/mol) với dung dịch hydrochloric acid đặc dư. Thể tích khí chlorine (Cl2) sinh ra ở điều kiện chuẩn (25 °C, 1 bar) là bao nhiêu?",
    explanationMarkdown:
      "n(MnO2) = 8,7 / 87 = 0,1 mol. Theo MnO2 + 4HCl -> MnCl2 + Cl2↑ + 2H2O, n(Cl2) = 0,1 mol => V(Cl2) = 0,1 × 24,79 = 2,479 L.",
    options: [
      { optionKey: "A", contentText: "2,479 L", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "4,958 L", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "9,916 L", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "2,240 L", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000018",
    gradeCode: GradeCode.GRADE_10,
    topicSlug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
    difficulty: QuestionDifficulty.HIGH_APPLICATION,
    accessTier: AccessTier.PREMIUM,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Đốt cháy hoàn toàn 11,2 gam iron (Fe, M = 56 g/mol) trong bình chứa khí chlorine (Cl2) dư. Khối lượng muối iron(III) chloride (FeCl3, M = 162,5 g/mol) thu được là bao nhiêu?",
    explanationMarkdown:
      "n(Fe) = 11,2 / 56 = 0,2 mol. Theo 2Fe + 3Cl2 -> 2FeCl3, n(FeCl3) = 0,2 mol => m(FeCl3) = 0,2 × 162,5 = 32,5 gam.",
    options: [
      { optionKey: "A", contentText: "25,4 gam", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "32,5 gam", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "16,25 gam", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "48,75 gam", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000019",
    gradeCode: GradeCode.GRADE_10,
    topicSlug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: false,
    promptMarkdown:
      "[DEMO-DRAFT] Câu hỏi nháp Lớp 10 về nhóm Halogen chưa duyệt.",
    explanationMarkdown: "Bản nháp chờ biên tập viên chuyên môn duyệt.",
    options: [
      { optionKey: "A", contentText: "Fluorine (F2)", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Chlorine (Cl2)", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Bromine (Br2)", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Iodine (I2)", isCorrect: false, sortOrder: 4 },
    ],
  },

  // ======================= LỚP 11 (4 câu) =======================
  {
    id: "00000000-0000-4000-8200-000000000020",
    gradeCode: GradeCode.GRADE_11,
    topicSlug: "can-bang-hoa-hoc-va-nitrogen-lop-11",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Ở 25 °C, dung dịch có môi trường acid khi giá trị pH thỏa mãn điều kiện nào?",
    explanationMarkdown:
      "Ở 25 °C: pH < 7 là môi trường acid, pH = 7 là trung tính, pH > 7 là môi trường base.",
    options: [
      { optionKey: "A", contentText: "pH < 7", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "pH = 7", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "pH > 7", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "pH = 14", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000021",
    gradeCode: GradeCode.GRADE_11,
    topicSlug: "can-bang-hoa-hoc-va-nitrogen-lop-11",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Xét cân bằng tổng hợp ammonia: N2(g) + 3H2(g) ⇌ 2NH3(g) (ΔrH°298 = -91,8 kJ). Khi tăng áp suất chung của hệ, cân bằng chuyển dịch theo chiều nào?",
    explanationMarkdown:
      "Chiều thuận giảm số mol khí từ 4 mol (1 N2 + 3 H2) xuống 2 mol NH3. Theo nguyên lý Le Chatelier, tăng áp suất làm cân bằng chuyển dịch theo chiều thuận.",
    options: [
      { optionKey: "A", contentText: "Chiều thuận (tạo thêm NH3)", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Chiều nghịch (phân hủy NH3)", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Không chuyển dịch", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Phản ứng dừng hẳn", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000022",
    gradeCode: GradeCode.GRADE_11,
    topicSlug: "can-bang-hoa-hoc-va-nitrogen-lop-11",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Tính pH của dung dịch hydrochloric acid (HCl) có nồng độ 0,01 M (coi HCl điện li hoàn toàn ở 25 °C).",
    explanationMarkdown:
      "HCl -> H+ + Cl-, do đó [H+] = 0,01 M = 10^-2 M => pH = -lg(10^-2) = 2.",
    options: [
      { optionKey: "A", contentText: "pH = 1", isCorrect: false, sortOrder: 1 },
      { optionKey: "B", contentText: "pH = 2", isCorrect: true, sortOrder: 2 },
      { optionKey: "C", contentText: "pH = 12", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "pH = 0,01", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000023",
    gradeCode: GradeCode.GRADE_11,
    topicSlug: "can-bang-hoa-hoc-va-nitrogen-lop-11",
    difficulty: QuestionDifficulty.HIGH_APPLICATION,
    accessTier: AccessTier.PREMIUM,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Trong cân bằng 2SO2(g) + O2(g) ⇌ 2SO3(g) (ΔrH°298 < 0), yếu tố nào sau đây KHÔNG làm chuyển dịch vị trí cân bằng hóa học?",
    explanationMarkdown:
      "Chất xúc tác (như V2O5) làm tăng đồng đều tốc độ phản ứng thuận và nghịch, giúp hệ nhanh đạt cân bằng nhưng không làm chuyển dịch cân bằng.",
    options: [
      { optionKey: "A", contentText: "Thêm chất xúc tác V2O5", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Tăng áp suất chung của hệ", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Hạ nhiệt độ của hệ phản ứng", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Tăng nồng độ khí oxygen (O2)", isCorrect: false, sortOrder: 4 },
    ],
  },

  // ======================= LỚP 12 (3 câu) =======================
  {
    id: "00000000-0000-4000-8200-000000000024",
    gradeCode: GradeCode.GRADE_12,
    topicSlug: "ester-lipid-va-kim-loai-lop-12",
    difficulty: QuestionDifficulty.RECOGNITION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Công thức cấu tạo thu gọn của ester ethyl acetate là gì?",
    explanationMarkdown:
      "Ethyl acetate được tạo từ acetic acid (CH3COOH) và ethanol (C2H5OH), có công thức CH3COOC2H5.",
    options: [
      { optionKey: "A", contentText: "CH3COOC2H5", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "HCOOCH3", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "CH3COOCH3", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "C2H5COOCH3", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000025",
    gradeCode: GradeCode.GRADE_12,
    topicSlug: "ester-lipid-va-kim-loai-lop-12",
    difficulty: QuestionDifficulty.UNDERSTANDING,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Khi đun nóng ethyl acetate (CH3COOC2H5) với dung dịch sodium hydroxide (NaOH) dư (phản ứng xà phòng hóa), hai sản phẩm thu được là gì?",
    explanationMarkdown:
      "CH3COOC2H5 + NaOH -> CH3COONa + C2H5OH (sodium acetate và ethanol).",
    options: [
      { optionKey: "A", contentText: "Sodium acetate (CH3COONa) và ethanol (C2H5OH)", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "Acetic acid (CH3COOH) và methanol (CH3OH)", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "Sodium formate (HCOONa) và ethanol (C2H5OH)", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "Sodium acetate (CH3COONa) và nước (H2O)", isCorrect: false, sortOrder: 4 },
    ],
  },
  {
    id: "00000000-0000-4000-8200-000000000026",
    gradeCode: GradeCode.GRADE_12,
    topicSlug: "ester-lipid-va-kim-loai-lop-12",
    difficulty: QuestionDifficulty.APPLICATION,
    accessTier: AccessTier.FREE,
    isApproved: true,
    promptMarkdown:
      "[DEMO] Xà phòng hóa hoàn toàn 8,8 gam ethyl acetate (CH3COOC2H5, M = 88 g/mol) bằng dung dịch sodium hydroxide dư. Khối lượng muối sodium acetate (CH3COONa, M = 82 g/mol) thu được là bao nhiêu?",
    explanationMarkdown:
      "n(CH3COOC2H5) = 8,8 / 88 = 0,1 mol. Theo CH3COOC2H5 + NaOH -> CH3COONa + C2H5OH, n(CH3COONa) = 0,1 mol => m = 0,1 × 82 = 8,2 gam.",
    options: [
      { optionKey: "A", contentText: "8,2 gam", isCorrect: true, sortOrder: 1 },
      { optionKey: "B", contentText: "6,8 gam", isCorrect: false, sortOrder: 2 },
      { optionKey: "C", contentText: "4,6 gam", isCorrect: false, sortOrder: 3 },
      { optionKey: "D", contentText: "16,4 gam", isCorrect: false, sortOrder: 4 },
    ],
  },
];

export async function seedQuestionBankAndDemoQuizzes(
  prisma: PrismaClient,
  demoAuthorId: string,
): Promise<{ questionBankCount: number; quizCount: number }> {
  const grades = await prisma.grade.findMany();
  const gradeByCode = new Map(grades.map((g) => [g.code, g]));

  const grade11 = gradeByCode.get(GradeCode.GRADE_11);
  const grade12 = gradeByCode.get(GradeCode.GRADE_12);
  if (grade11) {
    await prisma.topic.upsert({
      where: { slug: "can-bang-hoa-hoc-va-nitrogen-lop-11" },
      update: {
        title: "Cân bằng hóa học, pH và hợp chất của Nitrogen",
        description:
          "Nguyên lý chuyển dịch cân bằng Le Chatelier, thang pH ở 25 °C và tổng hợp ammonia.",
        moleculeIconCode: "NH3",
        sortOrder: 1,
        isActive: true,
      },
      create: {
        gradeId: grade11.id,
        slug: "can-bang-hoa-hoc-va-nitrogen-lop-11",
        title: "Cân bằng hóa học, pH và hợp chất của Nitrogen",
        description:
          "Nguyên lý chuyển dịch cân bằng Le Chatelier, thang pH ở 25 °C và tổng hợp ammonia.",
        moleculeIconCode: "NH3",
        sortOrder: 1,
        isActive: true,
      },
    });
  }
  if (grade12) {
    await prisma.topic.upsert({
      where: { slug: "ester-lipid-va-kim-loai-lop-12" },
      update: {
        title: "Ester – Lipid và phản ứng xà phòng hóa",
        description:
          "Danh pháp IUPAC ester, tính chất hóa học đặc trưng và bài toán xà phòng hóa.",
        moleculeIconCode: "C4H8O2",
        sortOrder: 1,
        isActive: true,
      },
      create: {
        gradeId: grade12.id,
        slug: "ester-lipid-va-kim-loai-lop-12",
        title: "Ester – Lipid và phản ứng xà phòng hóa",
        description:
          "Danh pháp IUPAC ester, tính chất hóa học đặc trưng và bài toán xà phòng hóa.",
        moleculeIconCode: "C4H8O2",
        sortOrder: 1,
        isActive: true,
      },
    });
  }

  const topics = await prisma.topic.findMany();
  const topicBySlug = new Map(topics.map((t) => [t.slug, t]));

  for (const q of DEMO_BANK_QUESTIONS) {
    const grade = gradeByCode.get(q.gradeCode);
    const topic = topicBySlug.get(q.topicSlug);
    if (!grade || !topic) {
      throw new Error(
        `Không tìm thấy grade/topic cho câu hỏi seed ${q.id} (${q.gradeCode}/${q.topicSlug}).`,
      );
    }

    await prisma.questionBank.upsert({
      where: { id: q.id },
      update: {
        gradeId: grade.id,
        topicId: topic.id,
        difficulty: q.difficulty,
        accessTier: q.accessTier,
        promptMarkdown: q.promptMarkdown,
        explanationMarkdown: q.explanationMarkdown,
        isApproved: q.isApproved,
        isActive: true,
      },
      create: {
        id: q.id,
        gradeId: grade.id,
        topicId: topic.id,
        difficulty: q.difficulty,
        accessTier: q.accessTier,
        promptMarkdown: q.promptMarkdown,
        explanationMarkdown: q.explanationMarkdown,
        isApproved: q.isApproved,
        isActive: true,
        createdBy: demoAuthorId,
      },
    });

    for (const opt of q.options) {
      await prisma.questionBankOption.upsert({
        where: {
          bankQuestionId_optionKey: {
            bankQuestionId: q.id,
            optionKey: opt.optionKey,
          },
        },
        update: {
          contentText: opt.contentText,
          isCorrect: opt.isCorrect,
          sortOrder: opt.sortOrder,
        },
        create: {
          bankQuestionId: q.id,
          optionKey: opt.optionKey,
          contentText: opt.contentText,
          isCorrect: opt.isCorrect,
          sortOrder: opt.sortOrder,
        },
      });
    }
  }

  // Seed 1 bộ Quiz TEACHER_CURATED mẫu công khai cho Lớp 8 (idempotent)
  const grade8 = gradeByCode.get(GradeCode.GRADE_8);
  const topic8 = topicBySlug.get("phan-ung-hoa-hoc-va-mol-lop-8");
  if (grade8 && topic8) {
    const curatedBankIds = [
      "00000000-0000-4000-8200-000000000001",
      "00000000-0000-4000-8200-000000000002",
      "00000000-0000-4000-8200-000000000003",
      "00000000-0000-4000-8200-000000000004",
      "00000000-0000-4000-8200-000000000005",
    ];

    await prisma.quiz.upsert({
      where: { id: DEMO_CURATED_QUIZ_ID },
      update: {
        title: "[DEMO] Ôn tập Mol khí 24,79 L/mol & Phản ứng hóa học (Lớp 8)",
        description:
          "Bộ Quiz mẫu chuẩn GDPT 2018 gồm 5 câu trắc nghiệm nhận biết đến vận dụng giúp làm quen thể tích mol khí ở điều kiện chuẩn (25 °C, 1 bar) và phản ứng kim loại – acid.",
        gradeId: grade8.id,
        topicIds: [topic8.id],
        difficultyFilter: QuizDifficultyFilter.MIXED,
        visibility: QuizVisibility.PUBLIC,
        timeLimitMinutes: 15,
        questionCount: curatedBankIds.length,
        status: QuizStatus.PUBLISHED,
      },
      create: {
        id: DEMO_CURATED_QUIZ_ID,
        creatorId: demoAuthorId,
        quizSource: QuizSource.TEACHER_CURATED,
        title: "[DEMO] Ôn tập Mol khí 24,79 L/mol & Phản ứng hóa học (Lớp 8)",
        description:
          "Bộ Quiz mẫu chuẩn GDPT 2018 gồm 5 câu trắc nghiệm nhận biết đến vận dụng giúp làm quen thể tích mol khí ở điều kiện chuẩn (25 °C, 1 bar) và phản ứng kim loại – acid.",
        gradeId: grade8.id,
        topicIds: [topic8.id],
        difficultyFilter: QuizDifficultyFilter.MIXED,
        visibility: QuizVisibility.PUBLIC,
        timeLimitMinutes: 15,
        questionCount: curatedBankIds.length,
        status: QuizStatus.PUBLISHED,
      },
    });

    for (let i = 0; i < curatedBankIds.length; i++) {
      const bankId = curatedBankIds[i]!;
      const bankMeta = DEMO_BANK_QUESTIONS.find((q) => q.id === bankId)!;
      await prisma.quizQuestion.upsert({
        where: {
          quizId_orderIndex: {
            quizId: DEMO_CURATED_QUIZ_ID,
            orderIndex: i + 1,
          },
        },
        update: {
          bankQuestionId: bankId,
          difficulty: bankMeta.difficulty,
          points: 1,
        },
        create: {
          quizId: DEMO_CURATED_QUIZ_ID,
          orderIndex: i + 1,
          bankQuestionId: bankId,
          difficulty: bankMeta.difficulty,
          points: 1,
        },
      });
    }
  }

  const [questionBankCount, quizCount] = await Promise.all([
    prisma.questionBank.count(),
    prisma.quiz.count(),
  ]);
  return { questionBankCount, quizCount };
}
