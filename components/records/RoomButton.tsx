"use client";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { stage } from "@/lib/records/roomDraft";
import Button from "@/components/common/Button";
export default function RoomButton({ ids, game = "" }: { ids: string[]; game?: string }) {
  const router = useRouter(),
    { user } = useSession();
  return (
    <Button
      size="sm"
      variant="soft"
      onClick={() => {
        if (!user) return;
        const token = crypto.randomUUID();
        stage(user.id, token, ids, game);
        router.push("/rooms/new?draft=" + token);
      }}
    >
      같이 모임 만들기
    </Button>
  );
}
