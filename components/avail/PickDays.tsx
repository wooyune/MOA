"use client";

import Icon from "@/components/common/Icon";

/** 홈 [모임 가능일]의 [여러 날 선택]. 알약은 32px, 누르는 높이는 44px */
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
