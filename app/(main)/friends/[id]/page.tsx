import { Suspense } from "react";
import PagePlaceholder from "@/components/common/PagePlaceholder";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PagePlaceholder
      screenId="F-01"
      title={`친구 타임테이블 #${id}`}
      notes={["읽기 전용, 공개 범위 설정에 따름"]}
    />
  );
}

export default function Page({ params }: PageProps<"/friends/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
