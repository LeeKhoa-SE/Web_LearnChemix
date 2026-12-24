import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  AccessTier,
  EducationLevel,
  ExperimentMediaType,
  ExperimentMode,
  ExperimentStatus,
  GameDifficulty,
  GameLevelStatus,
  GameStepType,
  GradeCode,
  KnowledgeSourceType,
  LessonResourceType,
  LessonStatus,
  Prisma,
  PrismaClient,
  ResourceAudience,
  RoleCode,
  UserStatus,
} from "@prisma/client";
import { Pool } from "pg";
import { seedAdsAndPlacements } from "./seed-ads";
import {
  getDemoPdfAssetMetadata,
  seedDemoPdfsToLocalMinio,
} from "./seed-demo-pdfs";
import { seedSubscriptionPlans } from "./seed-monetization";
import { seedQuestionBankAndDemoQuizzes } from "./seed-quizzes";

function loadMonorepoEnv(): void {
  for (const candidate of [
    resolve(process.cwd(), ".env"),
    resolve(process.cwd(), "../../.env"),
  ]) {
    if (existsSync(candidate)) {
      loadEnv({ path: candidate });
    }
  }
}

const SEED_GRADES: ReadonlyArray<{
  code: GradeCode;
  name: string;
  level: EducationLevel;
  sortOrder: number;
}> = [
  { code: GradeCode.GRADE_8, name: "Lớp 8", level: EducationLevel.THCS, sortOrder: 8 },
  { code: GradeCode.GRADE_9, name: "Lớp 9", level: EducationLevel.THCS, sortOrder: 9 },
  { code: GradeCode.GRADE_10, name: "Lớp 10", level: EducationLevel.THPT, sortOrder: 10 },
  { code: GradeCode.GRADE_11, name: "Lớp 11", level: EducationLevel.THPT, sortOrder: 11 },
  { code: GradeCode.GRADE_12, name: "Lớp 12", level: EducationLevel.THPT, sortOrder: 12 },
];

const SEED_ROLES: ReadonlyArray<{
  code: RoleCode;
  name: string;
  description: string;
}> = [
  {
    code: RoleCode.STUDENT,
    name: "Học sinh",
    description: "Người học THCS-THPT (Lớp 8-12), học lý thuyết, thí nghiệm, chơi game, làm Quiz và hỏi AI Tutor.",
  },
  {
    code: RoleCode.TEACHER,
    name: "Giáo viên",
    description: "Giáo viên Hóa học dùng chung cổng học tập; sau khi VERIFIED được tạo lớp, giao bài, xem bảng điểm và tải tài nguyên TEACHER_ONLY.",
  },
  {
    code: RoleCode.CONTENT_EDITOR,
    name: "Biên tập nội dung",
    description: "Quản trị học liệu: tạo, chỉnh sửa và xuất bản bài học, thí nghiệm 2D, kịch bản game và ngân hàng câu hỏi (bắt buộc 2FA).",
  },
  {
    code: RoleCode.SUPPORT_AGENT,
    name: "Hỗ trợ & Kiểm duyệt",
    description: "Xử lý ticket hỗ trợ, báo cáo vi phạm an toàn học sinh, xem hồ sơ tối thiểu và chỉ xem học liệu (bắt buộc 2FA).",
  },
  {
    code: RoleCode.ANALYST,
    name: "Phân tích dữ liệu",
    description: "Chỉ xem và xuất báo cáo phân tích, doanh thu tổng hợp ẩn danh (bắt buộc 2FA).",
  },
  {
    code: RoleCode.SUPER_ADMIN,
    name: "Quản trị tối cao",
    description: "Toàn quyền hệ thống gồm phân quyền RBAC, duyệt xác minh giáo viên, khóa tài khoản, doanh thu/quảng cáo và xem nhật ký kiểm toán (bắt buộc 2FA).",
  },
];

const DEMO_EDITOR_AUTH_ID = "00000000-0000-4000-8000-000000000901";

/**
 * Script seed chuẩn (idempotent — chạy nhiều lần không nhân đôi bản ghi).
 * Nạp danh mục cố định (5 khối lớp, 6 vai trò RBAC) và dữ liệu học liệu giả gắn nhãn [DEMO]
 * tuân thủ GDPT 2018 (danh pháp tiếng Anh, 24,79 L/mol, phương trình cân bằng).
 */
async function main(): Promise<void> {
  loadMonorepoEnv();

  const connectionString = process.env["DATABASE_URL"];
  if (!connectionString) {
    throw new Error("Thiếu DATABASE_URL để chạy seed.");
  }

  const pool = new Pool({ connectionString, connectionTimeoutMillis: 5000 });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  try {
    for (const grade of SEED_GRADES) {
      await prisma.grade.upsert({
        where: { code: grade.code },
        update: {
          name: grade.name,
          level: grade.level,
          sortOrder: grade.sortOrder,
        },
        create: grade,
      });
    }

    for (const role of SEED_ROLES) {
      await prisma.role.upsert({
        where: { code: role.code },
        update: {
          name: role.name,
          description: role.description,
        },
        create: role,
      });
    }

    // Tác giả giả dùng riêng cho dữ liệu học liệu [DEMO]
    const editorRole = await prisma.role.findUniqueOrThrow({
      where: { code: RoleCode.CONTENT_EDITOR },
    });
    const demoAuthor = await prisma.user.upsert({
      where: { authUserId: DEMO_EDITOR_AUTH_ID },
      update: { displayName: "Biên tập viên [DEMO]" },
      create: {
        authUserId: DEMO_EDITOR_AUTH_ID,
        email: "demo.editor@seed.learnchemix.local",
        displayName: "Biên tập viên [DEMO]",
        status: UserStatus.ACTIVE,
        termsVersion: "2026-01",
        termsAcceptedAt: new Date("2026-01-01T00:00:00.000Z"),
        userRoles: {
          create: { roleId: editorRole.id },
        },
        preferences: {
          create: {},
        },
      },
    });

    const grade8 = await prisma.grade.findUniqueOrThrow({
      where: { code: GradeCode.GRADE_8 },
    });
    const grade9 = await prisma.grade.findUniqueOrThrow({
      where: { code: GradeCode.GRADE_9 },
    });
    const grade10 = await prisma.grade.findUniqueOrThrow({
      where: { code: GradeCode.GRADE_10 },
    });

    const topic8 = await prisma.topic.upsert({
      where: { slug: "phan-ung-hoa-hoc-va-mol-lop-8" },
      update: {
        title: "Phản ứng hóa học, mol và bảo toàn khối lượng",
        description:
          "Nền tảng biến đổi hóa học, định luật bảo toàn khối lượng và thể tích mol khí ở điều kiện chuẩn (25 °C, 1 bar = 24,79 L/mol).",
        moleculeIconCode: "H2O",
        sortOrder: 1,
        isActive: true,
      },
      create: {
        gradeId: grade8.id,
        slug: "phan-ung-hoa-hoc-va-mol-lop-8",
        title: "Phản ứng hóa học, mol và bảo toàn khối lượng",
        description:
          "Nền tảng biến đổi hóa học, định luật bảo toàn khối lượng và thể tích mol khí ở điều kiện chuẩn (25 °C, 1 bar = 24,79 L/mol).",
        moleculeIconCode: "H2O",
        sortOrder: 1,
        isActive: true,
      },
    });

    const topic9 = await prisma.topic.upsert({
      where: { slug: "base-oxide-va-muoi-lop-9" },
      update: {
        title: "Base, muối và phản ứng trao đổi tạo kết tủa",
        description:
          "Nhận biết dung dịch kiềm, muối copper(II) sulfate và điều kiện xảy ra phản ứng trao đổi trong dung dịch.",
        moleculeIconCode: "CuSO4",
        sortOrder: 1,
        isActive: true,
      },
      create: {
        gradeId: grade9.id,
        slug: "base-oxide-va-muoi-lop-9",
        title: "Base, muối và phản ứng trao đổi tạo kết tủa",
        description:
          "Nhận biết dung dịch kiềm, muối copper(II) sulfate và điều kiện xảy ra phản ứng trao đổi trong dung dịch.",
        moleculeIconCode: "CuSO4",
        sortOrder: 1,
        isActive: true,
      },
    });

    const topic10 = await prisma.topic.upsert({
      where: { slug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10" },
      update: {
        title: "Phản ứng oxi hóa – khử và nhóm Halogen",
        description:
          "Xác định số oxi hóa, cân bằng phản ứng oxi hóa – khử và tính chất đặc trưng của chlorine, hydrogen chloride.",
        moleculeIconCode: "Cl2",
        sortOrder: 1,
        isActive: true,
      },
      create: {
        gradeId: grade10.id,
        slug: "phan-ung-oxi-hoa-khu-va-halogen-lop-10",
        title: "Phản ứng oxi hóa – khử và nhóm Halogen",
        description:
          "Xác định số oxi hóa, cân bằng phản ứng oxi hóa – khử và tính chất đặc trưng của chlorine, hydrogen chloride.",
        moleculeIconCode: "Cl2",
        sortOrder: 1,
        isActive: true,
      },
    });

    // Bài học 1 [DEMO] Lớp 8 — PUBLISHED
    const lesson8 = await prisma.lesson.upsert({
      where: { slug: "demo-bao-toan-khoi-luong-va-mol-khi-lop-8" },
      update: {
        title: "[DEMO] Bảo toàn khối lượng và thể tích mol khí (Lớp 8)",
        summary:
          "Hiểu bản chất bảo toàn số nguyên tử trong phản ứng hóa học, áp dụng định luật bảo toàn khối lượng và tính thể tích khí ở điều kiện chuẩn 24,79 L/mol (GDPT 2018).",
        learningObjectives: [
          "Phát biểu và vận dụng định luật bảo toàn khối lượng cho phản ứng có chất khí.",
          "Viết và cân bằng phương trình hóa học giữa kim loại với oxygen và hydrochloric acid.",
          "Tính thể tích khí hydrogen ở điều kiện chuẩn (25 °C, 1 bar: 1 mol khí chiếm 24,79 L).",
        ],
        estimatedMinutes: 15,
        xpReward: 30,
        status: LessonStatus.PUBLISHED,
        publishedAt: new Date("2026-01-10T08:00:00.000Z"),
      },
      create: {
        topicId: topic8.id,
        slug: "demo-bao-toan-khoi-luong-va-mol-khi-lop-8",
        title: "[DEMO] Bảo toàn khối lượng và thể tích mol khí (Lớp 8)",
        summary:
          "Hiểu bản chất bảo toàn số nguyên tử trong phản ứng hóa học, áp dụng định luật bảo toàn khối lượng và tính thể tích khí ở điều kiện chuẩn 24,79 L/mol (GDPT 2018).",
        learningObjectives: [
          "Phát biểu và vận dụng định luật bảo toàn khối lượng cho phản ứng có chất khí.",
          "Viết và cân bằng phương trình hóa học giữa kim loại với oxygen và hydrochloric acid.",
          "Tính thể tích khí hydrogen ở điều kiện chuẩn (25 °C, 1 bar: 1 mol khí chiếm 24,79 L).",
        ],
        estimatedMinutes: 15,
        xpReward: 30,
        status: LessonStatus.PUBLISHED,
        authorId: demoAuthor.id,
        publishedAt: new Date("2026-01-10T08:00:00.000Z"),
      },
    });

    const lesson8Sections = [
      {
        orderIndex: 1,
        title: "1. Định luật bảo toàn khối lượng",
        contentMarkdown:
          "Trong một phản ứng hóa học, liên kết giữa các nguyên tử thay đổi nhưng **số nguyên tử của mỗi nguyên tố được bảo toàn**. Do đó, tổng khối lượng của các chất sản phẩm luôn bằng tổng khối lượng của các chất tham gia phản ứng.\n\nVí dụ khi đốt cháy **magnesium** trong khí **oxygen**, khối lượng chất rắn magnesium oxide thu được lớn hơn khối lượng kim loại ban đầu đúng bằng khối lượng khí oxygen đã phản ứng.",
        chemicalEquations: [
          {
            equation: "2H2 + O2 -> 2H2O",
            latex: "\\ce{2H2 + O2 ->[t^\\circ] 2H2O}",
            condition: "t°",
            note: "Phản ứng tổng hợp nước từ hydrogen và oxygen",
          },
          {
            equation: "2Mg + O2 -> 2MgO",
            latex: "\\ce{2Mg + O2 ->[t^\\circ] 2MgO}",
            condition: "t°",
            note: "Magnesium cháy sáng chói tạo chất rắn màu trắng MgO",
          },
        ],
        quickTip:
          "Luôn cân bằng hệ số nguyên tối giản trước khi viết biểu thức bảo toàn khối lượng.",
        quickCheckQuestion: {
          prompt:
            "Đốt cháy hoàn toàn 4,8 g magnesium trong khí oxygen thu được 8,0 g magnesium oxide. Khối lượng khí oxygen đã tham gia phản ứng là bao nhiêu?",
          options: [
            { key: "A", text: "1,6 g", isCorrect: false },
            { key: "B", text: "3,2 g", isCorrect: true },
            { key: "C", text: "4,8 g", isCorrect: false },
            { key: "D", text: "12,8 g", isCorrect: false },
          ],
          explanation:
            "Áp dụng định luật bảo toàn khối lượng: m(O2) = m(MgO) - m(Mg) = 8,0 - 4,8 = 3,2 g.",
        },
      },
      {
        orderIndex: 2,
        title: "2. Thể tích mol khí ở điều kiện chuẩn (25 °C, 1 bar)",
        contentMarkdown:
          "Theo chương trình **GDPT 2018**, ở điều kiện chuẩn (**25 °C và 1 bar**), **1 mol** của bất kỳ chất khí nào đều chiếm thể tích là **24,79 L**.\n\nKhi cho **zinc** tác dụng với dung dịch **hydrochloric acid**, khí **hydrogen** thoát ra không màu, nhẹ hơn không khí. Từ số mol zinc phản ứng, ta tính được thể tích khí hydrogen: `V = n × 24,79 (L)`.",
        chemicalEquations: [
          {
            equation: "Zn + 2HCl -> ZnCl2 + H2",
            latex: "\\ce{Zn + 2HCl -> ZnCl2 + H2 ^}",
            note: "Sủi bọt khí không màu hydrogen, viên kẽm tan dần",
          },
        ],
        quickTip:
          "Chú ý dùng 24,79 L/mol cho điều kiện chuẩn (đkc 25 °C, 1 bar), không nhầm sang 22,4 L/mol của đktc cũ.",
        quickCheckQuestion: {
          prompt:
            "Cho 0,2 mol zinc phản ứng hoàn toàn với dung dịch hydrochloric acid dư. Thể tích khí hydrogen thu được ở điều kiện chuẩn (25 °C, 1 bar) là:",
          options: [
            { key: "A", text: "2,479 L", isCorrect: false },
            { key: "B", text: "4,480 L", isCorrect: false },
            { key: "C", text: "4,958 L", isCorrect: true },
            { key: "D", text: "9,916 L", isCorrect: false },
          ],
          explanation:
            "Theo phương trình Zn + 2HCl -> ZnCl2 + H2, n(H2) = n(Zn) = 0,2 mol. Ở đkc (25 °C, 1 bar), V(H2) = 0,2 × 24,79 = 4,958 L.",
        },
      },
    ];

    for (const sec of lesson8Sections) {
      const savedSec = await prisma.lessonSection.upsert({
        where: {
          lessonId_orderIndex: { lessonId: lesson8.id, orderIndex: sec.orderIndex },
        },
        update: sec,
        create: { lessonId: lesson8.id, ...sec },
      });

      await prisma.knowledgeChunk.upsert({
        where: {
          sourceType_sourceId: {
            sourceType: KnowledgeSourceType.LESSON_SECTION,
            sourceId: savedSec.id,
          },
        },
        update: {
          gradeId: grade8.id,
          title: `${lesson8.title} — ${savedSec.title}`,
          chunkText: `${savedSec.contentMarkdown}\n${savedSec.quickTip ?? ""}`,
          isApproved: true,
        },
        create: {
          sourceType: KnowledgeSourceType.LESSON_SECTION,
          sourceId: savedSec.id,
          gradeId: grade8.id,
          title: `${lesson8.title} — ${savedSec.title}`,
          chunkText: `${savedSec.contentMarkdown}\n${savedSec.quickTip ?? ""}`,
          isApproved: true,
        },
      });
    }

    // Tài liệu mẫu cho Bài 8 (idempotent theo lessonId + sortOrder)
    const existingRes8 = await prisma.lessonResource.count({
      where: { lessonId: lesson8.id },
    });
    const lessonPlan8Title = "[DEMO] Giáo án dành cho giáo viên (Lớp 8)";
    if (existingRes8 === 0) {
      await prisma.lessonResource.createMany({
        data: [
          {
            lessonId: lesson8.id,
            resourceType: LessonResourceType.PDF_DOCUMENT,
            accessTier: AccessTier.FREE,
            audience: ResourceAudience.ALL,
            title: "[DEMO] Phiếu tóm tắt Định luật bảo toàn khối lượng (PDF)",
            storageKey: "demo/lop-8-bao-toan-khoi-luong.pdf",
            ...getDemoPdfAssetMetadata("demo/lop-8-bao-toan-khoi-luong.pdf"),
            sortOrder: 1,
          },
          {
            lessonId: lesson8.id,
            resourceType: LessonResourceType.YOUTUBE_VIDEO,
            accessTier: AccessTier.FREE,
            audience: ResourceAudience.ALL,
            title: "[DEMO] Video minh họa phản ứng của magnesium và zinc",
            externalUrl: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
            durationSeconds: 320,
            providerChannel: "LearnChemix Lab [DEMO]",
            sortOrder: 2,
          },
          {
            lessonId: lesson8.id,
            resourceType: LessonResourceType.LESSON_PLAN,
            accessTier: AccessTier.FREE,
            audience: ResourceAudience.TEACHER_ONLY,
            title: lessonPlan8Title,
            storageKey: "demo/lop-8-giao-an-gv.pdf",
            ...getDemoPdfAssetMetadata("demo/lop-8-giao-an-gv.pdf"),
            sortOrder: 3,
          },
        ],
      });
    } else {
      await prisma.lessonResource.updateMany({
        where: {
          lessonId: lesson8.id,
          storageKey: "demo/lop-8-giao-an-gv.pdf",
          title: "[DEMO] Giáo án & Đáp án hướng dẫn Giáo viên (Lớp 8)",
        },
        data: { title: lessonPlan8Title },
      });
    }

    // Bài học 2 [DEMO] Lớp 10 — PUBLISHED
    const lesson10 = await prisma.lesson.upsert({
      where: { slug: "demo-dieu-che-va-tinh-chat-chlorine-lop-10" },
      update: {
        title: "[DEMO] Điều chế và tính chất của chlorine (Lớp 10)",
        summary:
          "Tìm hiểu cách điều chế khí chlorine trong phòng thí nghiệm từ manganese(IV) oxide hoặc potassium permanganate với hydrochloric acid đặc và tính oxi hóa mạnh của chlorine.",
        learningObjectives: [
          "Viết phương trình điều chế chlorine trong phòng thí nghiệm từ MnO2 hoặc KMnO4.",
          "Giải thích tính oxi hóa mạnh của chlorine khi tác dụng với iron tạo iron(III) chloride.",
          "Nắm quy tắc an toàn khi quan sát khí độc màu vàng lục chlorine (chỉ thực hiện trong tủ hút).",
        ],
        estimatedMinutes: 20,
        xpReward: 40,
        status: LessonStatus.PUBLISHED,
        publishedAt: new Date("2026-01-12T08:00:00.000Z"),
      },
      create: {
        topicId: topic10.id,
        slug: "demo-dieu-che-va-tinh-chat-chlorine-lop-10",
        title: "[DEMO] Điều chế và tính chất của chlorine (Lớp 10)",
        summary:
          "Tìm hiểu cách điều chế khí chlorine trong phòng thí nghiệm từ manganese(IV) oxide hoặc potassium permanganate với hydrochloric acid đặc và tính oxi hóa mạnh của chlorine.",
        learningObjectives: [
          "Viết phương trình điều chế chlorine trong phòng thí nghiệm từ MnO2 hoặc KMnO4.",
          "Giải thích tính oxi hóa mạnh của chlorine khi tác dụng với iron tạo iron(III) chloride.",
          "Nắm quy tắc an toàn khi quan sát khí độc màu vàng lục chlorine (chỉ thực hiện trong tủ hút).",
        ],
        estimatedMinutes: 20,
        xpReward: 40,
        status: LessonStatus.PUBLISHED,
        authorId: demoAuthor.id,
        publishedAt: new Date("2026-01-12T08:00:00.000Z"),
      },
    });

    const lesson10Sections = [
      {
        orderIndex: 1,
        title: "1. Điều chế chlorine trong phòng thí nghiệm",
        contentMarkdown:
          "Trong phòng thí nghiệm, khí **chlorine** (màu vàng lục, mùi xốc, rất độc — tuyệt đối không tự làm tại nhà) được điều chế bằng cách cho dung dịch **hydrochloric acid** đặc tác dụng với chất oxi hóa mạnh như **manganese(IV) oxide** (đun nóng nhẹ) hoặc **potassium permanganate**.",
        chemicalEquations: [
          {
            equation: "MnO2 + 4HCl -> MnCl2 + Cl2 + 2H2O",
            latex: "\\ce{MnO2 + 4HCl (dac) ->[t^\\circ] MnCl2 + Cl2 ^ + 2H2O}",
            condition: "HCl đặc, t°",
            note: "Manganese(IV) oxide oxi hóa ion chloride thành khí chlorine",
          },
          {
            equation: "2KMnO4 + 16HCl -> 2KCl + 2MnCl2 + 5Cl2 + 8H2O",
            latex: "\\ce{2KMnO4 + 16HCl (dac) -> 2KCl + 2MnCl2 + 5Cl2 ^ + 8H2O}",
            condition: "HCl đặc",
            note: "Không cần đun nóng do potassium permanganate có tính oxi hóa mạnh",
          },
        ],
        quickTip:
          "Dùng bình rửa khí chứa dung dịch NaCl bão hòa để giữ HCl bay hơi và dung dịch H2SO4 đặc để làm khô khí Cl2.",
        quickCheckQuestion: {
          prompt:
            "Trong phương trình MnO2 + 4HCl -> MnCl2 + Cl2 + 2H2O, chất đóng vai trò chất oxi hóa là:",
          options: [
            { key: "A", text: "HCl", isCorrect: false },
            { key: "B", text: "MnO2", isCorrect: true },
            { key: "C", text: "MnCl2", isCorrect: false },
            { key: "D", text: "H2O", isCorrect: false },
          ],
          explanation:
            "Mn trong MnO2 giảm số oxi hóa từ +4 xuống +2 trong MnCl2 nên MnO2 là chất oxi hóa.",
        },
      },
      {
        orderIndex: 2,
        title: "2. Tính oxi hóa mạnh của chlorine với kim loại",
        contentMarkdown:
          "Khi đưa dây **iron** nung đỏ vào bình đựng khí **chlorine**, iron cháy sáng tạo khói màu nâu đỏ là muối **iron(III) chloride** (Fe đạt số oxi hóa cao nhất là +3).",
        chemicalEquations: [
          {
            equation: "2Fe + 3Cl2 -> 2FeCl3",
            latex: "\\ce{2Fe + 3Cl2 ->[t^\\circ] 2FeCl3}",
            condition: "t°",
            note: "Tạo khói nâu đỏ iron(III) chloride",
          },
        ],
        quickTip:
          "Phân biệt: Fe + HCl tạo FeCl2 (+2), còn Fe + Cl2 tạo FeCl3 (+3).",
        quickCheckQuestion: null,
      },
    ];

    for (const sec of lesson10Sections) {
      const savedSec = await prisma.lessonSection.upsert({
        where: {
          lessonId_orderIndex: { lessonId: lesson10.id, orderIndex: sec.orderIndex },
        },
        update: {
          title: sec.title,
          contentMarkdown: sec.contentMarkdown,
          chemicalEquations: sec.chemicalEquations,
          quickTip: sec.quickTip,
          quickCheckQuestion: sec.quickCheckQuestion ?? undefined,
        },
        create: {
          lessonId: lesson10.id,
          orderIndex: sec.orderIndex,
          title: sec.title,
          contentMarkdown: sec.contentMarkdown,
          chemicalEquations: sec.chemicalEquations,
          quickTip: sec.quickTip,
          quickCheckQuestion: sec.quickCheckQuestion ?? undefined,
        },
      });

      await prisma.knowledgeChunk.upsert({
        where: {
          sourceType_sourceId: {
            sourceType: KnowledgeSourceType.LESSON_SECTION,
            sourceId: savedSec.id,
          },
        },
        update: {
          gradeId: grade10.id,
          title: `${lesson10.title} — ${savedSec.title}`,
          chunkText: `${savedSec.contentMarkdown}\n${savedSec.quickTip ?? ""}`,
          isApproved: true,
        },
        create: {
          sourceType: KnowledgeSourceType.LESSON_SECTION,
          sourceId: savedSec.id,
          gradeId: grade10.id,
          title: `${lesson10.title} — ${savedSec.title}`,
          chunkText: `${savedSec.contentMarkdown}\n${savedSec.quickTip ?? ""}`,
          isApproved: true,
        },
      });
    }

    const existingRes10 = await prisma.lessonResource.count({
      where: { lessonId: lesson10.id },
    });
    if (existingRes10 === 0) {
      await prisma.lessonResource.createMany({
        data: [
          {
            lessonId: lesson10.id,
            resourceType: LessonResourceType.PDF_DOCUMENT,
            accessTier: AccessTier.FREE,
            audience: ResourceAudience.ALL,
            title: "[DEMO] Tổng quan nhóm Halogen & Nhận biết nguy cơ chlorine (PDF Miễn phí)",
            storageKey: "demo/lop-10-chlorine-co-ban.pdf",
            ...getDemoPdfAssetMetadata("demo/lop-10-chlorine-co-ban.pdf"),
            sortOrder: 1,
          },
          {
            lessonId: lesson10.id,
            resourceType: LessonResourceType.DOCX_WORKSHEET,
            accessTier: AccessTier.PREMIUM,
            audience: ResourceAudience.ALL,
            title: "[DEMO] Bộ chuyên đề bài tập Halogen nâng cao (Premium)",
            storageKey: "demo/lop-10-halogen-nang-cao.pdf",
            ...getDemoPdfAssetMetadata("demo/lop-10-halogen-nang-cao.pdf"),
            sortOrder: 2,
          },
        ],
      });
    }
    await prisma.lessonResource.updateMany({
      where: {
        lessonId: lesson10.id,
        storageKey: "demo/lop-10-chlorine-co-ban.pdf",
        title: { contains: "điều chế" },
      },
      data: {
        title: "[DEMO] Tổng quan nhóm Halogen & Nhận biết nguy cơ chlorine (PDF Miễn phí)",
      },
    });

    // Bài học 3 [DEMO] — DRAFT (để kiểm chứng học sinh không thể đoán slug xem bài nháp)
    await prisma.lesson.upsert({
      where: { slug: "demo-bai-nhap-sulfuric-acid-dac" },
      update: {
        status: LessonStatus.DRAFT,
      },
      create: {
        topicId: topic10.id,
        slug: "demo-bai-nhap-sulfuric-acid-dac",
        title: "[DEMO] Bài nháp: Tính chất của sulfuric acid đặc",
        summary: "Bản nháp nội bộ chưa xuất bản.",
        learningObjectives: ["Nắm tính háo nước và tính oxi hóa mạnh của H2SO4 đặc."],
        estimatedMinutes: 20,
        xpReward: 40,
        status: LessonStatus.DRAFT,
        authorId: demoAuthor.id,
      },
    });

    // =========================================================================
    // Dữ liệu thí nghiệm [DEMO] (Lát 1.3 — chuẩn GDPT 2018, 100% qua check_equation.py)
    // =========================================================================
    const expZnHcl = await prisma.experiment.upsert({
      where: { slug: "demo-zinc-tac-dung-hydrochloric-acid-lop-8" },
      update: {
        title: "[DEMO] Zinc tác dụng với dung dịch hydrochloric acid loãng",
        description:
          "Quan sát hiện tượng sủi bọt khí không màu hydrogen khi thả viên zinc vào dung dịch hydrochloric acid loãng ở điều kiện thường (25 °C, 1 bar).",
        chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
        mode: ExperimentMode.HYBRID,
        safetyWarning:
          "Hydrochloric acid loãng vẫn có thể gây kích ứng da và mắt. Khi thực hành ở phòng thí nghiệm trường học, đeo kính bảo hộ, không đưa ngọn lửa lại gần miệng ống nghiệm chứa khí hydrogen; không tự thực hiện tại nhà.",
        durationSeconds: 180,
        status: ExperimentStatus.PUBLISHED,
      },
      create: {
        topicId: topic8.id,
        gradeId: grade8.id,
        authorId: demoAuthor.id,
        slug: "demo-zinc-tac-dung-hydrochloric-acid-lop-8",
        title: "[DEMO] Zinc tác dụng với dung dịch hydrochloric acid loãng",
        description:
          "Quan sát hiện tượng sủi bọt khí không màu hydrogen khi thả viên zinc vào dung dịch hydrochloric acid loãng ở điều kiện thường (25 °C, 1 bar).",
        chemicalEquation: "Zn + 2HCl -> ZnCl2 + H2",
        mode: ExperimentMode.HYBRID,
        safetyWarning:
          "Hydrochloric acid loãng vẫn có thể gây kích ứng da và mắt. Khi thực hành ở phòng thí nghiệm trường học, đeo kính bảo hộ, không đưa ngọn lửa lại gần miệng ống nghiệm chứa khí hydrogen; không tự thực hiện tại nhà.",
        durationSeconds: 180,
        status: ExperimentStatus.PUBLISHED,
      },
    });

    const expZnSteps = [
      {
        stepOrder: 1,
        title: "Bước 1: Chuẩn bị ống nghiệm sạch",
        instruction: "Đặt ống nghiệm thủy tinh sạch trên giá đỡ ở nhiệt độ phòng 25 °C.",
        phenomenonNote: "Ống nghiệm khô, trong suốt, chưa có chất phản ứng.",
        visualStateKey: "IDLE_BEAKER",
        quickQuestionJson: null,
      },
      {
        stepOrder: 2,
        title: "Bước 2: Rót dung dịch hydrochloric acid loãng",
        instruction: "Rót khoảng 3 mL dung dịch HCl loãng vào ống nghiệm.",
        phenomenonNote: "Dung dịch HCl loãng trong suốt, không màu.",
        visualStateKey: "CLEAR_SOLUTION",
        quickQuestionJson: null,
      },
      {
        stepOrder: 3,
        title: "Bước 3: Thả viên zinc và quan sát sủi bọt khí",
        instruction: "Thả nhẹ 1–2 viên zinc (Zn) vào dung dịch HCl và quan sát bề mặt kim loại.",
        phenomenonNote:
          "Trên bề mặt viên zinc xuất hiện nhiều bọt khí không màu bay lên (khí hydrogen H2 ↑), viên zinc tan dần tạo dung dịch zinc chloride không màu.",
        visualStateKey: "GAS_BUBBLES_H2",
        quickQuestionJson: {
          prompt: "Chất khí không màu thoát ra trên bề mặt viên zinc là khí nào?",
          options: [
            { key: "A", text: "Oxygen (O2)", isCorrect: false },
            { key: "B", text: "Hydrogen (H2)", isCorrect: true },
            { key: "C", text: "Chlorine (Cl2)", isCorrect: false },
            { key: "D", text: "Carbon dioxide (CO2)", isCorrect: false },
          ],
          explanation:
            "Theo phương trình Zn + 2HCl -> ZnCl2 + H2, kim loại zinc đẩy hydrogen ra khỏi hydrochloric acid tạo khí H2 không màu.",
        },
      },
    ];

    for (const s of expZnSteps) {
      await prisma.experimentStep.upsert({
        where: {
          experimentId_stepOrder: {
            experimentId: expZnHcl.id,
            stepOrder: s.stepOrder,
          },
        },
        update: {
          title: s.title,
          instruction: s.instruction,
          phenomenonNote: s.phenomenonNote,
          visualStateKey: s.visualStateKey,
          quickQuestionJson: s.quickQuestionJson ?? undefined,
        },
        create: {
          experimentId: expZnHcl.id,
          stepOrder: s.stepOrder,
          title: s.title,
          instruction: s.instruction,
          phenomenonNote: s.phenomenonNote,
          visualStateKey: s.visualStateKey,
          quickQuestionJson: s.quickQuestionJson ?? undefined,
        },
      });
    }

    if ((await prisma.experimentMedia.count({ where: { experimentId: expZnHcl.id } })) === 0) {
      await prisma.experimentMedia.create({
        data: {
          experimentId: expZnHcl.id,
          mediaType: ExperimentMediaType.YOUTUBE_EMBED,
          title: "[DEMO] Video thực tế: Zinc tác dụng với hydrochloric acid",
          url: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
          channelName: "LearnChemix Lab [DEMO]",
          durationSeconds: 185,
          sortOrder: 1,
        },
      });
    }

    const expCuOh2 = await prisma.experiment.upsert({
      where: { slug: "demo-ket-tua-copper-ii-hydroxide-lop-9" },
      update: {
        title: "[DEMO] Tạo kết tủa xanh lam copper(II) hydroxide",
        description:
          "Nhỏ dung dịch sodium hydroxide vào dung dịch copper(II) sulfate để quan sát kết tủa xanh lam đặc trưng của copper(II) hydroxide.",
        chemicalEquation: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
        mode: ExperimentMode.SIMULATION_2D,
        safetyWarning:
          "Dung dịch sodium hydroxide có tính ăn mòn da và mắt; muối copper(II) sulfate độc nếu nuốt phải. Chỉ quan sát mô phỏng hoặc thực hành dưới sự giám sát của giáo viên có đeo kính và găng tay.",
        durationSeconds: 150,
        status: ExperimentStatus.PUBLISHED,
      },
      create: {
        topicId: topic9.id,
        gradeId: grade9.id,
        authorId: demoAuthor.id,
        slug: "demo-ket-tua-copper-ii-hydroxide-lop-9",
        title: "[DEMO] Tạo kết tủa xanh lam copper(II) hydroxide",
        description:
          "Nhỏ dung dịch sodium hydroxide vào dung dịch copper(II) sulfate để quan sát kết tủa xanh lam đặc trưng của copper(II) hydroxide.",
        chemicalEquation: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
        mode: ExperimentMode.SIMULATION_2D,
        safetyWarning:
          "Dung dịch sodium hydroxide có tính ăn mòn da và mắt; muối copper(II) sulfate độc nếu nuốt phải. Chỉ quan sát mô phỏng hoặc thực hành dưới sự giám sát của giáo viên có đeo kính và găng tay.",
        durationSeconds: 150,
        status: ExperimentStatus.PUBLISHED,
      },
    });

    const expCuSteps = [
      {
        stepOrder: 1,
        title: "Bước 1: Lấy dung dịch copper(II) sulfate",
        instruction: "Rót 2 mL dung dịch CuSO4 vào ống nghiệm sạch.",
        phenomenonNote: "Dung dịch copper(II) sulfate có màu xanh lam trong suốt.",
        visualStateKey: "BLUE_CUSO4_SOLUTION",
        quickQuestionJson: null,
      },
      {
        stepOrder: 2,
        title: "Bước 2: Nhỏ dung dịch sodium hydroxide",
        instruction: "Nhỏ từ từ vài giọt dung dịch NaOH vào ống nghiệm chứa CuSO4.",
        phenomenonNote:
          "Xuất hiện ngay kết tủa dạng keo màu xanh lam không tan copper(II) hydroxide Cu(OH)2 ↓ lắng dần xuống đáy ống nghiệm.",
        visualStateKey: "BLUE_PRECIPITATE_CUOH2",
        quickQuestionJson: {
          prompt: "Chất rắn màu xanh lam lắng xuống đáy ống nghiệm là chất nào?",
          options: [
            { key: "A", text: "Cu(OH)2", isCorrect: true },
            { key: "B", text: "Na2SO4", isCorrect: false },
            { key: "C", text: "CuO", isCorrect: false },
            { key: "D", text: "Fe(OH)3", isCorrect: false },
          ],
          explanation:
            "Phản ứng trao đổi CuSO4 + 2NaOH -> Cu(OH)2↓ + Na2SO4 tạo kết tủa xanh lam copper(II) hydroxide.",
        },
      },
    ];

    for (const s of expCuSteps) {
      await prisma.experimentStep.upsert({
        where: {
          experimentId_stepOrder: {
            experimentId: expCuOh2.id,
            stepOrder: s.stepOrder,
          },
        },
        update: {
          title: s.title,
          instruction: s.instruction,
          phenomenonNote: s.phenomenonNote,
          visualStateKey: s.visualStateKey,
          quickQuestionJson: s.quickQuestionJson ?? undefined,
        },
        create: {
          experimentId: expCuOh2.id,
          stepOrder: s.stepOrder,
          title: s.title,
          instruction: s.instruction,
          phenomenonNote: s.phenomenonNote,
          visualStateKey: s.visualStateKey,
          quickQuestionJson: s.quickQuestionJson ?? undefined,
        },
      });
    }

    const expCl2 = await prisma.experiment.upsert({
      where: { slug: "demo-quan-sat-khi-chlorine-tu-hut-lop-10" },
      update: {
        title: "[DEMO] Quan sát tính chất khí chlorine trong tủ hút",
        description:
          "Mô phỏng hiện tượng màu vàng lục của khí chlorine điều chế trong tủ hút phòng thí nghiệm và khả năng oxi hóa iron tạo khói nâu đỏ iron(III) chloride.",
        chemicalEquation: "MnO2 + 4HCl -> MnCl2 + Cl2 + 2H2O",
        mode: ExperimentMode.HYBRID,
        safetyWarning:
          "CẢNH BÁO ĐỘC HẠI: Khí chlorine (Cl2) rất độc với đường hô hấp, hydrochloric acid đặc ăn mòn mạnh. TUYỆT ĐỐI KHÔNG tự làm tại nhà; chỉ quan sát qua mô phỏng 2D hoặc video thực nghiệm trong tủ hút đạt chuẩn.",
        durationSeconds: 210,
        status: ExperimentStatus.PUBLISHED,
      },
      create: {
        topicId: topic10.id,
        gradeId: grade10.id,
        authorId: demoAuthor.id,
        slug: "demo-quan-sat-khi-chlorine-tu-hut-lop-10",
        title: "[DEMO] Quan sát tính chất khí chlorine trong tủ hút",
        description:
          "Mô phỏng hiện tượng màu vàng lục của khí chlorine điều chế trong tủ hút phòng thí nghiệm và khả năng oxi hóa iron tạo khói nâu đỏ iron(III) chloride.",
        chemicalEquation: "MnO2 + 4HCl -> MnCl2 + Cl2 + 2H2O",
        mode: ExperimentMode.HYBRID,
        safetyWarning:
          "CẢNH BÁO ĐỘC HẠI: Khí chlorine (Cl2) rất độc với đường hô hấp, hydrochloric acid đặc ăn mòn mạnh. TUYỆT ĐỐI KHÔNG tự làm tại nhà; chỉ quan sát qua mô phỏng 2D hoặc video thực nghiệm trong tủ hút đạt chuẩn.",
        durationSeconds: 210,
        status: ExperimentStatus.PUBLISHED,
      },
    });

    const expCl2Steps = [
      {
        stepOrder: 1,
        title: "Bước 1: Hệ bình phản ứng khép kín trong tủ hút",
        instruction: "Quan sát bình cầu kín đặt trong tủ hút có bông tẩm NaOH ở miệng bình thu khí.",
        phenomenonNote: "Bình phản ứng kín, đảm bảo không rò rỉ khí ra môi trường.",
        visualStateKey: "IDLE_BEAKER",
      },
      {
        stepOrder: 2,
        title: "Bước 2: Xuất hiện khí màu vàng lục chlorine",
        instruction: "Đun nhẹ hỗn hợp MnO2 và HCl đặc trong tủ hút.",
        phenomenonNote: "Khí chlorine màu vàng lục bay lên và chiếm đầy bình thu khí.",
        visualStateKey: "YELLOW_GREEN_CL2_GAS",
      },
      {
        stepOrder: 3,
        title: "Bước 3: Đưa dây iron nung đỏ vào bình khí chlorine",
        instruction: "Quan sát phản ứng oxi hóa mạnh của chlorine với iron.",
        phenomenonNote: "Iron cháy sáng, tạo đám khói màu nâu đỏ đặc trưng của iron(III) chloride (FeCl3).",
        visualStateKey: "BROWN_SMOKE_FECL3",
      },
    ];

    for (const s of expCl2Steps) {
      await prisma.experimentStep.upsert({
        where: {
          experimentId_stepOrder: {
            experimentId: expCl2.id,
            stepOrder: s.stepOrder,
          },
        },
        update: s,
        create: { experimentId: expCl2.id, ...s },
      });
    }

    if ((await prisma.experimentMedia.count({ where: { experimentId: expCl2.id } })) === 0) {
      await prisma.experimentMedia.create({
        data: {
          experimentId: expCl2.id,
          mediaType: ExperimentMediaType.YOUTUBE_EMBED,
          title: "[DEMO] Video tủ hút: Quan sát khí chlorine và iron",
          url: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
          channelName: "LearnChemix Lab [DEMO]",
          durationSeconds: 210,
          sortOrder: 1,
        },
      });
    }

    // Đồng bộ knowledge_chunks cho 3 thí nghiệm PUBLISHED
    for (const exp of [
      { rec: expZnHcl, gradeId: grade8.id },
      { rec: expCuOh2, gradeId: grade9.id },
      { rec: expCl2, gradeId: grade10.id },
    ]) {
      await prisma.knowledgeChunk.upsert({
        where: {
          sourceType_sourceId: {
            sourceType: KnowledgeSourceType.EXPERIMENT,
            sourceId: exp.rec.id,
          },
        },
        update: {
          gradeId: exp.gradeId,
          title: exp.rec.title,
          chunkText: `${exp.rec.description}\nPhương trình: ${exp.rec.chemicalEquation}\nAn toàn: ${exp.rec.safetyWarning ?? ""}`,
          isApproved: true,
        },
        create: {
          sourceType: KnowledgeSourceType.EXPERIMENT,
          sourceId: exp.rec.id,
          gradeId: exp.gradeId,
          title: exp.rec.title,
          chunkText: `${exp.rec.description}\nPhương trình: ${exp.rec.chemicalEquation}\nAn toàn: ${exp.rec.safetyWarning ?? ""}`,
          isApproved: true,
        },
      });
    }

    // Thí nghiệm nháp (DRAFT) để kiểm chứng chặn đoán slug
    await prisma.experiment.upsert({
      where: { slug: "demo-thi-nghiem-nhap-chua-duyet" },
      update: { status: ExperimentStatus.DRAFT },
      create: {
        topicId: topic10.id,
        gradeId: grade10.id,
        authorId: demoAuthor.id,
        slug: "demo-thi-nghiem-nhap-chua-duyet",
        title: "[DEMO] Thí nghiệm nháp chưa duyệt",
        description: "Bản nháp thí nghiệm chưa có cảnh báo an toàn đầy đủ.",
        chemicalEquation: "2H2 + O2 -> 2H2O",
        mode: ExperimentMode.SIMULATION_2D,
        safetyWarning: null,
        durationSeconds: 120,
        status: ExperimentStatus.DRAFT,
      },
    });

    // =========================================================================
    // Dữ liệu Game mô phỏng thí nghiệm [DEMO] (Lát 1.4 — chuẩn GDPT 2018)
    // =========================================================================
    type SeedGameStepInput = {
      stepOrder: number;
      stepType: GameStepType;
      title: string;
      instruction: string;
      hintText: string | null;
      sceneConfig: Record<string, unknown>;
      stepXp: number;
      question?: {
        promptText: string;
        explanationAfterAnswer: string;
        pointsXp: number;
        options: Array<{
          optionKey: string;
          label: string;
          chemicalFormula?: string | null;
          targetZone?: string | null;
          isCorrect: boolean;
          feedbackText: string;
          sortOrder: number;
        }>;
      };
    };

    const upsertGameSteps = async (
      gameLevelId: string,
      steps: SeedGameStepInput[],
    ) => {
      for (const s of steps) {
        const step = await prisma.gameStep.upsert({
          where: {
            gameLevelId_stepOrder: {
              gameLevelId,
              stepOrder: s.stepOrder,
            },
          },
          update: {
            stepType: s.stepType,
            title: s.title,
            instruction: s.instruction,
            hintText: s.hintText,
            sceneConfig: s.sceneConfig as Prisma.InputJsonValue,
            stepXp: s.stepXp,
          },
          create: {
            gameLevelId,
            stepOrder: s.stepOrder,
            stepType: s.stepType,
            title: s.title,
            instruction: s.instruction,
            hintText: s.hintText,
            sceneConfig: s.sceneConfig as Prisma.InputJsonValue,
            stepXp: s.stepXp,
          },
        });

        if (s.question) {
          const question = await prisma.gameQuestion.upsert({
            where: { gameStepId: step.id },
            update: {
              promptText: s.question.promptText,
              explanationAfterAnswer: s.question.explanationAfterAnswer,
              pointsXp: s.question.pointsXp,
            },
            create: {
              gameStepId: step.id,
              promptText: s.question.promptText,
              explanationAfterAnswer: s.question.explanationAfterAnswer,
              pointsXp: s.question.pointsXp,
            },
          });

          for (const opt of s.question.options) {
            await prisma.gameQuestionOption.upsert({
              where: {
                gameQuestionId_optionKey: {
                  gameQuestionId: question.id,
                  optionKey: opt.optionKey,
                },
              },
              update: {
                label: opt.label,
                chemicalFormula: opt.chemicalFormula ?? null,
                targetZone: opt.targetZone ?? null,
                isCorrect: opt.isCorrect,
                feedbackText: opt.feedbackText,
                sortOrder: opt.sortOrder,
              },
              create: {
                gameQuestionId: question.id,
                optionKey: opt.optionKey,
                label: opt.label,
                chemicalFormula: opt.chemicalFormula ?? null,
                targetZone: opt.targetZone ?? null,
                isCorrect: opt.isCorrect,
                feedbackText: opt.feedbackText,
                sortOrder: opt.sortOrder,
              },
            });
          }
        }
      }
    };

    // Màn 1 [DEMO] Lớp 8 — PUBLISHED (unlock_order = 1, đủ 5 step_type)
    const gameLevel1 = await prisma.gameLevel.upsert({
      where: { slug: "demo-game-dieu-che-hydrogen-lop-8" },
      update: {
        experimentId: expZnHcl.id,
        topicId: topic8.id,
        title: "[DEMO] Điều chế khí hydrogen từ zinc và hydrochloric acid",
        description:
          "Thực hành 5 bước mô phỏng phòng thí nghiệm an toàn: nắm quy tắc bảo hộ, chọn đúng dụng cụ, thả đúng hóa chất, dự đoán hiện tượng sủi bọt khí H2 và chọn phương trình cân bằng.",
        difficulty: GameDifficulty.EASY,
        unlockOrder: 1,
        prerequisiteLevelId: null,
        baseXp: 20,
        timeLimitSeconds: 900,
        status: GameLevelStatus.PUBLISHED,
      },
      create: {
        experimentId: expZnHcl.id,
        topicId: topic8.id,
        authorId: demoAuthor.id,
        slug: "demo-game-dieu-che-hydrogen-lop-8",
        title: "[DEMO] Điều chế khí hydrogen từ zinc và hydrochloric acid",
        description:
          "Thực hành 5 bước mô phỏng phòng thí nghiệm an toàn: nắm quy tắc bảo hộ, chọn đúng dụng cụ, thả đúng hóa chất, dự đoán hiện tượng sủi bọt khí H2 và chọn phương trình cân bằng.",
        difficulty: GameDifficulty.EASY,
        unlockOrder: 1,
        prerequisiteLevelId: null,
        baseXp: 20,
        timeLimitSeconds: 900,
        status: GameLevelStatus.PUBLISHED,
      },
    });

    await upsertGameSteps(gameLevel1.id, [
      {
        stepOrder: 1,
        stepType: GameStepType.VIDEO_INTRO,
        title: "Bước 1: An toàn phòng thí nghiệm & mục tiêu",
        instruction:
          "Quan sát hướng dẫn an toàn trước khi điều chế khí hydrogen: đeo kính bảo hộ, tuyệt đối không đưa ngọn lửa gần miệng ống nghiệm chứa khí hydrogen. Nhấn xác nhận để vào bàn thí nghiệm.",
        hintText: "Đọc kỹ cảnh báo an toàn rồi nhấn nút Đã hiểu & bắt đầu.",
        sceneConfig: {
          visualStateBefore: "IDLE_BEAKER",
          visualStateAfter: "IDLE_BEAKER",
          videoEmbedUrl: "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
          videoWatchUrl: "https://www.youtube.com/watch?v=M7lc1UVf-VE",
          safetyNote:
            "Khí hydrogen dễ cháy nổ khi trộn với oxygen và gặp nguồn lửa; luôn thực hiện trong phòng thí nghiệm có giáo viên giám sát.",
        },
        stepXp: 0,
      },
      {
        stepOrder: 2,
        stepType: GameStepType.DRAG_DROP_APPARATUS,
        title: "Bước 2: Chuẩn bị dụng cụ thí nghiệm",
        instruction:
          "Kéo-thả (hoặc chạm chọn) đúng 2 dụng cụ cần thiết vào bàn thí nghiệm: đặt ống nghiệm vào giá đỡ và đặt ống nhỏ giọt vào khay rót dung dịch.",
        hintText:
          "Phản ứng giữa zinc và HCl loãng xảy ra ngay ở nhiệt độ phòng (25 °C), không cần bình cầu đun nóng trực tiếp.",
        sceneConfig: {
          visualStateBefore: "IDLE_BEAKER",
          visualStateAfter: "IDLE_BEAKER",
          zones: [
            { id: "zone_stand", label: "Giá đỡ ống phản ứng" },
            { id: "zone_dropper", label: "Khay rót dung dịch" },
          ],
        },
        stepXp: 25,
        question: {
          promptText: "Chọn và đặt đúng dụng cụ cho thí nghiệm Zn + HCl loãng:",
          explanationAfterAnswer:
            "Phản ứng xảy ra thuận lợi ngay ở điều kiện thường trong ống nghiệm sạch, dùng ống nhỏ giọt để thêm dung dịch HCl loãng an toàn.",
          pointsXp: 25,
          options: [
            {
              optionKey: "APP_TEST_TUBE",
              label: "Ống nghiệm thủy tinh sạch",
              targetZone: "zone_stand",
              isCorrect: true,
              feedbackText: "Đúng rồi! Ống nghiệm đặt trên giá đỡ giúp quan sát rõ bọt khí.",
              sortOrder: 1,
            },
            {
              optionKey: "APP_DROPPER",
              label: "Ống nhỏ giọt dung dịch",
              targetZone: "zone_dropper",
              isCorrect: true,
              feedbackText: "Chính xác! Ống nhỏ giọt giúp kiểm soát lượng dung dịch acid.",
              sortOrder: 2,
            },
            {
              optionKey: "APP_BURNER_FLASK",
              label: "Bình cầu đun lửa trực tiếp",
              targetZone: null,
              isCorrect: false,
              feedbackText:
                "Không dùng nguồn lửa trực tiếp khi điều chế khí hydrogen dễ cháy!",
              sortOrder: 3,
            },
          ],
        },
      },
      {
        stepOrder: 3,
        stepType: GameStepType.DRAG_DROP_REAGENT,
        title: "Bước 3: Chọn đúng hóa chất phản ứng",
        instruction:
          "Kéo-thả (hoặc chạm chọn) đúng kim loại vào vị trí chất rắn và đúng dung dịch acid vào vị trí dung dịch phản ứng.",
        hintText:
          "Kim loại đứng trước H trong dãy hoạt động hóa học như zinc (Zn) mới phản ứng được với dung dịch HCl loãng; copper (Cu) không phản ứng.",
        sceneConfig: {
          visualStateBefore: "IDLE_BEAKER",
          visualStateAfter: "CLEAR_SOLUTION",
          zones: [
            { id: "zone_solid", label: "Vị trí mẫu kim loại rắn" },
            { id: "zone_liquid", label: "Vị trí dung dịch acid" },
          ],
        },
        stepXp: 25,
        question: {
          promptText: "Đặt đúng cặp hóa chất để điều chế khí hydrogen:",
          explanationAfterAnswer:
            "Zinc (Zn) tác dụng với dung dịch hydrochloric acid (HCl) loãng tạo zinc chloride (ZnCl2) tan và khí hydrogen (H2).",
          pointsXp: 25,
          options: [
            {
              optionKey: "REAG_ZN",
              label: "Viên zinc",
              chemicalFormula: "Zn",
              targetZone: "zone_solid",
              isCorrect: true,
              feedbackText: "Chính xác! Zinc tác dụng tốt với HCl loãng ở nhiệt độ phòng.",
              sortOrder: 1,
            },
            {
              optionKey: "REAG_HCL",
              label: "Dung dịch hydrochloric acid loãng",
              chemicalFormula: "HCl",
              targetZone: "zone_liquid",
              isCorrect: true,
              feedbackText: "Chính xác! Dung dịch HCl loãng cung cấp ion H+ tạo khí H2.",
              sortOrder: 2,
            },
            {
              optionKey: "REAG_CU",
              label: "Viên copper",
              chemicalFormula: "Cu",
              targetZone: null,
              isCorrect: false,
              feedbackText:
                "Copper (Cu) đứng sau hydrogen trong dãy hoạt động hóa học nên không phản ứng với HCl loãng.",
              sortOrder: 3,
            },
            {
              optionKey: "REAG_H2O",
              label: "Nước cất",
              chemicalFormula: "H2O",
              targetZone: null,
              isCorrect: false,
              feedbackText:
                "Zinc không phản ứng tạo khí H2 với nước cất ở nhiệt độ phòng.",
              sortOrder: 4,
            },
          ],
        },
      },
      {
        stepOrder: 4,
        stepType: GameStepType.PREDICT_PHENOMENON,
        title: "Bước 4: Dự đoán hiện tượng quan sát được",
        instruction:
          "Trước khi phản ứng diễn ra trên mô phỏng, hãy dự đoán chính xác hiện tượng xuất hiện trong ống nghiệm.",
        hintText:
          "ZnCl2 là muối tan tạo dung dịch không màu, còn H2 là chất khí không màu không tan trong nước.",
        sceneConfig: {
          visualStateBefore: "CLEAR_SOLUTION",
          visualStateAfter: "GAS_BUBBLES_H2",
        },
        stepXp: 25,
        question: {
          promptText:
            "Hiện tượng nào xảy ra khi thả viên zinc vào dung dịch hydrochloric acid loãng?",
          explanationAfterAnswer:
            "Phản ứng sinh khí hydrogen không màu (H2 ↑) sủi bọt mạnh trên bề mặt viên zinc, viên zinc tan dần tạo dung dịch zinc chloride không màu.",
          pointsXp: 25,
          options: [
            {
              optionKey: "A",
              label: "Xuất hiện kết tủa màu xanh lam lắng xuống đáy ống nghiệm",
              isCorrect: false,
              feedbackText:
                "Kết tủa xanh lam đặc trưng cho Cu(OH)2, không phải sản phẩm của Zn + HCl.",
              sortOrder: 1,
            },
            {
              optionKey: "B",
              label:
                "Xuất hiện nhiều bọt khí không màu H2 ↑ trên bề mặt viên zinc, viên zinc tan dần",
              isCorrect: true,
              feedbackText: "Quan sát rất chính xác!",
              sortOrder: 2,
            },
            {
              optionKey: "C",
              label: "Khí màu vàng lục mùi xốc bay ra khắp ống nghiệm",
              isCorrect: false,
              feedbackText:
                "Khí màu vàng lục là chlorine (Cl2), chỉ sinh ra khi HCl đặc tác dụng với chất oxi hóa mạnh như MnO2.",
              sortOrder: 3,
            },
            {
              optionKey: "D",
              label: "Không có hiện tượng gì xảy ra ở 25 °C",
              isCorrect: false,
              feedbackText:
                "Zinc hoạt động mạnh hơn hydrogen nên phản ứng ngay ở nhiệt độ phòng.",
              sortOrder: 4,
            },
          ],
        },
      },
      {
        stepOrder: 5,
        stepType: GameStepType.MULTIPLE_CHOICE,
        title: "Bước 5: Chọn phương trình hóa học cân bằng",
        instruction:
          "Hoàn tất thí nghiệm bằng cách chọn phương trình hóa học viết và cân bằng đúng theo định luật bảo toàn nguyên tố.",
        hintText:
          "Kiểm tra số nguyên tử Cl và H ở hai vế: một phân tử ZnCl2 cần 2 nguyên tử Cl và tạo 1 phân tử H2.",
        sceneConfig: {
          visualStateBefore: "GAS_BUBBLES_H2",
          visualStateAfter: "GAS_BUBBLES_H2",
        },
        stepXp: 25,
        question: {
          promptText:
            "Phương trình hóa học đúng của phản ứng giữa zinc và hydrochloric acid là:",
          explanationAfterAnswer:
            "Zn + 2HCl -> ZnCl2 + H2 bảo toàn đủ 1 Zn, 2 H và 2 Cl ở cả hai vế. Ở điều kiện chuẩn (25 °C, 1 bar), 1 mol Zn tạo 1 mol H2 có thể tích 24,79 L.",
          pointsXp: 25,
          options: [
            {
              optionKey: "A",
              label: "Zn + 2HCl -> ZnCl2 + H2",
              chemicalFormula: "Zn + 2HCl -> ZnCl2 + H2",
              isCorrect: true,
              feedbackText: "Xuất sắc! Phương trình cân bằng hoàn toàn chính xác.",
              sortOrder: 1,
            },
            {
              optionKey: "B",
              label: "Zn + HCl -> ZnCl + H2",
              chemicalFormula: "Zn + HCl -> ZnCl + H2",
              isCorrect: false,
              feedbackText:
                "Zinc có hóa trị II nên công thức muối là ZnCl2, không phải ZnCl.",
              sortOrder: 2,
            },
            {
              optionKey: "C",
              label: "Zn + 2HCl -> ZnCl2 + 2H2",
              chemicalFormula: "Zn + 2HCl -> ZnCl2 + 2H2",
              isCorrect: false,
              feedbackText:
                "Vế trái có 2 nguyên tử H, còn 2H2 có tới 4 nguyên tử H — chưa cân bằng.",
              sortOrder: 3,
            },
            {
              optionKey: "D",
              label: "2Zn + 2HCl -> 2ZnCl2 + H2",
              chemicalFormula: "2Zn + 2HCl -> 2ZnCl2 + H2",
              isCorrect: false,
              feedbackText: "Số nguyên tử Cl ở hai vế chưa bằng nhau (2 vs 4).",
              sortOrder: 4,
            },
          ],
        },
      },
    ]);

    // Màn 2 [DEMO] Lớp 9 — PUBLISHED (unlock_order = 2, prerequisite = Màn 1)
    const gameLevel2 = await prisma.gameLevel.upsert({
      where: { slug: "demo-game-ket-tua-copper-ii-hydroxide-lop-9" },
      update: {
        experimentId: expCuOh2.id,
        topicId: topic9.id,
        title: "[DEMO] Tạo kết tủa xanh lam copper(II) hydroxide",
        description:
          "Màn thử thách Lớp 9 (mở khóa sau khi hoàn thành Màn 1): thực hành phản ứng trao đổi giữa copper(II) sulfate và sodium hydroxide tạo kết tủa xanh lam Cu(OH)2.",
        difficulty: GameDifficulty.MEDIUM,
        unlockOrder: 2,
        prerequisiteLevelId: gameLevel1.id,
        baseXp: 25,
        timeLimitSeconds: 900,
        status: GameLevelStatus.PUBLISHED,
      },
      create: {
        experimentId: expCuOh2.id,
        topicId: topic9.id,
        authorId: demoAuthor.id,
        slug: "demo-game-ket-tua-copper-ii-hydroxide-lop-9",
        title: "[DEMO] Tạo kết tủa xanh lam copper(II) hydroxide",
        description:
          "Màn thử thách Lớp 9 (mở khóa sau khi hoàn thành Màn 1): thực hành phản ứng trao đổi giữa copper(II) sulfate và sodium hydroxide tạo kết tủa xanh lam Cu(OH)2.",
        difficulty: GameDifficulty.MEDIUM,
        unlockOrder: 2,
        prerequisiteLevelId: gameLevel1.id,
        baseXp: 25,
        timeLimitSeconds: 900,
        status: GameLevelStatus.PUBLISHED,
      },
    });

    await upsertGameSteps(gameLevel2.id, [
      {
        stepOrder: 1,
        stepType: GameStepType.DRAG_DROP_REAGENT,
        title: "Bước 1: Chọn cặp dung dịch phản ứng trao đổi",
        instruction:
          "Kéo-thả dung dịch muối copper(II) sulfate vào bình phản ứng và dung dịch kiềm sodium hydroxide vào ống nhỏ giọt.",
        hintText:
          "Muối copper(II) sulfate có công thức CuSO4, còn sodium hydroxide là NaOH.",
        sceneConfig: {
          visualStateBefore: "IDLE_BEAKER",
          visualStateAfter: "BLUE_CUSO4_SOLUTION",
          zones: [
            { id: "zone_beaker", label: "Bình phản ứng (Muối đồng)" },
            { id: "zone_dropper", label: "Ống nhỏ giọt (Dung dịch kiềm)" },
          ],
        },
        stepXp: 30,
        question: {
          promptText: "Chọn đúng 2 dung dịch để tạo kết tủa Cu(OH)2:",
          explanationAfterAnswer:
            "Dung dịch CuSO4 (chứa ion Cu2+) phản ứng trao đổi với dung dịch NaOH (chứa ion OH-) tạo kết tủa Cu(OH)2.",
          pointsXp: 30,
          options: [
            {
              optionKey: "REAG_CUSO4",
              label: "Dung dịch copper(II) sulfate",
              chemicalFormula: "CuSO4",
              targetZone: "zone_beaker",
              isCorrect: true,
              feedbackText: "Đúng rồi! CuSO4 tạo dung dịch xanh lam trong suốt.",
              sortOrder: 1,
            },
            {
              optionKey: "REAG_NAOH",
              label: "Dung dịch sodium hydroxide",
              chemicalFormula: "NaOH",
              targetZone: "zone_dropper",
              isCorrect: true,
              feedbackText: "Chính xác! NaOH cung cấp ion OH- tạo kết tủa base không tan.",
              sortOrder: 2,
            },
            {
              optionKey: "REAG_NACL",
              label: "Dung dịch sodium chloride",
              chemicalFormula: "NaCl",
              targetZone: null,
              isCorrect: false,
              feedbackText: "NaCl không tạo kết tủa khi trộn với CuSO4.",
              sortOrder: 3,
            },
          ],
        },
      },
      {
        stepOrder: 2,
        stepType: GameStepType.PREDICT_PHENOMENON,
        title: "Bước 2: Dự đoán màu kết tủa tạo thành",
        instruction:
          "Dự đoán hiện tượng xảy ra ngay khi nhỏ vài giọt dung dịch NaOH vào dung dịch CuSO4.",
        hintText: "Copper(II) hydroxide Cu(OH)2 là chất rắn không tan có màu đặc trưng của hợp chất đồng(II).",
        sceneConfig: {
          visualStateBefore: "BLUE_CUSO4_SOLUTION",
          visualStateAfter: "BLUE_PRECIPITATE_CUOH2",
        },
        stepXp: 30,
        question: {
          promptText: "Hiện tượng chính xác khi nhỏ NaOH vào dung dịch CuSO4 là:",
          explanationAfterAnswer:
            "Xuất hiện ngay kết tủa dạng keo màu xanh lam không tan copper(II) hydroxide Cu(OH)2 ↓ lắng dần xuống đáy ống nghiệm.",
          pointsXp: 30,
          options: [
            {
              optionKey: "A",
              label: "Xuất hiện kết tủa keo màu xanh lam Cu(OH)2 ↓",
              isCorrect: true,
              feedbackText: "Chính xác! Cu(OH)2 có màu xanh lam đặc trưng.",
              sortOrder: 1,
            },
            {
              optionKey: "B",
              label: "Xuất hiện kết tủa màu nâu đỏ Fe(OH)3 ↓",
              isCorrect: false,
              feedbackText: "Kết tủa nâu đỏ là của iron(III) hydroxide Fe(OH)3.",
              sortOrder: 2,
            },
            {
              optionKey: "C",
              label: "Sủi bọt khí không màu mạnh",
              isCorrect: false,
              feedbackText: "Phản ứng CuSO4 + NaOH tạo kết tủa, không sinh chất khí.",
              sortOrder: 3,
            },
          ],
        },
      },
      {
        stepOrder: 3,
        stepType: GameStepType.MULTIPLE_CHOICE,
        title: "Bước 3: Cân bằng phương trình phản ứng trao đổi",
        instruction: "Chọn phương trình phản ứng cân bằng đúng.",
        hintText: "Cần 2 nhóm OH- từ 2 phân tử NaOH để kết hợp với 1 ion Cu2+.",
        sceneConfig: {
          visualStateBefore: "BLUE_PRECIPITATE_CUOH2",
          visualStateAfter: "BLUE_PRECIPITATE_CUOH2",
        },
        stepXp: 30,
        question: {
          promptText: "Phương trình hóa học nào sau đây đúng và đã cân bằng?",
          explanationAfterAnswer:
            "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4 cân bằng đủ 1 Cu, 1 SO4, 2 Na và 2 nhóm OH.",
          pointsXp: 30,
          options: [
            {
              optionKey: "A",
              label: "CuSO4 + NaOH -> Cu(OH)2 + NaSO4",
              chemicalFormula: "CuSO4 + NaOH -> Cu(OH)2 + NaSO4",
              isCorrect: false,
              feedbackText: "Công thức muối sodium sulfate phải là Na2SO4 và hệ số NaOH là 2.",
              sortOrder: 1,
            },
            {
              optionKey: "B",
              label: "2CuSO4 + NaOH -> Cu(OH)2 + Na2SO4",
              chemicalFormula: "2CuSO4 + NaOH -> Cu(OH)2 + Na2SO4",
              isCorrect: false,
              feedbackText: "Số nguyên tử Cu, S và Na ở hai vế không bằng nhau.",
              sortOrder: 2,
            },
            {
              optionKey: "C",
              label: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
              chemicalFormula: "CuSO4 + 2NaOH -> Cu(OH)2 + Na2SO4",
              isCorrect: true,
              feedbackText: "Hoàn toàn chính xác!",
              sortOrder: 3,
            },
          ],
        },
      },
    ]);

    // Màn 3 [DEMO] — DRAFT (chứng minh học sinh không chơi được màn chưa xuất bản)
    await prisma.gameLevel.upsert({
      where: { slug: "demo-game-nhap-chua-xuat-ban" },
      update: { status: GameLevelStatus.DRAFT },
      create: {
        topicId: topic10.id,
        authorId: demoAuthor.id,
        slug: "demo-game-nhap-chua-xuat-ban",
        title: "[DEMO] Màn chơi nháp chưa xuất bản",
        description: "Bản nháp dùng kiểm chứng hệ thống từ chối phiên chơi khi màn chưa PUBLISHED.",
        difficulty: GameDifficulty.HARD,
        unlockOrder: 3,
        prerequisiteLevelId: gameLevel2.id,
        baseXp: 30,
        timeLimitSeconds: 900,
        status: GameLevelStatus.DRAFT,
      },
    });

    const { questionBankCount, quizCount } =
      await seedQuestionBankAndDemoQuizzes(prisma, demoAuthor.id);
    const planCount = await seedSubscriptionPlans(prisma);
    const demoPdfResult = await seedDemoPdfsToLocalMinio(prisma);
    const adPlacementCount = await seedAdsAndPlacements(prisma);

    const [
      gradeCount,
      roleCount,
      topicCount,
      lessonCount,
      experimentCount,
      chunkCount,
      gameLevelCount,
    ] = await Promise.all([
      prisma.grade.count(),
      prisma.role.count(),
      prisma.topic.count(),
      prisma.lesson.count(),
      prisma.experiment.count(),
      prisma.knowledgeChunk.count(),
      prisma.gameLevel.count(),
    ]);
    const demoPdfSummary =
      demoPdfResult.status === "completed"
        ? `PDF demo MinIO: nạp ${demoPdfResult.uploaded}, bỏ qua ${demoPdfResult.skipped}`
        : `PDF demo MinIO: ${demoPdfResult.status} (nạp ${demoPdfResult.uploaded}, bỏ qua ${demoPdfResult.skipped})`;
    console.warn(
      `[seed] Hoàn tất idempotent seed: ${gradeCount} khối lớp, ${roleCount} vai trò, ${topicCount} chuyên đề, ${lessonCount} bài học [DEMO], ${experimentCount} thí nghiệm [DEMO], ${chunkCount} knowledge_chunks, ${gameLevelCount} màn game [DEMO], ${questionBankCount} câu ngân hàng [DEMO], ${quizCount} bộ Quiz [DEMO], ${planCount} gói subscription_plans, ${adPlacementCount} slot ad_placements, ${demoPdfSummary}.`,
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("[seed] Thất bại:", error instanceof Error ? error.message : String(error));
  process.exit(1);
});
