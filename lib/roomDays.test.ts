import assert from "node:assert/strict";
import { test } from "node:test";
import type { HomeAvail } from "./avail";
import { barsOn, countDays, dayView, draftItems, guestMap, homeDiff, mostOverlap, sourceText, startText, storedWindows, trimDraft, type DaysSource } from "./roomDays";
import { rowsMap, type AvailRow, type RoomRow } from "./room";
import { slotRows } from "./roomGuests";
import type { EventRow } from "./schedule";
import { addDays, DAY, today } from "./time";

const d = (n: number) => addDays(today(), n);
const room = { id: "r", playtime_min: 180, range_start: d(0), range_end: d(20), pref_start: null, pref_end: null } as RoomRow;
const row = (n: number, start_min: number, end_min: number, kind: AvailRow["kind"] = "free"): AvailRow => ({ user_id: "me", date: d(n), start_min, end_min, kind });
const event = (n: number, s: number, e: number, patch = {}) => ({ id: "e" + n, kind: "personal", title: "약속", date: d(n), start_min: s, end_min: e, repeat_days: null, repeat_until: null, exceptions: [], ...patch }) as unknown as EventRow;
const everyday = [{ days: [0, 1, 2, 3, 4, 5, 6], start: 1200, end: 1380 }];
const home = (patch: Partial<HomeAvail> = {}): HomeAvail => ({ days: [], offs: [], routine: { online: everyday, offline: null }, applyEvents: true, ...patch });
const src = (patch: Partial<DaysSource> = {}): DaysSource => ({ room, me: "me", avail: [], busy: undefined, events: [], days: [], submitted: true, guest: false, applyEvents: true, mode: "online", home: home(), ...patch });

test("자정을 넘긴 저장 줄은 전날에 이어 붙이고 다음 날 것으로 세지 않음", () => {
  const rows = [row(1, 1200, 1440), row(2, 0, 120), row(2, 1200, 1380)];
  assert.deepEqual(storedWindows(rows, d(1)), [{ start: 1200, end: 1560 }]);
  assert.deepEqual(storedWindows(rows, d(2)), [{ start: 1200, end: 1380 }]);
});

test("예전 응답: 저장된 값 그대로, 겹치는 내 일정만 빠짐", () => {
  const ev = event(1, 1200, 1260);
  const s = src({ avail: [row(1, 1140, 1380), row(3, 0, 1440)], busy: { user_id: "me", events: [ev], day_offs: [] }, events: [ev] });
  const v = dayView(s, {}, d(1));
  assert.equal(v.status, "part");
  assert.deepEqual(v.free, [{ start: 1140, end: 1200 }, { start: 1260, end: 1380 }]);
  assert.equal(v.cut[0].event.title, "약속");
  assert.equal(dayView(s, {}, d(3)).status, "ok");
  assert.equal(dayView(s, {}, d(4)).status, "none");
});

test("일정이 있어도 됨으로 고친 예전 날은 일정을 빼지 않음", () => {
  const ev = event(1, 1200, 1260);
  const s = src({ avail: [row(1, 1140, 1380), row(1, 0, 1440, "start")], busy: { user_id: "me", events: [ev], day_offs: [] } });
  assert.equal(dayView(s, {}, d(1)).status, "ok");
});

test("홈 기준: 평소 시간은 플레이타임만큼 늘리고, 불가능·아직 안 정함을 나눔", () => {
  const s = src({ submitted: false, home: home({ offs: [d(2)] }) });
  assert.deepEqual(dayView(s, {}, d(1)).free, [{ start: 1200, end: 1560 }]);
  assert.equal(dayView(s, {}, d(2)).status, "none");
  assert.equal(dayView({ ...s, mode: "offline", home: home() }, {}, d(1)).status, "unset");
});

test("고치는 중: 바꾼 날만 달라지고 확정 모임은 늘 빠짐", () => {
  const meet = event(1, 1200, 1260, { kind: "meeting" });
  const s = src({ avail: [row(1, 0, 1440)], events: [meet, event(5, 0, DAY, { kind: "meeting", all_day: true })] });
  const draft = { [d(1)]: { kind: "all" as const, time: null, keep: [] }, [d(2)]: { kind: "off" as const, time: null, keep: [] } };
  assert.equal(dayView(s, draft, d(1)).status, "part");
  assert.equal(dayView(s, draft, d(2)).set, "off");
  assert.equal(dayView(s, {}, d(5)).lock?.kind, "meeting");
  assert.deepEqual(countDays((x) => dayView(s, draft, x), [d(1), d(2)]), { ok: 0, part: 1, none: 1, unset: 0 });
});

test("저장할 값: 같은 내용은 묶고, 필요 없는 되돌리기는 뺌", () => {
  const off = { kind: "off" as const, time: null, keep: [] };
  const base = { kind: "base" as const, time: null, keep: [] };
  const time = { kind: "time" as const, time: { start: 1140, end: 1380 }, keep: [] };
  const s = src({ days: [{ date: d(3), pinned: true, state: "open", keep: [] }] });
  const t = trimDraft(s, true, { [d(1)]: off, [d(2)]: off, [d(3)]: base, [d(4)]: base, [d(5)]: time });
  assert.deepEqual(Object.keys(t).sort(), [d(1), d(2), d(3), d(5)].sort());
  assert.deepEqual(draftItems(t), [
    { days: [d(1), d(2)], kind: "off", keep: [] },
    { days: [d(3)], kind: "base", keep: [] },
    { days: [d(5)], kind: "time", start: 1140, end: 1380, keep: [] },
  ]);
  assert.equal(Object.keys(trimDraft(s, false, { [d(4)]: base })).length, 1);
});

test("게스트: 고치지 않은 날은 저장된 그대로 다시 저장", () => {
  const avail = [row(1, 1200, 1440), row(2, 0, 120), row(4, 600, 900)];
  const s = src({ guest: true, home: null, avail });
  assert.deepEqual(slotRows(guestMap(s, {})), avail.map(({ date, start_min, end_min }) => ({ date, start_min, end_min })));
  const next = slotRows(guestMap(s, { [d(1)]: { kind: "off", time: null, keep: [] } }));
  assert.deepEqual(next, [{ date: d(4), start_min: 600, end_min: 900 }]);
});

test("시간 띠와 시작 문구", () => {
  const map = rowsMap(room, [row(1, 1200, 1440), row(2, 0, 120), row(2, 1200, 1380)]);
  assert.deepEqual(barsOn(map, d(1)), [{ start: 1200, end: 1560 }]);
  assert.deepEqual(barsOn(map, d(2)), [{ start: 1200, end: 1380 }]);
  assert.deepEqual(barsOn(map, d(2), true), [{ start: 0, end: 120 }, { start: 1200, end: 1380 }]);
  assert.equal(startText([1200, 1230, 1260]), "20:00~21:00 사이에 시작");
  assert.equal(startText([1200]), "20:00 시작");
});

test("함께 되는 시간: 가장 많이 겹치는 곳만, 긴 것부터, 사람이 바뀌면 나눔", () => {
  const p = (id: string, ...w: [number, number][]) => ({ id, bars: w.map(([start, end]) => ({ start: start * 60, end: end * 60 })) });
  const all = mostOverlap([p("a", [0, 9], [13, 33]), p("b", [13, 27]), p("c", [0, 14], [17, 25]), p("d", [0, 24])]);
  assert.deepEqual(all.map((o) => [o.start / 60, o.end / 60, o.ids.length]), [[17, 24, 4], [13, 14, 4]]);
  const two = mostOverlap([p("a", [10, 14]), p("b", [10, 12]), p("c", [12, 14])]);
  assert.deepEqual(two.map((o) => o.ids), [["a", "b"], ["a", "c"]]);
  assert.deepEqual(mostOverlap([p("a", [10, 12]), p("b", [12, 14])]), []);
  assert.deepEqual(mostOverlap([]), []);
});

test("홈에도 넣을지 묻는 날: 홈과 달라지는 날만, [홈 기준]·게스트는 묻지 않음", () => {
  const s = src({ submitted: false, home: home({ offs: [d(1)] }) });
  const off = { kind: "off", time: null, keep: [] } as const;
  const draft = { [d(1)]: { ...off, keep: [] }, [d(2)]: { ...off, keep: [] }, [d(3)]: { kind: "base" as const, time: null, keep: [] } };
  assert.deepEqual(Object.keys(homeDiff(s, draft)), [d(2)]);
  assert.deepEqual(homeDiff({ ...s, guest: true }, draft), {});
});

test("그날 시간이 어디서 왔는지", () => {
  const s = src({ submitted: false });
  assert.match(sourceText(s, true, {}, d(1)), /시작 가능 시간\(20:00~23:00\)에 플레이타임 3시간/);
  const now = { ...s, home: home({ routine: { online: everyday.map((r) => ({ ...r, active: true as const })), offline: null } }) };
  assert.match(sourceText(now, true, {}, d(1)), /평소 플레이 가능 시간\(20:00~23:00\) 그대로/);
  assert.deepEqual(dayView(now, {}, d(1)).free, [{ start: 1200, end: 1380 }]);
  assert.match(sourceText(s, true, { [d(1)]: { kind: "off", time: null, keep: [] } }, d(1)), /저장 전/);
  assert.match(sourceText(src({ submitted: true, avail: [row(1, 600, 900)] }), false, {}, d(1)), /예전에 낸 응답/);
});
