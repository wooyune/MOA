"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import TextField from "@/components/common/TextField";
import TopBar from "@/components/layout/TopBar";
import { HELP_GROUPS, helpOf, searchHelp, type HelpGroup, type HelpId } from "@/lib/guide";
import HelpSteps from "./HelpSteps";

/** 도움말: 찾기 + 묶음 + 펼치는 목록 */
export default function HelpView() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [group, setGroup] = useState<HelpGroup | null>(null);
  const [open, setOpen] = useState<HelpId | null>(null);

  // /help#days: 그 항목을 펼치고 그 자리로
  useEffect(() => {
    const show = () => {
      const item = helpOf(location.hash.slice(1));
      if (!item) return;
      // 한 번 쓴 #는 지움: 다른 화면에 갔다 뒤로 와도 보던 그대로
      window.history.replaceState(null, "", "/help");
      setQ("");
      setGroup(null);
      setOpen(item.id);
      requestAnimationFrame(() => document.getElementById(`help-${item.id}`)?.scrollIntoView({ block: "center" }));
    };
    const t = setTimeout(show, 0);
    window.addEventListener("hashchange", show);
    return () => {
      clearTimeout(t);
      window.removeEventListener("hashchange", show);
    };
  }, []);

  const list = searchHelp(q, group);
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-1 flex-col">
      <TopBar title="도움말" />
      <div className="flex flex-col gap-3 px-4 pb-8 pt-1">
        <TextField label="도움말 찾기" type="search" enterKeyHint="search" placeholder="예: 여러 날" value={q} onChange={(e) => setQ(e.target.value)} />
        <div role="group" aria-label="묶음" className="flex flex-wrap gap-x-1.5">
          {[null, ...HELP_GROUPS].map((g) => (
            <Chip key={g ?? "all"} selected={group === g} onClick={() => setGroup(g)} className="relative my-1 after:absolute after:-inset-y-1 after:inset-x-0">
              {g ?? "전체"}
            </Chip>
          ))}
        </div>
        {list.length ? (
          <ul className="rounded-card bg-surface px-4 shadow-[0_0_0_1px_var(--color-line)]">
            {list.map((h) => {
              const on = open === h.id;
              return (
                <li key={h.id} id={`help-${h.id}`} className="border-b border-line last:border-0">
                  <h2>
                    <button type="button" aria-expanded={on} onClick={() => setOpen(on ? null : h.id)} className="flex min-h-[52px] w-full items-center gap-2 py-3 text-left text-body font-bold">
                      <span className="min-w-0 flex-1">{h.q}</span>
                      <Icon name="down" size={18} className={`shrink-0 text-sub ${on ? "rotate-180" : ""}`} />
                    </button>
                  </h2>
                  {on && (
                    <div className="flex flex-col items-start gap-3 pb-4">
                      <HelpSteps item={h} />
                      <Button variant="soft" onClick={() => router.push(h.go.href)}>
                        {h.go.label}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <EmptyState
            title="찾는 도움말이 없어요"
            description="다른 말로 찾아보세요"
            action={
              <Button
                variant="soft"
                onClick={() => {
                  setQ("");
                  setGroup(null);
                }}
              >
                전체 보기
              </Button>
            }
          />
        )}
      </div>
    </div>
  );
}
