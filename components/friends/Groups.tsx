"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Sheet from "@/components/common/Sheet";
import { SkeletonRow } from "@/components/common/Skeleton";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { People, useFriends } from "@/components/records/People";
import { eligible, summary, teams } from "@/lib/records/insights";
import { nextRoom } from "@/lib/records/roomDraft";
import { playDateLabel } from "@/lib/records/search";
import { getGroups, saveGroup, type Group } from "@/lib/records/social";
import { useRecords } from "@/lib/records/store";
import type { Person } from "@/lib/records/types";
import { reportFail } from "@/lib/report";
import { accounts, copyOptions, groupPeople, groupRooms, roomTeams, sameGroup } from "@/lib/roomCare";
import { fetchMyRooms, type RoomWithMembers } from "@/lib/rooms";
import { durationLabel } from "@/lib/time";

/** 친구 탭 [내 그룹]. 나만 보고, 저장해도 상대에게 알리지 않음. 예전 기록 탭 "고정 멤버"와 같은 자료 */
export default function Groups({ me }: { me: string }) {
  const router = useRouter();
  const toast = useToast();
  const { bundle } = useRecords();
  const { friends } = useFriends();
  const [data, setData] = useState<{ groups: Group[]; rooms: RoomWithMembers[] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [draft, edit] = useState<Group | null>(null);
  const [first, setFirst] = useState("");
  const [drop, setDrop] = useState(false);
  const [askDelete, setAskDelete] = useState<Group | null>(null);
  const [records, showRecords] = useState<Group | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [groups, now, past] = await Promise.all([getGroups(), fetchMyRooms(), fetchMyRooms(true)]);
      setData({ groups, rooms: [...now, ...past] });
      setFailed(false);
    } catch (e) {
      reportFail("friends", "load", e);
      setFailed(true);
    }
  }, []);
  useEffect(() => {
    const t = setTimeout(() => void load(), 0);
    return () => clearTimeout(t);
  }, [load]);

  const friendOf = (id: string) => friends?.find((f) => f.id === id);
  const name = (x: Person) => {
    const f = friendOf(x.id);
    return f ? (f.nickname ?? x.name) : x.name.split("#")[0];
  };
  const open = (g: Group) => {
    setFirst(JSON.stringify(g));
    edit(g);
  };
  const run = async (job: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await job();
      await load();
      toast(done);
      return true;
    } catch (e) {
      reportFail("friends", "save", e);
      const m = (e as Error).message ?? "";
      toast(/duplicate key/.test(m) ? "이미 쓰는 그룹 이름이에요" : /invalid friend/.test(m) ? "친구이거나 같은 모임방에 있는 회원만 넣을 수 있어요" : "저장하지 못했어요. 다시 시도해 주세요.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const make = (g: Group) => {
    const ids = accounts(g);
    // 가장 최근에 함께한 방의 설정을 가져와 바로 만들 수 있게 함. 날짜 범위는 새로 정함
    const last = groupRooms(g, data!.rooms).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
    const options = last ? copyOptions(last, last.room_members.length, null) : {};
    router.push(nextRoom(me, ids, last?.game ?? "", { ...options, capacity: Math.min(20, Math.max(options.capacity ?? 0, g.people.length + 1)), names: Object.fromEntries(g.people.map((p) => [p.id, name(p)])) }));
  };

  if (failed) return <EmptyState title="내 그룹을 불러오지 못했어요" description="인터넷 연결을 확인하고 다시 시도해 주세요" action={<Button variant="soft" onClick={() => void load()}>다시 시도</Button>} />;
  if (!data)
    return (
      <div className="flex flex-col gap-2" aria-busy="true">
        <SkeletonRow />
        <SkeletonRow />
      </div>
    );

  const plays = bundle ? eligible(bundle) : [];
  const past = data.rooms.filter((r) => r.ended_at);
  const ideas: { people: Person[]; n: number }[] = [
    ...roomTeams(past, me).map(({ room, n }) => ({ people: groupPeople(room.room_members.filter((m) => !m.guest), me), n })),
    ...teams(plays)
      .filter(([, n]) => n >= 2)
      .map(([ids, n]) => ({ n, people: ids.split(",").map((id) => ({ ...plays.flatMap((p) => p.people ?? []).find((x) => x.id === id)!, role: null })) })),
  ];
  const seen = new Set<string>();
  const recommended = ideas
    .filter(({ people }) => {
      const key = people.map((p) => p.id).sort().join();
      if (seen.has(key) || sameGroup(data.groups, people) || data.groups.some((g) => g.people.map((p) => p.id).sort().join() === key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, 3);
  const played = (g: Group) => plays.filter((p) => g.people.every((x) => p.people?.some((y) => y.id === x.id)));

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <p className="flex-1 text-[13px] text-sub">나만 볼 수 있고, 저장해도 초대나 알림이 가지 않아요.</p>
        <Button size="sm" variant="soft" onClick={() => open({ name: "", people: [] })}>
          그룹 만들기
        </Button>
      </div>
      {!data.groups.length && <EmptyState title="아직 그룹이 없어요" description="자주 모이는 멤버를 묶어 두면 한 번에 모임을 만들 수 있어요. 모임방의 [같은 멤버로 다음 모임 만들기]에서도 저장할 수 있어요." />}
      <ul className="grid gap-3 md:grid-cols-2">
        {data.groups.map((g) => {
          const met = groupRooms(g, past).length;
          const list = played(g);
          return (
            <li key={g.id} className="flex min-w-0 flex-col gap-3 rounded-xl bg-surface px-4 pb-4 pt-2.5 shadow-[0_0_0_1px_var(--color-line)]">
              <div className="flex items-start gap-1">
                <div className="min-w-0 flex-1 pt-1.5">
                  <h3 className="break-words text-subtitle font-bold">{g.name}</h3>
                  <p className="text-[13px] text-sub">
                    나 포함 {g.people.length + 1}명 · 함께한 모임 {met}회
                  </p>
                </div>
                <MoreMenu
                  label={`${g.name} 메뉴`}
                  items={[
                    { label: "그룹 수정", onSelect: () => open(g) },
                    ...(list.length ? [{ label: "함께한 기록 보기", onSelect: () => showRecords(g) }] : []),
                    { label: "그룹 삭제", danger: true, onSelect: () => setAskDelete(g) },
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <span className="flex shrink-0 -space-x-2" aria-hidden>
                  {g.people.slice(0, 4).map((x) => (
                    <span key={x.id} className="rounded-full shadow-[0_0_0_2px_var(--color-surface)]">
                      <Avatar profile={friendOf(x.id) ?? { nickname: name(x) }} size={28} tone={x.id.startsWith("local:") ? "fill" : "sky"} />
                    </span>
                  ))}
                </span>
                <p className="line-clamp-2 min-w-0 flex-1 text-sm">{g.people.map(name).join(", ")}</p>
              </div>
              <Button block className="mt-auto" onClick={() => make(g)}>
                모임 만들기
              </Button>
            </li>
          );
        })}
      </ul>
      {recommended.length > 0 && (
        <section aria-label="자주 함께한 조합" className="pt-2">
          <h2 className="pb-1.5 text-caption font-bold text-sub">자주 함께한 조합</h2>
          <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
            {recommended.map(({ people, n }) => (
              <li key={people.map((p) => p.id).join()} className="border-b border-line last:border-0">
                <button type="button" onClick={() => open({ name: "", people })} className="flex min-h-14 w-full items-center gap-2 px-3.5 py-2 text-left">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-body font-semibold">{people.map(name).join(", ")}</span>
                    <span className="block text-caption text-sub">{n}회 함께했어요 · 그룹으로 저장하기</span>
                  </span>
                  <Icon name="plus" size={18} className="shrink-0 text-navy" />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {draft && (
        <Sheet
          full
          open
          title={draft.id ? "그룹 수정" : "그룹 만들기"}
          onClose={() => (busy ? undefined : JSON.stringify(draft) !== first ? setDrop(true) : edit(null))}
          footer={
            <Button
              size="lg"
              block
              loading={busy}
              disabled={!draft.name.trim() || !draft.people.length || draft.people.length > 30}
              onClick={async () => {
                if (await run(() => saveGroup({ ...draft, name: draft.name.trim() }), "그룹을 저장했어요")) edit(null);
              }}
            >
              {draft.people.length > 30 ? "30명까지 넣을 수 있어요" : `저장 · 나 포함 ${draft.people.length + 1}명`}
            </Button>
          }
        >
          <div className="flex flex-col gap-4 pb-2">
            <TextField label="그룹 이름" placeholder="예: 금요일 TRPG" value={draft.name} maxLength={30} showCount onChange={(e) => edit({ ...draft, name: e.target.value })} />
            <div>
              <p className="pb-1 text-[13px] font-semibold">멤버</p>
              <People editingGroup people={draft.people} set={(people) => edit({ ...draft, people })} />
            </div>
          </div>
        </Sheet>
      )}
      {records && (
        <Sheet open title={records.name} onClose={() => showRecords(null)}>
          {(() => {
            const list = played(records);
            const s = summary(list);
            return (
              <>
                <p className="pb-2 text-[13px] text-sub">모두 함께한 기록 · 작품 {s.works}개 · {s.count}회{s.total ? ` · ${durationLabel(s.total)}` : ""}</p>
                <ul>
                  {[...list].reverse().map((p) => (
                    <li key={p.id} className="border-t border-line first:border-0">
                      <Link href={"/records/w/" + p.work_id} className="flex min-h-12 items-center gap-2 text-sm">
                        <span className="min-w-0 flex-1 truncate font-semibold">{bundle?.works.find((w) => w.id === p.work_id)?.title}</span>
                        <span className="shrink-0 text-sub">{playDateLabel(p)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </>
            );
          })()}
        </Sheet>
      )}
      <Modal open={drop} title="고친 내용을 버릴까요?" description="쓴 내용은 저장되지 않아요." cancelLabel="계속 쓰기" actions={[{ label: "그만두기", danger: true, onClick: () => { setDrop(false); edit(null); } }]} onClose={() => setDrop(false)} />
      <Modal
        open={!!askDelete}
        title={`"${askDelete?.name ?? ""}" 그룹을 삭제할까요?`}
        description="그룹만 지워지고 친구, 모임방, 기록은 그대로예요."
        actions={[{ label: "삭제", danger: true, onClick: () => { const g = askDelete; setAskDelete(null); if (g) void run(() => saveGroup(g, true), "그룹을 삭제했어요"); } }]}
        onClose={() => setAskDelete(null)}
      />
    </div>
  );
}
