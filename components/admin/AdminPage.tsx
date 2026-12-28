import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { adminTabs, type AdminState, type AdminTab } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";
import AdminShell from "./AdminShell";
import MfaGate from "./MfaGate";

/** 본인 토큰으로 DB에 물음. 함수가 없거나 답이 없으면 운영자가 아닌 것으로 봄. uid는 DB가 확인한 그 토큰의 주인 */
async function adminState(): Promise<{ state: AdminState; uid: string }> {
  const db = await serverClient();
  const { data, error } = await db.rpc("admin_state");
  const token = (await db.auth.getSession()).data.session?.access_token;
  if (error || !token || (data !== "mfa" && data !== "viewer" && data !== "owner")) return { state: "none", uid: "" };
  return { state: data, uid: JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).sub };
}

/** 운영자 화면은 모두 이것으로 감쌈. 서버에서 먼저 확인하고, 볼 수 없으면 없는 페이지와 똑같이 보임 */
export default async function AdminPage({ href, children }: { href: AdminTab["href"]; children: ReactNode }) {
  const { state, uid } = await adminState();
  if (state === "none") notFound();
  if (state === "mfa") return <MfaGate uid={uid} />;
  const tabs = adminTabs(state);
  if (!tabs.some((t) => t.href === href)) notFound();
  return (
    <AdminShell uid={uid} tabs={tabs} current={href}>
      {children}
    </AdminShell>
  );
}
