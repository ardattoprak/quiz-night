import { AdminGate } from "@/components/admin/AdminGate";
import { QuizList } from "@/components/admin/QuizList";

export default function AdminHome() {
  return (
    <AdminGate>
      <QuizList />
    </AdminGate>
  );
}
