import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import EmptyState from "@/components/common/EmptyState";
import { adminTabs, type AdminState, type AdminTab } from "@/lib/admin";
import { serverClient } from "@/lib/supabase/server";
import AdminShell from "./AdminShell";
import MfaGate from "./MfaGate";

/** 본인 토큰으로 DB에 물음. 함수가 없거나 답이 없으면 운영자가 아닌 것으로 봄 */
async function adminState(): Promise<AdminState> {
  const { data, error } = await (await serverClient()).rpc("admin_state");
  return !error && (data === "mfa" || data === "viewer" || data === "owner") ? data : "none";
}

/**
 * 운영자 화면은 모두 이것으로 감쌈. 서버에서 먼저 확인하고, 볼 수 없으면 없는 페이지와 똑같이 보임.
 * href가 없으면(/admin) 볼 수 있는 첫 화면으로.
 */
export default async function AdminPage({ href, children }: { href?: AdminTab["href"]; children?: ReactNode }) {
  const state = await adminState();
  if (state === "none") notFound();
  if (state === "mfa") return <MfaGate />;
  const tabs = adminTabs(state);
  if (!href && tabs[0]) redirect(tabs[0].href);
  if (href && !tabs.some((t) => t.href === href)) notFound();
  return (
    <AdminShell tabs={tabs} current={href}>
      {children ?? <EmptyState title="아직 볼 수 있는 화면이 없어요" description="이용 통계가 준비되면 여기에 보여요" />}
    </AdminShell>
  );
}
