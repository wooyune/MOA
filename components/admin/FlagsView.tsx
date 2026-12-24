"use client";

import { useState, type FormEvent } from "react";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Modal from "@/components/common/Modal";
import Segmented from "@/components/common/Segmented";
import Skeleton from "@/components/common/Skeleton";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { FEATURES, featureName, LEVELS, type Level } from "@/lib/admin";
import type { FeatureKey } from "@/lib/features";
import LoadFailed from "./LoadFailed";
import { useAdminLoad, useAdminRpc } from "./useAdminLoad";

type Data = { flags: { key: string; level: Level; changed_at: string }[]; testers: string[] };

const ASK = [
  { act: "비활성으로 바꾸기", note: "모든 회원에게서 메뉴가 사라져요. 이미 저장된 내용은 지워지지 않아요." },
  { act: "테스트로 바꾸기", note: "아래 테스트 사용자에게만 보여요." },
  { act: "전체에 공개하기", note: "모든 회원에게 보여요." },
] as const;

/** 기능 공개: 기능마다 비활성 · 테스트 · 전체 + 테스트 사용자 */
export default function FlagsView() {
  const toast = useToast();
  const call = useAdminRpc();
  const { data, setData, failed, load } = useAdminLoad<Data>("admin_flags");
  const [ask, setAsk] = useState<{ key: string; level: Level } | null>(null);
  const [nick, setNick] = useState("");
  const [nickError, setNickError] = useState("");
  const [busy, setBusy] = useState(false);

  const saveLevel = async () => {
    if (!ask || busy) return;
    setBusy(true);
    try {
      await call("admin_set_flag", { p_key: ask.key, p_level: ask.level });
      if (data) setData({ ...data, flags: data.flags.map((f) => (f.key === ask.key ? { ...f, level: ask.level } : f)) });
      setAsk(null);
      toast("공개 설정을 바꿨어요");
    } catch {
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  const setTester = async (name: string, on: boolean) => {
    if (busy) return;
    setBusy(true);
    setNickError("");
    try {
      const r = await call<string>("admin_tester", { p_nick: name, p_on: on });
      if (r !== "ok" && on) setNickError("닉네임이 맞는 회원이 없어요");
      else {
        await load();
        if (on) setNick("");
      }
    } catch {
      toast("저장하지 못했어요. 다시 시도해 주세요");
    }
    setBusy(false);
  };

  const add = (e: FormEvent) => {
    e.preventDefault();
    if (nick.trim()) void setTester(nick, true);
  };

  return (
    <>
      <h1 className="text-title1">기능 공개</h1>
      {!data ? (
        failed ? <LoadFailed onRetry={() => void load()} /> : <Skeleton className="h-64 w-full rounded-card" />
      ) : (
        <>
          <section aria-label="기능" className="flex flex-col gap-3">
            {data.flags.length === 0 && <EmptyState title="아직 공개할 기능이 없어요" description="새 기능이 추가되면 여기에서 켜고 꺼요" />}
            {data.flags.map((f) => (
              <div key={f.key} className="flex flex-col gap-3 rounded-xl bg-surface p-4 md:flex-row md:items-center md:justify-between">
                <div className="min-w-0">
                  <h2 className="text-subtitle">{featureName(f.key)}</h2>
                  <p className="text-[13px] text-sub">{FEATURES[f.key as FeatureKey]?.note}</p>
                </div>
                <Segmented
                  mark
                  label={featureName(f.key)}
                  className="md:w-72 md:shrink-0"
                  value={String(f.level)}
                  options={LEVELS.map((label, i) => ({ v: String(i), label }))}
                  onChange={(v) => v !== String(f.level) && setAsk({ key: f.key, level: Number(v) as Level })}
                />
              </div>
            ))}
          </section>

          <section aria-labelledby="testers" className="flex flex-col gap-3">
            <div>
              <h2 id="testers" className="text-title2">
                테스트 사용자
              </h2>
              <p className="mt-1 text-[13px] text-sub">“테스트” 단계의 기능을 먼저 봐요. 이용 통계에서는 빠져요.</p>
            </div>
            <form onSubmit={add} className="flex items-start gap-2">
              <TextField label="닉네임" value={nick} onChange={(e) => (setNick(e.target.value), setNickError(""))} error={nickError} autoComplete="off" className="min-w-0 flex-1" />
              <Button type="submit" size="lg" loading={busy && !ask} disabled={!nick.trim()} className="mt-[26px]">
                추가
              </Button>
            </form>
            {data.testers.length > 0 ? (
              <ul className="rounded-xl bg-surface px-4">
                {data.testers.map((t) => (
                  <li key={t} className="flex min-h-[52px] items-center justify-between gap-3 border-b border-line last:border-0">
                    <span className="min-w-0 truncate text-body font-semibold">{t}</span>
                    <button type="button" aria-label={`${t} 빼기`} disabled={busy} onClick={() => void setTester(t, false)} className="h-11 shrink-0 px-2 text-[13px] font-bold text-danger-text">
                      빼기
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-sub">아직 테스트 사용자가 없어요</p>
            )}
          </section>
        </>
      )}
      <Modal
        open={!!ask}
        stack
        title={ask ? `${featureName(ask.key)} 기능을 ‘${LEVELS[ask.level]}’ 단계로 바꿀까요?` : ""}
        description={ask && ASK[ask.level].note}
        actions={ask ? [{ label: ASK[ask.level].act, busy, danger: ask.level === 0, onClick: () => void saveLevel() }] : []}
        onClose={() => !busy && setAsk(null)}
      />
    </>
  );
}
