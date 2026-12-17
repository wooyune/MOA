"use client";
import { FlowerDot } from "@/components/calendar/CategorySheet";
import Avatar from "@/components/common/Avatar";
import { playDateLabel, workPeople, type WorkView } from "@/lib/records/search";
import { roles, type Person } from "@/lib/records/types";
import { monthLabel, durationLabel } from "@/lib/time";
import {Cover} from "./Journal";
import { playersLabel } from "./PlayersPicker";
import { useFriends } from "./People";

/** 함께한 사람 얼굴 최대 2개 + "+N". 친구는 프로필 사진, 지인은 이름 첫 글자 */
function Faces({ people }: { people: Person[] }) {
  const { friends } = useFriends();
  if (!people.length) return null;
  return (
    <span className="flex items-center" aria-label={`함께한 사람 ${people.length}명`}>
      {people.slice(0, 2).map((x, i) => (
        <span key={x.id} className={`rounded-full ring-2 ring-surface ${i ? "-ml-1.5" : ""}`}>
          <Avatar profile={friends?.find((f) => f.id === x.id) ?? { nickname: x.name }} size={20} />
        </span>
      ))}
      {people.length > 2 && <span className="ml-1 text-caption text-sub">+{people.length - 2}</span>}
    </span>
  );
}

/** L-02 카드: 표지(왼쪽 아래 별점 · 총 플레이 시간) · 작품명(2줄) · 최근 날짜 · 회차 · 컬렉션 꽃 점 · 인원·함께한 사람. "자동"은 확인 안 한 자동 기록 */
export function WorkCard({ v, via, onOpen }: { v: WorkView; via?: string; onOpen: () => void }) {
  const people = workPeople(v.plays);
  return (
    <button type="button" onClick={onOpen} className="flex min-w-0 flex-col gap-2 rounded-xl bg-surface p-2 text-left shadow-[0_0_0_1px_var(--color-line)]">
      <div className="relative">
        <Cover work={v.work} collection={v.collection}/>
        {v.auto && <span className="absolute right-1.5 top-1.5 rounded-xs bg-surface/90 px-1.5 py-0.5 text-caption text-sub">자동</span>}
        {(v.work.rating || v.minutes) ? (
          <span className="absolute bottom-1.5 left-1.5 flex max-w-[calc(100%-12px)] items-center gap-1.5 truncate rounded-xs bg-surface/90 px-1.5 py-0.5 text-caption">
            {v.work.rating ? <span className="font-bold text-navy">★ {v.work.rating}</span> : null}
            {v.minutes ? <span className="text-ink">{durationLabel(v.minutes)}</span> : null}
          </span>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-0.5 pb-0.5">
        <p className="line-clamp-2 break-all text-body font-semibold leading-snug">{v.work.title}</p>
        <p className="flex items-center gap-1 text-caption text-sub">
          <FlowerDot color={v.collection?.color ?? null} size={12} />
          <span className="truncate">
            {v.latest ? playDateLabel(v.latest, true) : ""}
            {v.plays.length > 1 ? ` · ${v.plays.length}회차` : ""}
          </span>
        </p>
        {(v.work.players || people.length) ? (
          <div className="flex min-h-5 items-center gap-1.5">
            <Faces people={people} />
            {v.work.players ? <span className="rounded-xs bg-fill px-1.5 text-caption text-gray-text">{playersLabel(v.work.players)}</span> : null}
          </div>
        ) : null}
        {via && <p className="truncate text-caption text-sub">원본 제목: {via}</p>}
        {v.work.dup_hint && <p className="text-caption font-bold text-navy">같은 작품일까요?</p>}
      </div>
    </button>
  );
}

/** L-02 목록 보기: 연월 묶음 아래 줄마다 작품명 · 날짜 · 역할 · 인원 · 회차 · 별점 · 누적 시간 */
export function WorkRows({ items, onOpen }: { items: { view: WorkView; via?: string }[]; onOpen: (id: string) => void }) {
  const groups: { key: string; label: string; items: typeof items }[] = [];
  for (const it of items) {
    const p = it.view.latest;
    const key = p?.date && p.date_precision !== "year" ? p.date.slice(0, 7) : p?.date ? p.date.slice(0, 4) : "";
    const label = !p?.date ? "날짜 모름" : p.date_precision === "year" ? `${p.date.slice(0, 4)}년` : monthLabel(p.date);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(it);
    else groups.push({ key, label, items: [it] });
  }
  return (
    <div className="flex flex-col gap-4">
      {groups.map((g) => (
        <section key={g.items[0].view.work.id} aria-label={g.label}>
          <h3 className="pb-1.5 text-caption font-bold text-sub">{g.label}</h3>
          <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
            {g.items.map(({ view: v, via }) => (
              <li key={v.work.id} className="border-b border-line last:border-0">
                <button type="button" onClick={() => onOpen(v.work.id)} className="flex min-h-[56px] w-full items-center gap-3 px-3.5 py-2 text-left">
                  <FlowerDot color={v.collection?.color ?? null} size={18} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{v.work.title}</span>
                    <span className="block truncate text-caption text-sub">
                      {[v.latest ? playDateLabel(v.latest) : null, playersLabel(v.work.players), v.latest?.role ? roles[v.latest.role] : null, v.latest?.people?.length ? `${v.latest.people.length + 1}명 참여` : null, v.work.rating ? "★ " + v.work.rating : null, v.plays.length > 1 ? `${v.plays.length}회차` : null, v.minutes ? `총 ${durationLabel(v.minutes)}` : null, via ? `원본 제목: ${via}` : null]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  {v.auto && <span className="text-caption text-sub">자동</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
