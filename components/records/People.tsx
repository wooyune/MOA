"use client";
import { useState, useEffect } from "react";
import { fetchFriendships, fullName } from "@/lib/friends";
import { getGroups, type Group } from "@/lib/records/social";
import { useSession } from "@/lib/session";
import { useRecords } from "@/lib/records/store";
import { sb } from "@/lib/supabase/client";
import { roles, isVisible, type Play, type Person, type Role } from "@/lib/records/types";
import { field } from "./Journal";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import type { Profile } from "@/lib/room";

export function RolePicker({ label, value, onChange }: { label: string; value: Role | null; onChange: (r: Role | null) => void }) {
  return (
    <select
      aria-label={label}
      className="min-h-10 rounded-lg bg-fill px-2 text-sm"
      value={value ?? ""}
      onChange={(e) => onChange((e.target.value as Role) || null)}
    >
      <option value="">미지정</option>
      {Object.entries(roles).map(([key, name]) => (
        <option key={key} value={key}>
          {name}
        </option>
      ))}
    </select>
  );
}
/** 친구 목록은 기록 화면 여러 곳(카드·함께한 사람)이 같이 쓰니 1분 동안 한 번만 불러옴 */
let friendCache: { me: string; at: number; p: Promise<Profile[]> } | null = null;
const loadFriends = (me: string) => {
  if (friendCache?.me !== me || Date.now() - friendCache.at > 60_000) {
    const p = fetchFriendships(me).then((data) => data.filter((f) => f.status === "accepted" && f.other).map((f) => f.other));
    p.catch(() => {
      if (friendCache?.p === p) friendCache = null;
    });
    friendCache = { me, at: Date.now(), p };
  }
  return friendCache.p;
};
export function useFriends() {
  const me = useSession().user?.id;
  const [friends, set] = useState<Profile[] | null>(null);
  const [failed, fail] = useState(false);
  useEffect(() => {
    if (!me) return;
    let live = true;
    loadFriends(me).then(
      (data) => {
        if (live) set(data);
      },
      () => {
        if (live) fail(true);
      },
    );
    return () => {
      live = false;
    };
  }, [me]);
  return { friends, failed };
}
export function People({
  people,
  set,
  room,
  editingGroup,
}: {
  editingGroup?: boolean;
  people: Person[];
  set: (a: Person[]) => void;
  room?: string | null;
}) {
  const { bundle } = useRecords();
  const { friends, failed } = useFriends();
  const [groups, fill] = useState<Group[]>([]);
  useEffect(() => {
    if (editingGroup) return;
    let live = true;
    getGroups().then(
      (items) => {
        if (live) fill(items);
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [editingGroup]);
  const me = useSession().user?.id;
  const [q, query] = useState(""),
    [roomMembers, load] = useState<{ id: string; name: string }[]>([]);
  const members = roomMembers.map((m) => m.id);
  useEffect(() => {
    if (!room) return;
    let live = true;
    void sb()
      .from("room_members")
      .select("user_id, profiles(nickname, tag)")
      .eq("room_id", room)
      .then(({ data }) => {
        if (live)
          load(
            (data ?? []).map((m) => {
              const pr = (Array.isArray(m.profiles) ? m.profiles[0] : m.profiles) as { nickname: string | null; tag: string | null } | null;
              return { id: m.user_id as string, name: fullName(pr) || "알 수 없는 멤버" };
            }),
          );
      });
    return () => {
      live = false;
    };
  }, [room]);
  const contacts = new Map<string, Person>(),
    freq = new Map<string, number>(),
    last = new Map<string, string>();
  for (const p of bundle?.plays ?? [])
    if (isVisible(p))
      for (const x of p.people ?? []) {
        if (x.id.startsWith("local:")) contacts.set(x.id, { ...x, role: null });
        freq.set(x.id, (freq.get(x.id) ?? 0) + 1);
        if (p.date && p.date > (last.get(x.id) ?? "")) last.set(x.id, p.date);
      }
  for (const f of friends ?? []) contacts.set(f.id, { id: f.id, name: fullName(f), role: null });
  const [recent, sort] = useState(false);
  const options = [...contacts.values()]
    .filter((x) => !people.some((y) => y.id === x.id) && x.name.toLowerCase().includes(q.trim().toLowerCase()))
    .sort(
      (a, b) =>
        Number(members.includes(b.id)) - Number(members.includes(a.id)) ||
        (recent ? (last.get(b.id) ?? "").localeCompare(last.get(a.id) ?? "") : (freq.get(b.id) ?? 0) - (freq.get(a.id) ?? 0)),
    );
  const add = (x: Person) => {
    set([...people, x]);
    query("");
  };
  // L-08 확정 모임: 모임 멤버 중 아직 넣지 않은 사람을 "왔어요"로 넣음. 친구가 아니면 이름만 지인으로 (같은 이름 지인이 있으면 그 사람)
  const asPerson = (m: { id: string; name: string }): Person => {
    if (friends?.some((f) => f.id === m.id)) return { id: m.id, name: m.name, role: null };
    const local = [...contacts.values()].find((c) => c.id.startsWith("local:") && c.name === m.name);
    return local ? { ...local, role: null } : { id: "local:" + crypto.randomUUID(), name: m.name, role: null };
  };
  const unchecked = friends
    ? roomMembers.filter((m) => m.id !== me && !people.some((y) => y.id === m.id || (y.id.startsWith("local:") && y.name === m.name)))
    : [];
  return (
    <div className="flex flex-col gap-2">
      <p className="text-caption text-sub">내 기록에만 남고 친구에게 알림이 가지 않아요.</p>
      {unchecked.length > 0 && (
        <div className="rounded-lg bg-sky-light p-3">
          <div className="flex items-center justify-between gap-2">
            <b className="text-sm">참석 확인할 모임 멤버 {unchecked.length}명</b>
            <Button size="sm" variant="outline" onClick={() => set([...people, ...unchecked.map(asPerson)])}>
              모두 왔어요
            </Button>
          </div>
          <ul className="mt-1">
            {unchecked.map((m) => (
              <li key={m.id} className="flex min-h-11 items-center gap-2 text-sm">
                <span className="min-w-0 flex-1 truncate">
                  {m.name}
                  {!friends?.some((f) => f.id === m.id) && <span className="text-caption text-sub"> · 친구가 아니라 지인으로 넣어요</span>}
                </span>
                <Button size="sm" variant="soft" onClick={() => add(asPerson(m))}>
                  왔어요
                </Button>
              </li>
            ))}
          </ul>
          <p className="text-caption text-sub">안 온 사람은 넣지 않으면 돼요.</p>
        </div>
      )}
      {groups.length > 0 && friends && (
        <select
          aria-label="고정 멤버 불러오기"
          value=""
          className={field}
          onChange={(e) => {
            const g = groups.find((x) => x.id === e.target.value);
            if (g)
              set([
                ...people,
                ...g.people.filter((x) => (x.id.startsWith("local:") || contacts.has(x.id)) && !people.some((y) => y.id === x.id)),
              ]);
          }}
        >
          <option value="">고정 멤버 불러오기</option>
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      )}
      {people.map((x) => (
        <div key={x.id} className="flex items-center gap-1">
          <span className="min-w-0 flex-1 break-all text-sm font-semibold">{contacts.get(x.id)?.name ?? x.name}</span>
          <RolePicker
            label={x.name + " 역할"}
            value={x.role}
            onChange={(role) => set(people.map((y) => (y.id === x.id ? { ...y, role } : y)))}
          />
          <button aria-label={x.name + " 빼기"} className="size-10 text-sub" onClick={() => set(people.filter((y) => y.id !== x.id))}>
            ×
          </button>
        </div>
      ))}
      <input
        className={field}
        placeholder="친구 검색 또는 이름 입력"
        aria-label="함께한 사람 검색"
        maxLength={40}
        value={q}
        onChange={(e) => query(e.target.value)}
      />
      {q.trim() && (
        <Button variant="outline" size="sm" onClick={() => add({ name: q.trim(), id: "local:" + crypto.randomUUID(), role: null })}>
          새 지인으로 추가
        </Button>
      )}
      {failed && <p>친구를 불러오지 못했어요.</p>}
      <button className="self-end py-1 text-caption text-navy" onClick={() => sort(!recent)}>
        {recent ? "최근순" : "자주 함께한 순"} ↕
      </button>
      <div className="max-h-48 overflow-y-auto">
        {options.map((x) => (
          <button key={x.id} className="flex min-h-11 w-full items-center gap-2 text-left text-sm" onClick={() => add(x)}>
            <Avatar profile={friends?.find((f) => f.id === x.id) ?? { nickname: x.name }} size={26} />
            <span className="min-w-0 flex-1 truncate">{x.name}</span>
            <span className="text-caption text-sub">
              {members.includes(x.id) ? "모임 멤버" : x.id.startsWith("local:") ? "지인" : "친구"} · {freq.get(x.id) ?? 0}회
            </span>
            ＋
          </button>
        ))}
      </div>
    </div>
  );
}
export type Notes = Pick<Play, "role" | "people" | "campaign" | "memo" | "review" | "seq_override" | "character"> & Partial<Pick<Play,"source_room_id">>;
export function SessionNotes<T extends Notes>({ value, set }: { value: T; set: (p: T) => void }) {
  const { bundle } = useRecords();
  const campaignNames = [...new Set((bundle?.plays ?? []).map((p) => p.campaign?.trim()).filter((c): c is string => !!c))];
  return (
    <div className="flex flex-col gap-3 text-sm">
      <div className="flex items-center justify-between">
        내 역할
        <RolePicker label="내 역할" value={value.role} onChange={(role) => set({ ...value, role })} />
      </div>
      {value.people && (
        <details>
          <summary className="cursor-pointer py-2 font-bold text-navy">함께한 사람 {value.people.length}명 · 편집</summary>
          <People room={value.source_room_id} people={value.people} set={(people) => set({ ...value, people })} />
        </details>
      )}
      <details>
        <summary className="cursor-pointer py-2 font-bold text-navy">캐릭터 · 캠페인 · 회차 후기</summary>
        <div className="flex flex-col gap-3 pt-2">
          <label>
            캐릭터 이름
            <input
              className={field}
              maxLength={30}
              value={value.character ?? ""}
              onChange={(e) => set({ ...value, character: e.target.value || null })}
            />
          </label>
          {value.people && (
            <label>
              캠페인 이름
              <input
                className={field}
                maxLength={30}
                list="record-campaigns"
                placeholder="같은 캠페인끼리 묶어 회차를 따로 세요"
                value={value.campaign ?? ""}
                onChange={(e) => set({ ...value, campaign: e.target.value || null })}
              />
              <datalist id="record-campaigns">
                {campaignNames.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </label>
          )}
          <label>
            회차 번호
            <input
              className={field}
              type="number"
              min={1}
              max={9999}
              placeholder="날짜순 자동 (캠페인 안에서 셈)"
              value={value.seq_override ?? ""}
              onChange={(e) => set({ ...value, seq_override: Math.max(0, Math.min(9999, Math.floor(Number(e.target.value)))) || null })}
            />
          </label>
          <label>
            메모
            <textarea
              className={field}
              maxLength={500}
              value={value.memo ?? ""}
              onChange={(e) => set({ ...value, memo: e.target.value || null })}
            />
          </label>
          <label>
            회차 후기
            <textarea
              className={field}
              maxLength={2000}
              value={value.review ?? ""}
              onChange={(e) => set({ ...value, review: e.target.value || null })}
            />
          </label>
        </div>
      </details>
    </div>
  );
}
