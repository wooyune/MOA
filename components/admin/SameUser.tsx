"use client";

import { Fragment, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { sessionStatus } from "@/lib/sessionStore";

/**
 * 화면을 연 뒤 계정이 바뀌거나 로그아웃되면 바로 가리고 서버에 다시 확인.
 * uid = 서버가 권한을 확인한 사람. 화면이 다 뜨기 전에 계정이 바뀌어도 새 사람을 "처음 본 사람"으로 착각하지 않게 서버에서 받음
 */
export default function SameUser({ uid, children }: { uid: string; children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const id = session.user?.id ?? null;
  const status = sessionStatus(session);
  const changed = id ? id !== uid : status === "guest";
  useEffect(() => {
    if (changed) router.refresh();
  }, [changed, id, router]);
  return changed ? null : <Fragment>{children}</Fragment>;
}
