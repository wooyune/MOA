// 로컬 Postgres로 도는 DB 시나리오 점검의 공통 부분. 실행은 supabase/tests/run-local.sh
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { computeRoom, type AvailRow, type BusyRow } from "../../lib/room";
import { guestMember } from "../../lib/roomGuests";
import type { RoomWithMembers } from "../../lib/rooms";
import { addDays, today } from "../../lib/time";

export const DB = process.env.MOA_TEST_DB ?? "";
const HOST = process.env.PGHOST ?? "/tmp", PORT = process.env.PGPORT ?? "5499";
if (!DB || /supabase/.test(HOST)) throw new Error("로컬 DB에서만 실행해요 (run-local.sh)");
/** 파일(마이그레이션·되돌리기)을 한 트랜잭션으로 적용 */
export const file = (...paths: string[]) =>
  execFileSync("psql", ["-h", HOST, "-p", PORT, "-U", "postgres", "-d", DB, "-q", "-1", "-v", "ON_ERROR_STOP=1", ...paths.flatMap((p) => ["-f", `supabase/${p}`])], { stdio: ["ignore", "ignore", "pipe"] });
export const psql = (sql: string, db = DB) => execFileSync("psql", ["-h", HOST, "-p", PORT, "-U", "postgres", "-d", db, "-AtqX", "-v", "ON_ERROR_STOP=1", "-c", sql], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
export const as = (u: string, sql: string) => `begin; set local role authenticated; set local request.jwt.claims = '${JSON.stringify({ sub: u, role: "authenticated" })}'; ${sql}; commit;`;
export const q = (u: string, sql: string) => psql(as(u, sql));
export const bad = (u: string, sql: string, re: RegExp) => { try { q(u, sql); } catch (e) { assert.match(String((e as { stderr: string }).stderr), re); return; } assert.fail("오류가 나야 함: " + sql); };
export const U = (n: number) => `b0370000-0000-0000-0000-00000000000${n}`;
export const [A, B, C, D] = [1, 2, 3, 4].map(U);
export const t = today(), day = (n: number) => addDays(t, n);
export const dw = (n: number) => new Date(day(n) + "T00:00:00Z").getUTCDay();
export const all = "[0,1,2,3,4,5,6]";
export const routine = (s: number, e: number) => `'[{"days":${all},"start":${s},"end":${e}}]'::jsonb`;
export type R = { room: RoomWithMembers; avail: AvailRow[]; busy: BusyRow[] };
export const load = (room: string, u: string): R => {
  const o = JSON.parse(q(u, `select json_build_object('room', to_json(r), 'members', (select json_agg(m) from room_members m where room_id = r.id), 'avail', (select coalesce(json_agg(a order by id),'[]') from availability a where room_id = r.id), 'busy', room_busy(r.id)) from rooms r where id = '${room}'`));
  o.room.room_members = o.members.map((m: { user_id: string; submitted_at: string }) => guestMember(room, { id: m.user_id, nickname: m.user_id.slice(-1), joined_at: t, submitted_at: m.submitted_at }));
  return o;
};
/** 한 사람이 날마다 시작할 수 있는 시각 */
export const starts = (room: string, u: string, patch: object = {}) => {
  const o = load(room, u); const r = { ...o.room, ...patch } as RoomWithMembers;
  const c = computeRoom(r, r.room_members, o.avail, o.busy);
  return Array.from({ length: 12 }, (_, i) => c.startsOn(day(i + 1)).filter((s) => s.ok.includes(u)).map((s) => s.start / 60).join());
};
export const calc = (room: string, u: string) => { const o = load(room, u); return [true, false].map((use_time) => { const c = computeRoom({ ...o.room, use_time } as RoomWithMembers, o.room.room_members, o.avail, o.busy); return { cand: c.candidates, stats: [...c.stats.values()] }; }); };
export const mk = (u: string, name: string, extra = "") => q(u, `select create_room('${name}','g',240,'${day(1)}','${day(12)}',null,3,null,null,true${extra})`);
export const code = (r: string) => psql(`select invite_code from rooms where id='${r}'`);
export const join = (u: string, r: string) => q(u, `select join_by_code('${code(r)}')`);
export const dl = (days: number[]) => `array[${days.map((d) => `'${day(d)}'`)}]::date[]`;
export const home = (u: string, days: number[], mode: string, kind: string, s: number | null = null, e: number | null = null, keep = "[]", rooms: string[] = []) => {
  const id = q(u, `select set_home_days(${dl(days)},'${mode}','${kind}',${s},${e},'${keep}')`);
  return rooms.length ? apply(u, days, rooms) : id;
};
export const apply = (u: string, days: number[], rooms: string[]) => q(u, `select apply_home_days(${dl(days)},array[${rooms.map((r) => `'${r}'`)}]::uuid[])`);
export const edit = (u: string, r: string, days: number[], kind: string, s: number | null = null, e: number | null = null, keep = "[]") =>
  q(u, `select save_room_days('${r}',array[${days.map((d) => `'${day(d)}'`)}]::date[],'${kind}',${s},${e},'${keep}')`);
export const undo = (u: string, id: string) => q(u, `select undo_avail_change('${id}')`);
export const ev = (u: string, d: number, s: number, e: number, title = "약속", more = "") => psql(`insert into events(user_id,title,date,start_min,end_min${more ? ",repeat_days" : ""}) values('${u}','${title}','${day(d)}',${s},${e}${more ? `,'${more}'` : ""}) returning id`);
export const but = (a: string[], b: string[]) => a.map((x, i) => (x === b[i] ? 0 : i + 1)).filter(Boolean);
