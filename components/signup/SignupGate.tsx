"use client";

import { Fragment, useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import SessionFailed from "@/components/layout/SessionFailed";
import { useSession } from "@/lib/session";
import { sessionStatus } from "@/lib/sessionStore";

/** A-02~A-04 가입 단계는 로그인한 사람의 정보를 읽은 뒤에만 보임. 계정이 바뀌면 적던 것도 새로 시작 */
export default function SignupGate({ children }: { children: ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const status = sessionStatus(session);
  useEffect(() => {
    if (status === "guest") router.replace("/login");
  }, [status, router]);
  if (status === "failed") return <SessionFailed />;
  if (status !== "member") return null;
  return <Fragment key={session.user!.id}>{children}</Fragment>;
}
