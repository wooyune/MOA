"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { helpOf, type HelpId } from "@/lib/guide";
import HelpSteps from "./HelpSteps";

type Props = {
  id: HelpId;
  label?: string;
  /** 좁은 줄: 모바일에서는 아이콘만 */
  compact?: boolean;
  /** 입력하던 화면: 다른 화면으로 가는 버튼을 숨겨 고치던 내용이 사라지지 않게 */
  stay?: boolean;
};

/** 화면 안 도움말 버튼. 누르면 그 화면의 설명을 시트로 */
export default function HelpButton({ id, label = "도움말", compact, stay }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const item = helpOf(id)!;
  return (
    <>
      <button type="button" aria-label={label} aria-haspopup="dialog" onClick={() => setOpen(true)} className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-1 px-1 text-[13px] font-bold text-navy">
        <Icon name="help" size={18} />
        <span className={compact ? "max-md:hidden" : ""}>{label}</span>
      </button>
      <Sheet
        open={open}
        onClose={close}
        title={item.q}
        footer={
          !stay && (
            <Button
              variant="soft"
              block
              onClick={() => {
                close();
                router.push(`/help#${id}`);
              }}
            >
              도움말 모두 보기
            </Button>
          )
        }
      >
        <HelpSteps item={item} />
      </Sheet>
    </>
  );
}
