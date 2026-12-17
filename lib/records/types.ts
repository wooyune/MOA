// 나의 기록 (계획 문서 4장). 표는 모두 나만 봄
import type { DateStr } from "@/lib/time";

export type Collection = {
  id: string;
  name: string;
  icon: string;
  /** null = 회색 */
  color: string | null;
  position: number;
  /** 카테고리 없는 일정("기본")을 받는 컬렉션 */
  link_default: boolean;
  default_collect_from: DateStr | null;
};

export type CollectionLink = { category_id: string; collection_id: string; collect_from: DateStr | null };

export const roles = { player: "플레이어", gm: "GM", sub_gm: "보조 GM", watch: "관전", etc: "기타" } as const;
export type Role = keyof typeof roles;
export type Person = { id: string; name: string; role: Role | null };
export type Work = {
  rating: number | null;
  /** 몇 인 작품인지 ("4인"). 없으면 null */
  players: number | null;
  one_liner: string | null;
  review: string | null;
  spoiler_memo: string | null;
  cover_path: string | null;
  id: string;
  collection_id: string;
  title: string;
  title_edited: boolean;
  source_series: string | null;
  source_room: string | null;
  /** 같은 컬렉션에 이름이 비슷한 작품이 있음 ("같은 작품일까요?") */
  dup_hint: boolean;
  /** 직접 옮긴 작품 (수집이 컬렉션을 되돌리지 않음). 목록에서는 읽지 않고 옮길 때만 씀 */
  collection_edited?: boolean;
  created_at: string;
};

export type PlayStatus = "auto" | "confirmed" | "not_played" | "excluded";
export type DatePrecision = "day" | "month" | "year" | "unknown";

export type Play = {
  role: Role | null;
  character: string | null;
  campaign?: string | null;
  people?: Person[];
  memo: string | null;
  review: string | null;
  id: string;
  work_id: string;
  source_type: "event" | "meeting" | "manual" | "shared";
  source_key: string | null;
  source_event_id: string | null;
  source_room_id: string | null;
  source_gone: boolean;
  src_category: string | null;
  src_title: string | null;
  /** 정밀도에 맞게: month면 1일, year면 1월 1일, unknown이면 null */
  date: DateStr | null;
  date_precision: DatePrecision;
  start_min: number | null;
  end_min: number | null;
  /** 직접 넣은 플레이 시간(분). 시작~끝 시간이 없을 때만 씀 */
  play_minutes?: number | null;
  time_edited: boolean;
  status: PlayStatus;
  seq_override: number | null;
  created_at: string;
};

export type RecordsBundle = { collections: Collection[]; links: CollectionLink[]; works: Work[]; plays: Play[] };

export type SyncResult = { skipped: boolean; added: number; removed: number; gone: number };

/** 목록에 보이는 회차 (완료로 셈) */
export const isVisible = (p: Play) => p.status === "auto" || p.status === "confirmed";

/** 지난 일정을 어디부터 모을지 */
export type CollectRange = "all" | "1y" | "3m" | "now";
export const COLLECT_RANGES: { key: CollectRange; label: string }[] = [
  { key: "all", label: "전부" },
  { key: "1y", label: "최근 1년" },
  { key: "3m", label: "최근 3개월" },
  { key: "now", label: "지금부터만" },
];

/** "기본"(카테고리 없는 일정)을 고를 때 쓰는 키 */
export const DEFAULT_KEY = "default";

/** 회차 플레이 시간(분): 시작~끝 시간이 있으면 그 차이, 없으면 직접 넣은 값 */
export const playMinutes = (p: Pick<Play, "start_min" | "end_min" | "play_minutes">) =>
  p.start_min != null && p.end_min != null ? p.end_min - p.start_min : (p.play_minutes ?? 0);
