import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { AdminGate } from "@/components/admin/AdminGate";
import { HostConsole } from "@/components/admin/HostConsole";

export default function HostPage() {
  return (
    <AdminGate wide>
      <Suspense fallback={<Spinner />}>
        <HostConsole />
      </Suspense>
    </AdminGate>
  );
}
