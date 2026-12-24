import { notFound } from "next/navigation";
import { Preview } from "./Preview";

// Every game screen with made-up data, for checking the design without a
// Supabase project. Development only.
export default function PreviewPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <Preview />;
}
