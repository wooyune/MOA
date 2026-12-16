"use client";

import { useEffect } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Markdown from "@/components/common/Markdown";

/** A-02 약관 보기: 전체 화면으로 본문을 열고 아래 [동의하기]. M-01에서는 [동의하기] 없이 */
export default function TermsViewer({ title, source, summary, onClose, onAgree }: { title: string; source: string; summary?: boolean; onClose: () => void; onAgree?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-cream md:items-center md:justify-center md:bg-ink/40 md:p-6">
      <div className="flex min-h-0 w-full flex-1 flex-col bg-cream md:max-h-[86dvh] md:max-w-[560px] md:flex-none md:rounded-card">
        <div className="flex h-14 shrink-0 items-center gap-2 px-4 pt-[env(safe-area-inset-top)]">
          <h2 className="flex-1 text-subtitle font-bold">{title}</h2>
          <button type="button" aria-label="닫기" onClick={onClose} className="flex size-11 items-center justify-center text-sub">
            <Icon name="close" size={22} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-6">
          {summary && (
            <div className="mb-4 overflow-hidden rounded-xl bg-surface text-[13px] shadow-[0_0_0_1px_var(--color-line)]">
              {[
                ["받는 정보", "휴대폰 번호(비밀번호 찾기용), 비밀번호(암호화 저장), 닉네임#태그, 프로필 사진(올린 경우), 일정·루틴·가능한 시간"],
                ["쓰는 곳", "모임 시간 맞추기, 개인 캘린더, 친구, 알림"],
                ["보관 기간", "탈퇴하면 바로 지워요"],
              ].map(([k, v]) => (
                <div key={k} className="flex gap-3 border-b border-line px-3.5 py-2.5 last:border-0">
                  <span className="w-16 shrink-0 font-bold">{k}</span>
                  <span className="text-sub">{v}</span>
                </div>
              ))}
            </div>
          )}
          <Markdown source={source} />
        </div>
        {onAgree && (
          <div className="shrink-0 px-5 pb-[calc(16px+env(safe-area-inset-bottom))] pt-2">
            <Button size="lg" block onClick={onAgree}>
              동의하기
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
