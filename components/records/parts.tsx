"use client";

import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";

export type Option<K extends string> = { key: K; label: string; desc?: string };

/** 하나 고르기 줄들 (라디오). 고른 줄은 남색 체크 */
export function RadioList<K extends string>({ options, value, onPick, label }: { options: Option<K>[]; value: K; onPick: (k: K) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-col">
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button
            key={o.key}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(o.key)}
            className="flex min-h-[52px] items-center gap-3 border-b border-line text-left last:border-0"
          >
            <span
              aria-hidden
              className={`flex size-6 shrink-0 items-center justify-center rounded-full ${on ? "bg-navy text-lime" : "bg-surface shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)]"}`}
            >
              {on && <Icon name="check" size={14} />}
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className={`text-body ${on ? "font-bold" : "font-medium"}`}>{o.label}</span>
              {o.desc && <span className="text-caption text-sub">{o.desc}</span>}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** 정렬·상태 고르기 시트 (누르면 바로 닫힘) */
export function OptionSheet<K extends string>({ open, title, options, value, onPick, onClose }: { open: boolean; title: string; options: Option<K>[]; value: K; onPick: (k: K) => void; onClose: () => void }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <RadioList
        label={title}
        options={options}
        value={value}
        onPick={(k) => {
          onPick(k);
          onClose();
        }}
      />
    </Sheet>
  );
}

/** "2026-11-02" → "11.02" */
export const dotDate = (d: string) => `${d.slice(5, 7)}.${d.slice(8, 10)}`;
