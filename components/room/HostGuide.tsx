"use client";

import { createPortal } from "react-dom";
import { useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import { MODE_NAME } from "@/lib/avail";
import type { RoomRow } from "@/lib/room";

/** user_settings.notify에 false로 남기면 다시 안 보임 (모든 기기) */
export const HOST_GUIDE = "host_guide";
export const CONFIRM_LABEL = "추천 일정 확인하고 확정";

type Step = { target: string; title: string; text: string };

/** 화면에 있는 버튼에 맞춰 안내 문구를 고름. target은 RoomFlow·RoomBoard의 data-guide */
function stepsOf(room: Pick<RoomRow, "meet_mode">, mainLabel: string | null): Step[] {
  return [
    {
      target: "mode",
      title: "온라인과 오프라인을 나눠요",
      text: room.meet_mode
        ? `이 모임은 ${MODE_NAME[room.meet_mode]}이에요. 멤버마다 온라인과 오프라인 가능일을 따로 정해 두고, 모임 방식에 맞는 쪽으로 응답해요.`
        : "이 모임은 아직 정하지 않았어요. [진행 방식 정하기]에서 골라 주세요. 정해도 이미 낸 응답은 그대로예요.",
    },
    {
      target: "recs",
      title: "일정 후보를 골라볼 수 있어요",
      text: "멤버가 응답하면 되는 날이 여기에 나와요. 날짜를 누르면 누가 되는지 보이고, [날짜별 · 시간별]로 바꿔 볼 수도 있어요.",
    },
    {
      target: "main",
      title: "일정은 방장이 확정해요",
      text: `${
        mainLabel === CONFIRM_LABEL
          ? "모두 응답했어요. 이 버튼을 눌러 날짜를 확인하고 확정하면 돼요."
          : `모두 응답하고 되는 날이 있으면 ${mainLabel ? "이 버튼이 " : ""}[${CONFIRM_LABEL}]${mainLabel ? "으로 바뀌어요." : " 버튼이 나와요."} 정한 인원이 덜 찼어도 들어온 멤버가 모두 응답했으면 추천 일정의 날짜를 눌러 확정할 수 있어요.`
      } 이미 정한 날이 있으면 추천 일정 아래 [날짜를 직접 정해서 확정하기]를 쓰세요. 두 명 이상 모이면 보여요.`,
    },
  ];
}

const GAP = 12;
/** 모바일 위쪽 바(56) 아래로 */
const TOP = 72;
type Place = { ring: { top: number; left: number; width: number; height: number } | null; card: { top: number; left: number; width: number } };

/** 방장에게 딱 한 번 보이는 사용법 3단계. 실제 화면에서 설명하는 곳만 밝게 남김 */
export default function HostGuide({ room, mainLabel, onDone }: { room: Pick<RoomRow, "meet_mode">; mainLabel: string | null; onDone: () => void }) {
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<Place | null>(null);
  const card = useRef<HTMLDivElement>(null);
  const steps = stepsOf(room, mainLabel);
  const step = steps[at];
  const last = at === steps.length - 1;

  useEffect(() => {
    const find = () => document.querySelector<HTMLElement>(`[data-guide="${step.target}"]`);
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
        ring: { top, left, width: Math.min(vw - 4, r.right + pad) - left, height: Math.max(48, end - top) },
        card: { top: above ? top - GAP - h : end + GAP, left: Math.min(Math.max(16, r.left), vw - width - 16), width },
      });
    };
    const soon = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    const el = find();
    if (el) window.scrollTo(0, Math.max(0, window.scrollY + el.getBoundingClientRect().top - TOP));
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
  }, [step.target, mainLabel]);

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
    if (e.key === "Escape") return onDone();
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
        aria-label={`방장 안내 ${at + 1}/${steps.length}. ${step.title}`}
        tabIndex={-1}
        className={`fixed rounded-card bg-cream px-[18px] pb-3.5 pt-4 shadow-[0_16px_40px_rgba(31,42,68,0.18)] outline-none ${place ? "" : "invisible"}`}
        style={place?.card ?? { top: 0, left: 16, width: 328 }}
      >
        <div className="flex items-center justify-between">
          <p className="text-caption font-bold text-navy">
            방장 안내 {at + 1}/{steps.length}
          </p>
          {!last && (
            <button type="button" onClick={onDone} className="-my-2 -mr-2 h-11 px-2 text-[13px] font-semibold text-sub">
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
          <Button block onClick={() => (last ? onDone() : setAt(at + 1))}>
            {last ? "시작하기" : "다음"}
          </Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
