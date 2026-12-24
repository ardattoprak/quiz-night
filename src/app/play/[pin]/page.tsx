import { Suspense } from "react";
import { Spinner } from "@/components/ui";
import { PlayerApp } from "@/components/player/PlayerApp";

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="grid flex-1 place-items-center"><Spinner /></div>}>
      <PlayerApp />
    </Suspense>
  );
}
