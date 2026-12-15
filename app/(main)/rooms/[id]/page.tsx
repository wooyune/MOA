import { Suspense } from "react";
import RoomView from "@/components/room/RoomView";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RoomView key={id} id={id} />;
}

// R-03 ~ R-05 모임방 상세 (시간 입력 · 현황과 확정 · 확정 후)
export default function Page({ params }: PageProps<"/rooms/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
