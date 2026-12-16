"use client";

import { useEffect, useState } from "react";
import Avatar from "@/components/common/Avatar";
import TextField from "@/components/common/TextField";
import { NICK_TAKEN, nicknameError, TAG_ERROR, TAG_TAKEN, validNickname } from "@/lib/nickname";
import { rpc } from "@/lib/supabase/client";
import type { Profile } from "@/lib/room";

export type NicknameState = { nickname: string; tag: string; valid: boolean; markTaken: (suggestions: string[]) => void };

/**
 * A-03 닉네임 + 태그 입력 (M-01 프로필 수정도 같이 씀).
 * 오류는 입력을 멈추고 0.5초 뒤 또는 칸을 벗어날 때 보여줍니다.
 */
export function useNicknameForm(initialNick: string, initialTag: string) {
  const [nickname, setNickname] = useState(initialNick);
  const [tag, setTag] = useState(initialTag);
  const [showNickErr, setShowNickErr] = useState(false);
  const [showTagErr, setShowTagErr] = useState(false);
  const [taken, setTaken] = useState<string[] | null>(null);
  const [checking, setChecking] = useState(false);

  const nickErr = nickname ? nicknameError(nickname) : "2자 이상 써 주세요";
  const nickOk = validNickname(nickname);

  // 멈추고 0.5초 뒤 오류 표시
  useEffect(() => {
    const t = setTimeout(() => setShowNickErr(nickname.length > 0), 500);
    return () => clearTimeout(t);
  }, [nickname]);
  useEffect(() => {
    const t = setTimeout(() => setShowTagErr(tag.length > 0), 500);
    return () => clearTimeout(t);
  }, [tag]);

  // 닉네임은 누구와도 겹치면 안 됨 (로그인 아이디). 멈추면 확인
  const [nickTaken, setNickTaken] = useState(false);
  useEffect(() => {
    if (!nickOk) return;
    let alive = true;
    const t = setTimeout(async () => {
      const ok = await rpc<boolean>("nickname_available", { p_nick: nickname }).catch(() => true);
      if (alive) setNickTaken(!ok);
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nickname, nickOk]);

  // 닉네임이 맞으면 비어 있는 태그 3개를 추천(태그 칸 아래 칩). 4자리가 차면 겹치는지 확인
  const [free, setFree] = useState<string[]>([]);
  useEffect(() => {
    if (!nickOk) return;
    let alive = true;
    const t = setTimeout(async () => {
      const tags = await rpc<string[]>("free_tags", { p_nick: nickname, p_count: 3 }).catch(() => []);
      if (alive) setFree(tags);
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nickname, nickOk]);

  useEffect(() => {
    if (!nickOk || !/^\d{4}$/.test(tag)) return;
    let alive = true;
    const t = setTimeout(async () => {
      setChecking(true);
      const r = await rpc<{ available: boolean; suggestions: string[] }>("check_tag", { p_nick: nickname, p_tag: tag }).catch(() => null);
      if (!alive) return;
      setChecking(false);
      setTaken(r && !r.available ? r.suggestions : null);
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nickname, tag, nickOk]);

  const shown = (taken && taken.length ? taken : nickOk ? free : []).filter((x) => x !== tag).slice(0, 3);

  return {
    nickname,
    tag,
    setNickname: (v: string) => {
      setNickname(v.slice(0, 10));
      setNickTaken(false);
      setShowNickErr(false);
    },
    setTag: (v: string) => {
      setTag(v.replace(/\D/g, "").slice(0, 4));
      setShowTagErr(false);
      setTaken(null);
    },
    pickTag: (v: string) => {
      setTag(v);
      setTaken(null);
      setShowTagErr(false);
    },
    blurNick: () => setShowNickErr(nickname.length > 0),
    blurTag: () => setShowTagErr(true),
    nickError: nickTaken ? NICK_TAKEN : showNickErr ? nickErr : null,
    markNickTaken: () => setNickTaken(true),
    tagError: taken ? TAG_TAKEN : showTagErr && !/^\d{4}$/.test(tag) ? TAG_ERROR : null,
    suggestions: shown,
    markTaken: (s: string[]) => setTaken(s),
    valid: nickOk && !nickTaken && /^\d{4}$/.test(tag) && !taken && !checking,
  };
}

export type NicknameForm = ReturnType<typeof useNicknameForm>;

export default function NicknameFields({ form, profile }: { form: NicknameForm; profile?: Partial<Profile> | null }) {
  return (
    <div className="flex flex-col gap-5">
      <TextField
        label="닉네임"
        value={form.nickname}
        maxLength={10}
        showCount
        placeholder="2~10자, 한글·영문·숫자"
        autoComplete="off"
        onChange={(e) => form.setNickname(e.target.value)}
        onBlur={form.blurNick}
        error={form.nickError ?? undefined}
        hint="로그인할 때 이 닉네임을 써요 (태그 없이)"
      />
      <div className="flex flex-col gap-2">
        <TextField
          label="태그 (숫자 4자리)"
          value={form.tag}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={4}
          placeholder="0000"
          onChange={(e) => form.setTag(e.target.value)}
          onBlur={form.blurTag}
          error={form.tagError ?? undefined}
          hint="직접 쓰거나 아래 추천을 눌러요. 앞자리 0도 그대로 (예: 0007)"
        />
        {form.suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-caption text-sub">추천 태그</span>
            {form.suggestions.map((s) => (
              <button key={s} type="button" onClick={() => form.pickTag(s)} className="h-9 rounded-full bg-sky-light px-3.5 text-[13px] font-bold">
                #{s}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="flex items-center gap-3 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <Avatar profile={{ ...profile, nickname: form.nickname || null }} size={44} />
        <div>
          <p className="text-subtitle font-bold">
            {form.nickname || "닉네임"}
            <span className="font-semibold text-sub">#{form.tag.padEnd(4, "0")}</span>
          </p>
          <p className="text-caption font-normal text-sub">친구가 나를 찾을 때 이 이름을 써요</p>
        </div>
      </div>
    </div>
  );
}
