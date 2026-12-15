import { Suspense } from "react";
import FriendDetail from "@/components/friends/FriendDetail";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FriendDetail key={id} id={id} />;
}

// F-01 친구 시간표 (읽기 전용)
export default function Page({ params }: PageProps<"/friends/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
