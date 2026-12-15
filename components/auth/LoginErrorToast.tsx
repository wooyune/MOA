"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useToast } from "@/components/common/Toast";
import { LOGIN_FAILED_MESSAGE } from "@/lib/auth";

/** 카카오에서 취소·실패로 돌아오면(/login?error=login) 토스트를 한 번 띄웁니다. <Suspense>로 감싸서 씁니다. */
export default function LoginErrorToast() {
  const failed = useSearchParams().get("error") === "login";
  const toast = useToast();
  useEffect(() => {
    if (failed) toast(LOGIN_FAILED_MESSAGE);
  }, [failed, toast]);
  return null;
}
