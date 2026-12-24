"use client";

import { Fragment, useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "@/lib/session";
import { sessionStatus } from "@/lib/sessionStore";

/** 화면을 연 뒤 계정이 바뀌거나 로그아웃되면 바로 가리고 서버에 다시 확인 */
export default function SameUser({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const [first, setFirst] = useState<string | null>(null);
  const id = session.user?.id ?? null;
  if (!first && id) setFirst(id);
  const changed = first !== null && (id ? id !== first : sessionStatus(session) !== "failed");
  useEffect(() => {
    if (changed) router.refresh();
  }, [changed, id, router]);
  return changed ? null : <Fragment>{children}</Fragment>;
}
