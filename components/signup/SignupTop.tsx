import type { ReactNode } from "react";
import Icon from "@/components/common/Icon";

/** A-02~A-04 위쪽 막대: 뒤로 + 3칸 진행 막대 + "1/3" (+ 건너뛰기) */
export default function SignupTop({ step, onBack, right }: { step?: 1 | 2 | 3; onBack: () => void; right?: ReactNode }) {
  return (
    <div className="-mx-2 flex h-12 items-center gap-2">
      <button type="button" aria-label="뒤로" onClick={onBack} className="flex size-11 items-center justify-center text-ink">
        <Icon name="back" size={22} />
      </button>
      {step && (
        <>
          <div className="flex flex-1 gap-1.5" role="progressbar" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} aria-label={`가입 ${step}/3단계`}>
            {[1, 2, 3].map((n) => (
              <span key={n} className={`h-1.5 flex-1 rounded-full ${n <= step ? "bg-navy" : "bg-line"}`} />
            ))}
          </div>
          <span className="w-8 text-right text-caption text-sub">{step}/3</span>
        </>
      )}
      {!step && <span className="flex-1" />}
      {right ?? <span className="w-2" />}
    </div>
  );
}
