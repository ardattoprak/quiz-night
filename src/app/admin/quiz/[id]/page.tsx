import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { AdminGate } from "@/components/admin/AdminGate";
import { QuizEditor } from "@/components/admin/QuizEditor";

export default function QuizEditorPage() {
  return (
    <AdminGate>
      <Suspense fallback={<Spinner />}>
        <QuizEditor />
      </Suspense>
    </AdminGate>
  );
}
