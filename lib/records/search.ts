// 검색·필터·정렬 (클라이언트에서 함. 계획 문서 L-03, 10.6)
import { isVisible, type Collection, type Person, type Play, type RecordsBundle, type Work } from "./types";
import { monthEnd, type DateStr } from "../time";

/** 띄어쓰기·특수문자·대소문자 무시 (DB title_norm과 같은 규칙) */
export function norm(s: string) {
  return s.toLowerCase().replace(/[\s\p{P}\p{S}]/gu, "");
}

/** 비슷한 이름: 정규화한 이름이 같거나, 한쪽이 다른 쪽을 포함하고 길이 차 2자 이하 */
export function similar(a: string, b: string) {
  const x = norm(a);
  const y = norm(b);
  if (!x || !y) return false;
  if (x === y) return true;
  if (Math.min(x.length, y.length) < 2) return false;
  return (x.includes(y) || y.includes(x)) && Math.abs(x.length - y.length) <= 2;
}

/** 회차 날짜 정렬 키 (날짜 모름은 맨 뒤) */
const dateKey = (p: Play) => p.date ?? "";

/** 회차 번호: 날짜순(날짜 모름은 맨 뒤), 같은 날은 시작 시각·만든 순 */
export function orderPlays(plays: Play[]) {
  return [...plays].sort((a, b) => {
    if (!a.date !== !b.date) return a.date ? -1 : 1;
    return dateKey(a).localeCompare(dateKey(b)) || (a.start_min ?? 0) - (b.start_min ?? 0) || a.created_at.localeCompare(b.created_at);
  });
}

export type WorkView = {
  work: Work;
  collection: Collection | undefined;
  /** 완료로 세는 회차 (오래된 순) */
  plays: Play[];
  /** 모든 회차 (제외·안 함 포함) */
  all: Play[];
  latest: Play | undefined;
  /** 확인하지 않은 자동 기록이 있음 */
  auto: boolean;
  /** 시간 있는 회차의 합 (분) */
  minutes: number;
};

/** 작품의 함께한 사람 (여러 회차 합쳐 한 번씩, 자주 함께한 순) */
export function workPeople(plays: Play[]): Person[] {
  const seen = new Map<string, { p: Person; n: number }>();
  for (const pl of plays)
    for (const x of pl.people ?? []) {
      const e = seen.get(x.id);
      if (e) e.n++;
      else seen.set(x.id, { p: x, n: 1 });
    }
  return [...seen.values()].sort((a, b) => b.n - a.n).map((e) => e.p);
}

function summarize(plays: Play[]) {
  return {
    plays,
    latest: plays.findLast((p) => p.date) ?? plays.at(-1),
    auto: plays.some((p) => p.status === "auto"),
    minutes: plays.reduce((sum, p) => sum + (p.start_min != null && p.end_min != null ? p.end_min - p.start_min : 0), 0),
  };
}

export function buildViews(b: RecordsBundle): WorkView[] {
  const byWork = new Map<string, Play[]>();
  for (const p of b.plays) {
    const list = byWork.get(p.work_id) ?? [];
    list.push(p);
    byWork.set(p.work_id, list);
  }
  const cols = new Map(b.collections.map((c) => [c.id, c]));
  const out: WorkView[] = [];
  for (const w of b.works) {
    const all = orderPlays(byWork.get(w.id) ?? []);
    const plays = all.filter(isVisible);
    if (!plays.length) continue;
    out.push({
      work: w,
      collection: cols.get(w.collection_id),
      all,
      ...summarize(plays),
    });
  }
  return out;
}

export type RecordSort = "recent" | "oldest" | "title" | "count" | "time" | "rating";
export const SORTS: { key: RecordSort; label: string }[] = [
  { key: "recent", label: "최신순" },
  { key: "oldest", label: "오래된순" },
  { key: "title", label: "가나다순" },
  { key: "count", label: "횟수" },
  { key: "rating", label:"별점순" },
  { key: "time", label: "누적 시간" },
];

export type RecordFilter = {
  collection: string | "all";
  /** 기간 (월 첫날, 그 달 포함) */
  from: string | null;
  to: string | null;
  /** 확인 안 한 자동 기록도 보여 줌 (기본 켬) */
  includeAuto: boolean;
  role?:string; person?:string; stars?:number; reviewed?:boolean;
};
export const EMPTY_FILTER: RecordFilter = { collection: "all", from: null, to: null, includeAuto: true };

/** 켜진 고급 필터 수 (컬렉션 칩은 빼고) */
export const filterCount = (f: RecordFilter) => (f.from || f.to ? 1 : 0) + (f.includeAuto ? 0 : 1)+[f.role,f.person,f.stars,f.reviewed].filter(Boolean).length;

export type Hit = { view: WorkView; /** 원본 제목에서 찾았으면 그 제목 */ via?: string };

/**
 * 회차가 기간 [from, to](날짜, 양 끝 포함, 빈 값은 열림) 안에 드는지. 검색과 통계가 같이 씀.
 * 월·연도만 아는 회차는 그 달·그해 전체가 기간 안에 들어야 함 (2026년만 아는 기록은 "2026년 1월"에 안 나옴)
 */
export function playInPeriod(p: Pick<Play, "date" | "date_precision">, from: string | null, to: string | null) {
  if (!from && !to) return true;
  if (!p.date || p.date_precision === "unknown") return false;
  const end = p.date_precision === "day" ? p.date : p.date_precision === "month" ? monthEnd(p.date as DateStr) : p.date.slice(0, 4) + "-12-31";
  return (!from || p.date >= from) && (!to || end <= to);
}

export function searchViews(views: WorkView[], q: string, f: RecordFilter, sort: RecordSort): Hit[] {
  const nq = norm(q);
  // 필터는 달 단위: from은 그달 1일, to는 그달 말일
  const from = f.from ? f.from.slice(0, 7) + "-01" : null;
  const to = f.to ? monthEnd((f.to.slice(0, 7) + "-01") as DateStr) : null;
  const hits: Hit[] = [];
  for (const v of views) {
    if (f.collection !== "all" && v.work.collection_id !== f.collection) continue;
    if(f.stars && (v.work.rating??0)<f.stars) continue;
    let plays = v.plays;
    if(f.role) plays=plays.filter(p=>p.role===f.role);
    if(f.person) plays=plays.filter(p=>p.people?.some(x=>norm(x.name).includes(norm(f.person!))));
    if(f.reviewed && !v.work.review && !v.work.one_liner) plays=plays.filter(p=>p.review);
    if (!f.includeAuto) plays = plays.filter((p) => p.status === "confirmed");
    if (from || to) plays = plays.filter((p) => playInPeriod(p, from, to));
    if (!plays.length) continue;
    let via: string | undefined;
    if (nq) {
      const inTitle = norm(v.work.title).includes(nq) || norm(v.collection?.name ?? "").includes(nq);
      if (!inTitle && !plays.some(p=>norm(p.character??"").includes(nq)||norm(p.campaign??"").includes(nq)||p.people?.some(x=>norm(x.name).includes(nq)))) {
        const src = plays.find((p) => p.src_title && norm(p.src_title).includes(nq));
        if (!src) continue;
        via = src.src_title ?? undefined;
      }
    }
    hits.push({ view: plays === v.plays ? v : { ...v, ...summarize(plays) }, via });
  }
  const latestKey = (h: Hit) => (h.view.latest?.date ?? "") + String(h.view.latest?.start_min ?? 0).padStart(4, "0");
  const cmp: Record<RecordSort, (a: Hit, b: Hit) => number> = {
    recent: (a, b) => latestKey(b).localeCompare(latestKey(a)),
    oldest: (a, b) => {
      const x = a.view.plays.find((p) => p.date)?.date ?? "9999";
      const y = b.view.plays.find((p) => p.date)?.date ?? "9999";
      return x.localeCompare(y);
    },
    title: (a, b) => a.view.work.title.localeCompare(b.view.work.title, "ko"),
    count: (a, b) => b.view.plays.length - a.view.plays.length,
    rating: (a,b)=>(b.view.work.rating??0)-(a.view.work.rating??0),
    time: (a, b) => b.view.minutes - a.view.minutes,
  };
  return hits.sort((a, b) => cmp[sort](a, b) || latestKey(b).localeCompare(latestKey(a)));
}

/** 회차 날짜 글자: 정밀도에 맞게 */
export function playDateLabel(p: Pick<Play, "date" | "date_precision">, short = false) {
  if (!p.date || p.date_precision === "unknown") return "날짜 모름";
  const [y, m, d] = p.date.split("-");
  if (p.date_precision === "year") return `${y}년`;
  if (p.date_precision === "month") return short ? `${y}.${m}` : `${y}년 ${Number(m)}월`;
  return short ? `${y.slice(2)}.${m}.${d}` : `${y}.${m}.${d}`;
}
