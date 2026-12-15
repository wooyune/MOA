"use client";

import { useState, useSyncExternalStore } from "react";
import Button from "@/components/common/Button";
import Logo from "@/components/common/Logo";

const KEY = "moa:install-guide-dismissed";

function needsGuide() {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true;
  return ios && !standalone && !localStorage.getItem(KEY);
}
const noop = () => () => {};

/** C-01 아이폰 첫 방문 안내: 홈 화면에 추가해야 웹 푸시를 받을 수 있음 */
export default function InstallGuide() {
  // 서버에서는 false, 브라우저에서만 실제 값을 읽습니다.
  const needed = useSyncExternalStore(noop, needsGuide, () => false);
  const [dismissed, setDismissed] = useState(false);
  const show = needed && !dismissed;

  if (!show) return null;
  const close = () => {
    localStorage.setItem(KEY, "1");
    setDismissed(true);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end bg-ink/40" onClick={close}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="홈 화면에 MOA 추가 안내"
        className="flex w-full flex-col gap-3.5 rounded-t-sheet bg-surface px-5 pb-[calc(20px+env(safe-area-inset-bottom))] pt-2.5"
        onClick={(e) => e.stopPropagation()}
      >
        <span className="mx-auto h-[5px] w-11 rounded-full bg-border" />
        <div className="flex items-center gap-3">
          <span className="flex size-12 items-center justify-center rounded-lg bg-navy">
            <Logo size={28} inverse markOnly />
          </span>
          <div>
            <p className="text-subtitle font-bold">홈 화면에 MOA를 추가해요</p>
            <p className="text-[13px] text-sub">아이폰은 추가해야 모임 알림을 받아요</p>
          </div>
        </div>
        <ol className="flex flex-col gap-2.5 text-sm">
          {["사파리 아래 공유 버튼을 눌러요", "\"홈 화면에 추가\"를 골라요", "홈 화면의 MOA로 들어와요"].map((t, i) => (
            <li key={t} className="flex items-center gap-2.5">
              <span className="flex size-6 items-center justify-center rounded-full bg-lime text-caption font-extrabold">{i + 1}</span>
              {t}
            </li>
          ))}
        </ol>
        <div className="flex gap-2 pt-1">
          <Button variant="ghost" size="lg" block onClick={close}>
            나중에
          </Button>
          <Button size="lg" block onClick={close}>
            알겠어요
          </Button>
        </div>
      </div>
    </div>
  );
}
