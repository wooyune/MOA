import { Suspense } from "react";
import PagePlaceholder from "@/components/common/PagePlaceholder";

async function Content({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <PagePlaceholder
      screenId="R-03 ~ R-05"
      title={`모임방 상세 #${id}`}
      notes={["시간 입력(R-03) · 현황·추천 후보·확정(R-04) · 확정 후(R-05)"]}
    />
  );
}

export default function Page({ params }: PageProps<"/rooms/[id]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}
