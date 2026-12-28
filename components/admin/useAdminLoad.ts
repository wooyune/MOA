"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
        reportFail("admin", /_(set|reply|tester|save|publish)/.test(fn) ? "save" : "load", e);
        if (["denied", "auth"].includes(failCode(e))) router.refresh();
        throw e;
      }
    },
    [router],
  );
}

/** 처음 한 번 읽고, 저장 뒤나 [다시 시도]에서 다시 읽음. days가 바뀌면 다시 읽고 늦게 온 앞 요청의 답은 버림 */
export function useAdminLoad<T>(fn: string, days?: number) {
  const call = useAdminRpc();
  const [data, setData] = useState<T | null>(null);
  const [failed, setFailed] = useState(false);
  const turn = useRef(0);
  const load = useCallback(() => {
    const mine = ++turn.current;
    return call<T>(fn, days === undefined ? undefined : { p_days: days }).then(
      (v) => {
        if (mine !== turn.current) return;
        setData(v);
        setFailed(false);
      },
      () => {
        if (mine === turn.current) setFailed(true);
      },
    );
  }, [call, fn, days]);
  useEffect(() => void load(), [load]);
  return { data, setData, failed, load };
}
