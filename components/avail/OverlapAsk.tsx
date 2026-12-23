"use client";

import { useState } from "react";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import { isMeeting, keepOf, sameKeep, windowLabel, type Keep } from "@/lib/avail";
import { eventColor } from "@/lib/eventColors";
import type { Occupied } from "@/lib/schedule";
import { shortDate } from "@/lib/time";

/** 가능으로 바꾸려는 시간에 내 일정이 있을 때. 고른 개인 일정만 가능한 시간에 포함하고, 확정 모임은 늘 빠짐 */
export default function OverlapAsk({ who, list, scope = "home", onSave, onClose }: { who: string; list: Occupied[]; scope?: "home" | "room"; onSave: (keep: Keep[]) => void; onClose: () => void }) {
  const [keep, setKeep] = useState<Keep[]>([]);
  const mine = list.filter((o) => !isMeeting(o)).map(keepOf);
  const all = keep.length === mine.length;
  return (
    <Modal
      open
      stack
      title="개인 일정과 겹쳐요"
      description={
        <>
          <p className="font-bold text-ink">{who}</p>
          <p className="mt-1">그대로 저장하면 겹치는 시간이 빠져요. 옮길 수 있는 일정은 골라서 가능한 시간에 포함하세요.</p>
          {mine.length > 2 && (
            <button type="button" onClick={() => setKeep(all ? [] : mine)} className="mt-1 h-11 font-bold text-navy">
              {all ? "모두 빼기" : "모두 고르기"}
            </button>
          )}
          <ul className="mt-2 max-h-[34dvh] overflow-y-auto border-y border-line text-ink">
            {list.map((o) => {
              const k = keepOf(o);
              const on = keep.some((x) => sameKeep(x, k));
              const body = (
                <>
                  <span aria-hidden className={`w-1 shrink-0 self-stretch rounded-full ${isMeeting(o) ? "bg-navy" : eventColor(o.event.color).dot}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{o.event.title}</span>
                    <span className="block text-caption font-normal text-sub">
                      {shortDate(o.date)} {windowLabel(o.s, o.e)}
                    </span>
                  </span>
                </>
              );
              return (
                <li key={`${k.id}-${k.date}`} className="border-b border-line last:border-0">
                  {isMeeting(o) ? (
                    <div className="flex min-h-[52px] items-center gap-2.5 py-1.5">
                      {body}
                      <span className="shrink-0 text-right text-caption font-semibold text-navy">
                        확정 모임
                        <br />늘 제외
                      </span>
                    </div>
                  ) : (
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => setKeep(on ? keep.filter((x) => !sameKeep(x, k)) : [...keep, k])} className="flex min-h-[52px] w-full items-center gap-2.5 py-1.5 text-left">
                      {body}
                      <span className={`flex size-6 shrink-0 items-center justify-center rounded-sm ${on ? "bg-navy text-white" : "bg-surface shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)]"}`}>{on && <Icon name="check" size={16} />}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          <p className="mt-2">{scope === "room" ? "이 방에만 적용돼요. " : ""}일정은 바뀌지 않아요. 나중에 새로 넣거나 시간을 옮긴 일정은 다시 빠져요.</p>
        </>
      }
      actions={[{ label: keep.length ? `고른 일정 ${keep.length}개 포함하고 저장` : "겹치는 시간 제외하고 저장", onClick: () => onSave(keep) }]}
      onClose={onClose}
    />
  );
}
