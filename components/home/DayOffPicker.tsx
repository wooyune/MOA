"use client";

import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";

/** H-01 [여러 날 선택]. PC는 [월/주] 왼쪽, 폭이 좁으면 달력 아래. 알약은 32px, 누르는 높이는 44px */
export function PickDaysButton({ onClick, disabled, className = "" }: { onClick: () => void; disabled?: boolean; className?: string }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={`h-11 shrink-0 items-center text-ink disabled:text-faint ${className}`}>
      <span className="flex h-8 items-center gap-1 rounded-full bg-fill px-3 text-caption font-bold">
        <Icon name="check" size={14} />
        여러 날 선택
      </span>
    </button>
  );
}

/** 고른 날 오른쪽 위 체크 */
export function PickedMark() {
  return (
    <span className="flex size-4 items-center justify-center rounded-full bg-navy text-white shadow-[0_0_0_2px_var(--color-cream)]">
      <Icon name="check" size={11} />
    </span>
  );
}

/** 여러 날을 고르는 동안 달력 아래에 뜨는 바: 고른 날을 한 번에 종일 불가능으로 / 풀기 */
export default function DayOffBar({ count, saving, onApply, onCancel }: { count: number; saving: "off" | "on" | null; onApply: (off: boolean) => void; onCancel: () => void }) {
  return (
    <section aria-label="여러 날 한 번에 바꾸기" className="flex flex-col gap-3 rounded-xl bg-surface p-3.5 shadow-[0_0_0_1px_var(--color-line)]">
      <div>
        <p aria-live="polite" className="text-body font-bold">
          {count ? `날짜 ${count}개 선택됨` : "바꿀 날짜를 눌러 골라 주세요"}
        </p>
        <p className="text-caption font-normal text-sub">등록한 일정은 그대로 둬요. 참여 중인 모임에도 반영돼요.</p>
      </div>
      <div className="flex gap-2">
        <Button variant="ghost" className="shrink-0 !px-4" disabled={!!saving} onClick={onCancel}>
          취소
        </Button>
        <Button variant="soft" className="min-w-0 flex-1 !px-2" disabled={!count || saving === "off"} loading={saving === "on"} onClick={() => onApply(false)}>
          가능으로
        </Button>
        <Button className="min-w-0 flex-1 !px-2" disabled={!count || saving === "on"} loading={saving === "off"} onClick={() => onApply(true)}>
          불가능으로
        </Button>
      </div>
    </section>
  );
}
