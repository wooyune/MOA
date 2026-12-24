"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { failCode, reportFail } from "@/lib/report";
import { rpc } from "@/lib/supabase/client";

/** 운영자 함수 부르기. 그 사이 권한이 없어졌으면(42501) 서버에 다시 확인해 없는 페이지로 */
export function useAdminRpc() {
  const router = useRouter();
  return useCallback(
    async <T>(fn: string, args?: Record<string, unknown>): Promise<T> => {
      try {
        return await rpc<T>(fn, args);
      } catch (e) {
        reportFail("admin", fn.startsWith("admin_set") || fn === "admin_tester" ? "save" : "load", e);
        if (["denied", "auth"].includes(failCode(e))) router.refresh();
        throw e;
      }
    },
    [router],
  );
}

/** 처음 한 번 읽고, 저장 뒤나 [다시 시도]에서 다시 읽음 */
export function useAdminLoad<T>(fn: string) {
  const call = useAdminRpc();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(
    () =>
      call<T>(fn).then(
        (v) => {
          setData(v);
          setFailed(false);
        },
        () => setFailed(true),
      ),
    [call, fn],
  );
  useEffect(() => void load(), [load]);
  return { data, setData, failed, load };
}
