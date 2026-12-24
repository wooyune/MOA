import type { DateStr } from "./time";

/** 이용 통계는 이 약관 버전부터 안내했음. DB(0046 `_stats_on`)와 같은 값 */
export const STATS_TERMS = 3;

/** 한국 날짜 (기기 시간대와 상관없이) */
export const kstDay = (now: Date): DateStr => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
export const pingKey = (uid: string, day: DateStr, wide: boolean) => `${day}:${wide ? "pc" : "mobile"}:${uid}`;

/** 오늘 이 계정과 이 배치로 이미 보냈으면 거짓 */
export const shouldPing = (last: string | null, uid: string, now: Date, wide: boolean) => last !== pingKey(uid, kstDay(now), wide);
