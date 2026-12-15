"use client";

import { useEffect, useRef, useState } from "react";
import Avatar from "@/components/common/Avatar";
import TextField from "@/components/common/TextField";
import { nicknameError, TAG_ERROR, TAG_TAKEN, validNickname } from "@/lib/nickname";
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
  const autoTag = useRef(!initialTag);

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

  // 닉네임이 맞으면: 처음에는 비어 있는 태그 하나를 넣어 두고, 4자리가 차면 겹치는지 확인
  useEffect(() => {
    if (!nickOk) return;
    let alive = true;
    const t = setTimeout(async () => {
      if (autoTag.current) {
        const tags = await rpc<string[]>("free_tags", { p_nick: nickname, p_count: 1 }).catch(() => []);
        if (alive && tags[0] && autoTag.current) {
          setTag(tags[0]);
          setTaken(null);
          return;
        }
      }
      if (/^\d{4}$/.test(tag)) {
        setChecking(true);
        const r = await rpc<{ available: boolean; suggestions: string[] }>("check_tag", { p_nick: nickname, p_tag: tag }).catch(() => null);
        if (!alive) return;
        setChecking(false);
        setTaken(r && !r.available ? r.suggestions : null);
      }
    }, 300);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [nickname, tag, nickOk]);

  return {
    nickname,
    tag,
    setNickname: (v: string) => {
      setNickname(v.slice(0, 10));
      setShowNickErr(false);
    },
    setTag: (v: string) => {
      autoTag.current = false;
      setTag(v.replace(/\D/g, "").slice(0, 4));
      setShowTagErr(false);
      setTaken(null);
    },
    pickTag: (v: string) => {
      autoTag.current = false;
      setTag(v);
      setTaken(null);
    },
    blurNick: () => setShowNickErr(nickname.length > 0),
    blurTag: () => setShowTagErr(true),
    nickError: showNickErr ? nickErr : null,
    tagError: taken ? TAG_TAKEN : showTagErr && !/^\d{4}$/.test(tag) ? TAG_ERROR : null,
    suggestions: taken,
    markTaken: (s: string[]) => setTaken(s),
    valid: nickOk && /^\d{4}$/.test(tag) && !taken && !checking,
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
          hint="앞자리 0도 그대로 써요 (예: 0007)"
        />
        {form.suggestions && form.suggestions.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-caption text-sub">비어 있는 태그</span>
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
