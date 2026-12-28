import { Suspense } from "react";
import WorkDetail from "@/components/records/WorkDetail";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <WorkDetail key={id} id={id} />;
}

// L-04 작품 상세 (모바일 전체 화면. PC는 목록 오른쪽 패널로도 열림)
export default function Page({ params }: PageProps<"/records/w/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
