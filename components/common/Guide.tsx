"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import Button from "./Button";

/** target은 화면의 data-guide. 그 자리가 없으면 가운데에 설명만 */
export type GuideStep = { target: string; title: string; text: string };

const GAP = 12;
/** 모바일 위쪽 바(56) 아래로 */
const TOP = 72;
type Place = { ring: { top: number; left: number; width: number; height: number } | null; card: { top: number; left: number; width: number } };

type Props = {
  /** "방장 안내"처럼 위에 작게 보이는 이름 */
  name: string;
  steps: GuideStep[];
  /** 마지막 버튼 이름 */
  doneLabel?: string;
  /** 끝내거나 건너뛸 때. finished = 마지막 버튼을 누름 */
  onDone: (finished: boolean) => void;
};

/** 딱 한 번 보이는 사용법. 실제 화면에서 설명하는 곳만 밝게 남김. 다시 안 보이게 남기는 것은 부르는 쪽이 함 */
export default function Guide({ name, steps, doneLabel = "시작하기", onDone }: Props) {
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const step = steps[at];
  const last = at === steps.length - 1;

  useEffect(() => {
    // 휴대폰과 PC에 따로 있는 메뉴는 지금 보이는 쪽
    const find = () => [...document.querySelectorAll<HTMLElement>(`[data-guide="${step.target}"]`)].find((e) => e.offsetWidth > 0);
    let raf = 0;
    const measure = () => {
      const box = card.current;
      if (!box) return;
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const width = Math.min(360, vw - 32);
      const h = box.offsetHeight;
      const r = find()?.getBoundingClientRect();
      if (!r || !r.width) return setPlace({ ring: null, card: { top: (vh - h) / 2, left: (vw - width) / 2, width } });
      const pad = 6;
      const top = Math.max(4, r.top - pad);
      const left = Math.max(4, r.left - pad);
      const bottom = Math.min(vh - 4, r.bottom + pad);
      const above = bottom + GAP + h + GAP > vh && top - GAP - h >= GAP;
      // 아래에 카드 자리가 모자라면 밝은 칸을 줄여서 카드와 겹치지 않게
      const end = above ? bottom : Math.min(bottom, vh - h - GAP * 2);
      setPlace({
        ring: { top, left, width: Math.min(vw - 4, r.right + pad) - left, height: Math.max(Math.min(48, bottom - top), end - top) },
        card: { top: above ? top - GAP - h : end + GAP, left: Math.min(Math.max(16, r.left), vw - width - 16), width },
      });
    };
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const el = find();
    if (el && !el.closest("nav")) window.scrollTo(0, Math.max(0, window.scrollY + el.getBoundingClientRect().top - TOP));
    soon();
    // 응답·가능일이 늦게 불러와져 자리가 바뀌어도 따라감
    const ro = new ResizeObserver(soon);
    ro.observe(document.body);
    if (card.current) ro.observe(card.current);
    window.addEventListener("resize", soon);
    window.addEventListener("scroll", soon, true);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", soon);
      window.removeEventListener("scroll", soon, true);
    };
  }, [step.target, step.text]);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  // 단계가 바뀔 때마다 화면 읽기 프로그램이 새 설명을 읽게
  useEffect(() => card.current?.focus({ preventScroll: true }), [at]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") return onDone(false);
    if (e.key !== "Tab") return;
    const list = [...card.current!.querySelectorAll<HTMLElement>("button")];
    const i = list.indexOf(document.activeElement as HTMLElement);
    e.preventDefault();
    list[(i + (e.shiftKey ? -1 : 1) + list.length) % list.length]?.focus();
  };

  return createPortal(
    <div className={`fixed inset-0 z-[75] ${place?.ring ? "" : "bg-ink/55"}`} onKeyDown={onKeyDown}>
      {place?.ring && (
        <div aria-hidden className="fixed rounded-xl shadow-[0_0_0_3px_var(--color-lime),0_0_0_200vmax_rgba(31,42,68,0.55)] transition-all duration-200 motion-reduce:transition-none" style={place.ring} />
      )}
      <div
        ref={card}
        role="dialog"
        aria-modal="true"
        aria-label={`${name} ${at + 1}/${steps.length}. ${step.title}`}
        tabIndex={-1}
        className={`fixed rounded-card bg-cream px-[18px] pb-3.5 pt-4 shadow-[0_16px_40px_rgba(31,42,68,0.18)] outline-none ${place ? "" : "invisible"}`}
        style={place?.card ?? { top: 0, left: 16, width: 328 }}
      >
        <div className="flex items-center justify-between">
          <p className="text-caption font-bold text-navy">
            {name} {at + 1}/{steps.length}
          </p>
          {!last && (
            <button type="button" onClick={() => onDone(false)} className="-my-2 -mr-2 h-11 px-2 text-[13px] font-semibold text-sub">
              건너뛰기
            </button>
          )}
        </div>
        <h2 className="mt-1 text-subtitle font-bold">{step.title}</h2>
        <p className="mt-1 text-sm leading-normal text-sub">{step.text}</p>
        <div className="mt-3.5 flex gap-2">
          {at > 0 && (
            <Button variant="ghost" onClick={() => setAt(at - 1)}>
              이전
            </Button>
          )}
          <Button block onClick={() => (last ? onDone(true) : setAt(at + 1))}>
            {last ? doneLabel : "다음"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
