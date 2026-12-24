import { AdminGate } from "@/components/admin/AdminGate";
import { FeedbackList } from "@/components/admin/FeedbackList";

export default function FeedbackPage() {
  return (
    <AdminGate>
      <FeedbackList />
    </AdminGate>
  );
}
