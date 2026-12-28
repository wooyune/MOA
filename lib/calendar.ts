import type { EventRow } from "./schedule";
import { addDays, DAY, weekday, type DateStr } from "./time";

/** 다른 캘린더로 내보낼 일정 하나. 시각은 한국 시각이고 start·end는 date 0시부터의 분(자정을 넘으면 1440보다 큼) */
export type CalEvent = {
  uid: string;
  title: string;
  date: DateStr;
  start: number;
  end: number;
  /** 시간 없는 일정. end는 1440의 배수(하루 = 1440) */
  allDay: boolean;
  place?: string | null;
  note?: string | null;
  url?: string | null;
  /** 요일 반복 (0 = 일) */
  repeat?: { days: number[]; until: DateStr | null; skip: DateStr[] } | null;
  /** 고친 순서. 같은 uid를 다시 가져오면 큰 쪽이 남음 */
  seq?: number;
};

const pad = (n: number) => String(n).padStart(2, "0");
const compact = (d: DateStr) => d.replaceAll("-", "");
/** 날짜 0시부터의 분 → 한국 시각을 UTC로. 브라우저 시간대와 상관없음 */
function utc(date: DateStr, min: number) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, 0, min - 540));
  return `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00Z`;
}
/** 한국 시각 그대로 "20260103T190000" (TZID=Asia/Seoul과 같이 씀) */
function local(date: DateStr, min: number) {
  const t = min % DAY;
  return `${compact(addDays(date, Math.floor(min / DAY)))}T${pad(Math.floor(t / 60))}${pad(t % 60)}00`;
}
const DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
/** 반복은 요일이 밀리지 않게 한국 시각으로 적음. 종료일은 그날까지 포함 */
const rrule = (e: CalEvent) =>
  e.repeat ? `RRULE:FREQ=WEEKLY;BYDAY=${e.repeat.days.map((d) => DAYS[d]).join(",")}${e.repeat.until ? `;UNTIL=${e.allDay ? compact(e.repeat.until) : utc(e.repeat.until, DAY - 1)}` : ""}` : "";
/** 종일 일정의 끝은 "다음 날"을 적는 규칙 (두 형식 모두) */
const lastDay = (e: CalEvent) => addDays(e.date, Math.max(1, Math.ceil(e.end / DAY)));

export function googleUrl(e: CalEvent) {
  const q = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates: e.allDay ? `${compact(e.date)}/${compact(lastDay(e))}` : e.repeat ? `${local(e.date, e.start)}/${local(e.date, e.end)}` : `${utc(e.date, e.start)}/${utc(e.date, e.end)}`, ctz: "Asia/Seoul" });
  const details = [e.note, e.url].filter(Boolean).join("\n");
  if (details) q.set("details", details);
  if (e.place) q.set("location", e.place);
  if (e.repeat) q.set("recur", rrule(e));
  return `https://calendar.google.com/calendar/render?${q}`;
}

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([;,])/g, "\\$1");
/** 한 줄은 75바이트까지. 한글이 중간에 잘리지 않게 글자 단위로 나눔 */
function fold(line: string) {
  const size = (c: string) => new TextEncoder().encode(c).length;
  let out = "", n = 0;
  for (const c of line) {
    if (n + size(c) > 75) {
      out += "\r\n ";
      n = 1;
    }
    out += c;
    n += size(c);
  }
  return out;
}

export function icsText(e: CalEvent, now = new Date()) {
  const time = (name: string, min: number) => (e.repeat ? `${name};TZID=Asia/Seoul:${local(e.date, min)}` : `${name}:${utc(e.date, min)}`);
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//MOA//MOA Calendar//KO",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      ...(e.repeat && !e.allDay ? ["BEGIN:VTIMEZONE", "TZID:Asia/Seoul", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:KST", "END:STANDARD", "END:VTIMEZONE"] : []),
      "BEGIN:VEVENT",
      `UID:${e.uid}@moa`,
      `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
      `SEQUENCE:${e.seq ?? 0}`,
      ...(e.allDay ? [`DTSTART;VALUE=DATE:${compact(e.date)}`, `DTEND;VALUE=DATE:${compact(lastDay(e))}`] : [time("DTSTART", e.start), time("DTEND", e.end)]),
      ...(e.repeat ? [rrule(e), ...e.repeat.skip.map((d) => (e.allDay ? `EXDATE;VALUE=DATE:${compact(d)}` : `EXDATE;TZID=Asia/Seoul:${local(d, e.start)}`))] : []),
      `SUMMARY:${esc(e.title)}`,
      ...(e.place ? [`LOCATION:${esc(e.place)}`] : []),
      ...(e.note ? [`DESCRIPTION:${esc(e.note)}`] : []),
      ...(e.url ? [`URL:${e.url}`] : []),
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
/** 파일 이름에 못 쓰는 글자를 뺌 */
export const icsName = (title: string) => `${title.replace(/[\\/:*?"<>|\p{Cc}]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 40) || "MOA 일정"}.ics`;

/** 내 캘린더의 일정(개인·기간·반복) → 내보낼 값. 메모는 켤 때만 넣음 */
export function fromEvent(ev: EventRow, note = false): CalEvent {
  const days = ev.repeat_days?.length ? ev.repeat_days : null;
  // 첫날이 반복 요일이 아니면 실제 첫 회차로 옮김 (첫날은 규칙과 상관없이 일정이 하나 생김)
  let date = ev.date;
  while (days && !days.includes(weekday(date))) date = addDays(date, 1);
  return {
    uid: ev.id,
    title: ev.title || "일정",
    date,
    start: ev.all_day ? 0 : ev.start_min,
    end: ev.period_end_min ?? (ev.all_day ? DAY : ev.end_min),
    allDay: !!ev.all_day,
    note: note ? ev.memo : null,
    repeat: days && { days, until: ev.repeat_until, skip: ev.exceptions ?? [] },
  };
}

/** 확정된 모임 → 내보낼 값. 시간 미정이면 종일 */
export const fromRoom = (r: { id: string; name: string; game: string; confirmed_date: DateStr | null; confirmed_start: number | null; playtime_min: number; confirmed_at?: string | null }, dateOnly: boolean, extra: Pick<CalEvent, "place" | "note" | "url"> = {}): CalEvent => ({
  uid: `room-${r.id}`,
  title: r.name,
  date: r.confirmed_date!,
  start: dateOnly ? 0 : r.confirmed_start!,
  end: dateOnly ? DAY : r.confirmed_start! + r.playtime_min,
  allDay: dateOnly,
  seq: r.confirmed_at ? Math.floor(new Date(r.confirmed_at).getTime() / 60000) : 0,
  ...extra,
});
