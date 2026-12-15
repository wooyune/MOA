import { Suspense } from "react";
import InviteGate from "@/components/auth/InviteGate";

async function Content({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <InviteGate code={code} />;
}

// 초대 링크로 들어오는 곳 (A-01에서 이어지는 화면)
export default function Page({ params }: PageProps<"/invite/[code]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} />
    </Suspense>
  );
}
