import { Suspense } from "react";
import InviteGate from "@/components/auth/InviteGate";
import { termsSource } from "@/lib/terms-content";

async function Content({ params, privacy }: { params: Promise<{ code: string }>; privacy: string }) {
  const { code } = await params;
  return <InviteGate code={code} privacy={privacy} />;
}

// 초대 링크로 들어오는 곳 (A-01에서 이어지는 화면)
export default function Page({ params }: PageProps<"/invite/[code]">) {
  return (
    <Suspense fallback={null}>
      <Content params={params} privacy={termsSource("privacy")} />
    </Suspense>
  );
}
