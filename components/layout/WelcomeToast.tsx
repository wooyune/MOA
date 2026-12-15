"use client";

import { useEffect } from "react";
import { useToast } from "@/components/common/Toast";

/** 가입을 마치고 처음 들어간 화면에 "가입을 마쳤어요" 토스트 */
export default function WelcomeToast() {
  const toast = useToast();
  useEffect(() => {
    if (sessionStorage.getItem("moa:welcome")) {
      sessionStorage.removeItem("moa:welcome");
      toast("가입을 마쳤어요");
    }
  }, [toast]);
  return null;
}
