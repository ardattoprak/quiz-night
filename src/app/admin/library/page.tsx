import { AdminGate } from "@/components/admin/AdminGate";
import { MediaLibrary } from "@/components/admin/MediaLibrary";

export default function LibraryPage() {
  return (
    <AdminGate>
      <MediaLibrary />
    </AdminGate>
  );
}
