"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import Icon from "@/components/common/Icon";
import Segmented from "@/components/common/Segmented";
import Skeleton from "@/components/common/Skeleton";
import { countText, hasGap, NONE, partText, rateText, type AdminStats, type Rate } from "@/lib/adminStats";
import { dayLabel } from "@/lib/time";
import DayChart from "./DayChart";
import LoadFailed from "./LoadFailed";
import ShareBar from "./ShareBar";
import { useAdminLoad } from "./useAdminLoad";

const PERIODS = ["7", "30", "90"] as const;
type Period = (typeof PERIODS)[number];
const toMetric = (id: string) => `/admin/analysis?m=${id}`;

function Kpi({ id, name, main, sub }: { id: string; name: string; main: string; sub: string }) {
  return (
    <Link href={toMetric(id)} className="flex min-w-0 flex-col gap-0.5 bg-surface p-4 hover:bg-routine">
      <span className="text-caption text-sub">{name}</span>
      <strong className={`tabular-nums ${main === NONE ? "text-subtitle leading-9 text-sub" : "text-title1"}`}>{main}</strong>
      <span className="text-caption text-sub">{sub}</span>
    </Link>
  );
}
function Card({ title, note, aside, children, className = "" }: { title: string; note?: string; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={title} className={`min-w-0 rounded-card bg-surface p-4 ${className}`}>
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h2 className="text-subtitle">{title}</h2>
        {aside}
      </div>
      {note && <p className="text-caption text-sub">{note}</p>}
      {children}
    </section>
  );
}
const Row = ({ name, value }: { name: string; value: string }) => (
  <div className="flex min-h-8 items-center justify-between gap-2 text-sm">
    <dt>{name}</dt>
    <dd className={`text-right tabular-nums ${value === NONE ? "text-sub" : "font-bold"}`}>{value}</dd>
  </div>
);
const Todo = ({ href, name, n }: { href: string; name: string; n: number }) => (
  <li className="border-b border-line">
    <Link href={href} className="flex min-h-12 items-center gap-1 text-sm">
      <span className="flex-1">{name}</span>
      <b className="tabular-nums">{n}개</b>
      <Icon name="forward" size={14} className="text-sub" />
    </Link>
  </li>
);

/** 현황: 합계만 보임. 회원 한 명 한 명은 볼 수 없음 */
export default function Dashboard() {
  const [period, setPeriod] = useState<Period>("30");
  const { data, failed, load } = useAdminLoad<AdminStats>("admin_stats", Number(period));
  const loading = !!data && data.active.days.length !== Number(period);

  return (
    <>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-title1">현황</h1>
        <Segmented label="기간" value={period} options={PERIODS.map((v) => ({ v, label: `최근 ${v}일` }))} onChange={setPeriod} className="sm:w-72" />
      </div>
      {failed ? (
        <LoadFailed onRetry={() => void load()} />
      ) : !data ? (
        <Skeleton className="h-96 w-full rounded-card" />
      ) : (
        <div aria-busy={loading} className={`flex flex-col gap-4 ${loading ? "opacity-60" : ""}`}>
          <Body s={data} />
        </div>
      )}
    </>
  );
}

function Body({ s }: { s: AdminStats }) {
  const span = s.active.days.length;
  const week = span === 7;
  const active = week ? s.active.wau : s.active.mau;
  const d7 = rateText(s.rates.d7), fixed = rateText(s.rates.confirm14, "개");
  const of = (r: Rate, text: string, unit: string) => (r && r.den ? `${text} ${r.den}${unit} 중 ${r.num}${unit}` : "아직 끝난 관찰이 없어요");
  // 모으지 않은 날이 낀 기간이면 모은 날의 것만 센 값
  const part = hasGap(s) ? " (모은 날만)" : "";

  return (
    <>
      {!s.since && (
        <p className="rounded-xl bg-lime p-4 text-sm leading-normal">
          이용 통계를 아직 모으지 않았어요. 방문, 재사용, 확정은 모으기 시작한 다음 날부터 차례로 보여요.
        </p>
      )}
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-card bg-line lg:grid-cols-4">
        <Kpi id="members" name="회원" main={`${s.members.total}명`} sub={`최근 ${span}일 새 회원 ${s.members.joined}명`} />
        <Kpi id={week ? "wau" : "mau"} name={week ? "7일 활성" : "30일 활성"} main={countText(active)} sub={active === null ? `${week ? 7 : 30}일이 모이면 보여요` : "어제까지"} />
        <Kpi id="d7" name="7일 재사용" main={d7.main} sub={of(s.rates.d7, "대상", "명")} />
        <Kpi id="confirm14" name="14일 안 확정" main={fixed.main} sub={of(s.rates.confirm14, "방", "개")} />
      </div>

      <div className={`grid items-start gap-4 ${s.todo ? "lg:grid-cols-[1.55fr_1fr]" : ""}`}>
        <Card
          title="하루 활성 사용자"
          aside={
            <Link href={toMetric("dau")} className="flex h-11 items-center text-[13px] font-bold text-navy">
              계산 기준
            </Link>
          }
        >
          <DayChart label="하루 활성 사용자" days={s.active.days} idle={s.active.today === null ? "오늘은 자료 없음" : `오늘 지금까지 ${s.active.today}명`} />
        </Card>
        {s.todo && (
          <Card title="확인할 일">
            <ul>
              <Todo href="/admin/feedback" name="새 의견" n={s.todo.fresh} />
              <Todo href="/admin/feedback" name="답변을 기다리는 의견" n={s.todo.waiting} />
              <Todo href="/admin/flags" name="테스트 공개 중인 기능" n={s.todo.testing} />
            </ul>
            <dl className="pt-2">
              <Row name="통계 마지막 정리" value={s.until ? `${dayLabel(s.until + "T00:00:00")} 것까지` : "없음"} />
            </dl>
          </Card>
        )}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <Card title="모임방" note={`최근 ${span}일`}>
          <dl>
            <Row name="새로 만든 방" value={`${s.rooms.created}개`} />
            <Row name={`처음 확정된 방${part}`} value={countText(s.rooms.confirmed, "개")} />
            <Row name={`지워진 방${part}`} value={countText(s.rooms.deleted, "개")} />
          </dl>
          <div className="mt-2 border-t border-line pt-1">
            <ShareBar
              unit="개"
              rows={[
                { name: "온라인", n: s.rooms.online },
                { name: "오프라인", n: s.rooms.offline },
                { name: "미정", n: s.rooms.unset },
              ]}
            />
          </div>
        </Card>
        <Card title="쓰는 기기" note="활성 사용자 · 어제까지 30일">
          <ShareBar
            rows={[
              { name: "모바일만", n: s.devices?.mobile ?? 0 },
              { name: "PC만", n: s.devices?.pc ?? 0 },
              { name: "둘 다", n: s.devices?.both ?? 0 },
            ]}
          />
        </Card>
        <Card title="기록 기능" note="지금">
          <dl>
            <Row name="켠 회원" value={partText(s.records.on, s.members.total)} />
            <Row name="기록이 하나 이상 있는 회원" value={`${s.records.has}명`} />
            <Row name="후기·별점이 있는 회원" value={`${s.records.reviewed}명`} />
          </dl>
          <p className="mt-2 text-caption text-sub">작품 이름과 후기 내용은 여기에서 볼 수 없어요</p>
        </Card>
      </div>
    </>
  );
}
