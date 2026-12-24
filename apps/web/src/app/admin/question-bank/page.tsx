import type { Metadata } from "next";
import { AdminQuestionBankPanel } from "@/features/admin/admin-question-bank-panel";

export const metadata: Metadata = {
  title: "Admin · Ngân hàng câu hỏi — LearnChemix",
  description:
    "Quản trị ngân hàng câu hỏi chuẩn GDPT 2018 (bất biến QD-13) và kiểm duyệt bộ Quiz công khai.",
};

export default function AdminQuestionBankPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)]">
      <AdminQuestionBankPanel />
    </div>
  );
}
