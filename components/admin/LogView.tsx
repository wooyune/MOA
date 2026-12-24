"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import { logText, type LogRow } from "@/lib/admin";
import LoadFailed from "./LoadFailed";
import { useAdminLoad, useAdminRpc } from "./useAdminLoad";

const PAGE = 50; // DB admin_logs와 같음
const when = new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

/** 작업 기록: 운영자가 바꾼 것. 최근 것부터 */
export default function LogView() {
  const toast = useToast();
  const call = useAdminRpc();
  const { data, setData, failed, load } = useAdminLoad<LogRow[]>("admin_logs");
  const [end, setEnd] = useState(false);
  const [busy, setBusy] = useState(false);

  const more = async () => {
    if (!data || busy) return;
    setBusy(true);
    try {
      const next = await call<LogRow[]>("admin_logs", { p_before: data[data.length - 1].id });
      setData([...data, ...next]);
      setEnd(next.length < PAGE);
    } catch {
      toast("불러오지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  return (
    <>
      <div>
        <h1 className="text-title1">작업 기록</h1>
        <p className="mt-1 text-[13px] text-sub">운영자가 바꾼 것을 1년 동안 보관해요</p>
      </div>
      {!data ? (
        failed ? <LoadFailed onRetry={() => void load()} /> : <Skeleton className="h-64 w-full rounded-card" />
      ) : data.length === 0 ? (
        <EmptyState title="아직 작업 기록이 없어요" />
      ) : (
        <>
          <ul className="rounded-xl bg-surface px-4">
            {data.map((r) => (
              <li key={r.id} className="flex flex-col gap-0.5 border-b border-line py-3 last:border-0">
                <span className="text-body font-semibold">{logText(r)}</span>
                <span className="text-caption text-sub">
                  {when.format(new Date(r.at))} · {r.admin ?? "탈퇴한 운영자"}
                </span>
              </li>
            ))}
          </ul>
          {!end && data.length % PAGE === 0 && (
            <Button variant="soft" block loading={busy} onClick={() => void more()}>
              더 보기
            </Button>
          )}
        </>
      )}
    </>
  );
}
