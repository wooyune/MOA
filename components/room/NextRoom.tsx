"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { nextRoom } from "@/lib/records/roomDraft";
import { getGroups, saveGroup, type Group } from "@/lib/records/social";
import { reportFail } from "@/lib/report";
import { memberName } from "@/lib/room";
import { copyOptions, episodeStatus, freeName, groupPeople, sameGroup, type Episode, type RoomInfo } from "@/lib/roomCare";
import type { RoomWithMembers } from "@/lib/rooms";
import { dateLabel, shortDate } from "@/lib/time";
import { CARD, Line, Note, Tag } from "./RoomParts";

/** 회원만 부를 수 있음. 게스트는 새 링크로 */
const others = (room: RoomWithMembers, me: string) => room.room_members.filter((m) => m.user_id !== me && !m.guest);

/** 다음 모임 만들기 · 모임 복제. 연속 모임이 아닐 때 */
export default function NextRoom({ room, me, info, onNext }: { room: RoomWithMembers; me: string; info: RoomInfo | null; onNext: () => void }) {
  const router = useRouter();
  return (
    <section aria-label="다음 모임" className={`${CARD} px-3.5`}>
      {!room.series_id && <Line title="같은 멤버로 다음 모임 만들기" sub="멤버와 설정을 가져와 새 모임방을 만들어요" onClick={onNext} />}
      <Line title="모임 복제" sub="설정만 가져와요. 멤버와 응답은 가져오지 않아요" onClick={() => router.push(nextRoom(me, [], room.game, copyOptions(room, room.room_members.length, info)))} />
    </section>
  );
}

/** 가져올 것을 고르고 모임 만들기 화면으로. 실제 방은 거기서 만듦 */
export function NextRoomSheet({ room, me, info, episodes, onClose }: { room: RoomWithMembers; me: string; info: RoomInfo | null; episodes: Episode[]; onClose: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const isHost = room.host_id === me;
  const people = others(room, me);
  const guests = room.room_members.filter((m) => m.guest);
  const [members, setMembers] = useState(people.length > 0);
  const [settings, setSettings] = useState(true);
  const [group, setGroup] = useState(false);
  const [series, setSeries] = useState(!!room.series_id && isHost);
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    getGroups().then(
      (g) => {
        if (!live) return;
        setGroups(g);
        setName(freeName(g, room.name));
      },
      () => {},
    );
    return () => {
      live = false;
    };
  }, [room.name]);
  const list = groupPeople(room.room_members, me);
  const had = groups && sameGroup(groups, list);
  const nth = room.series_id ? Math.max(room.episode ?? 1, ...episodes.map((e) => e.episode ?? 0)) + 1 : 2;
  const go = async () => {
    setBusy(true);
    try {
      if (group && !had) await saveGroup({ name: name.trim(), people: list });
    } catch (e) {
      reportFail("room", "save", e);
      toast(/duplicate key/.test((e as Error).message ?? "") ? "이미 쓰는 그룹 이름이에요" : errorText(e, "그룹을 저장하지 못했어요. 다시 시도해주세요."));
      setBusy(false);
      return;
    }
    const picked = members ? people : [];
    router.push(
      nextRoom(
        me,
        picked.map((m) => m.user_id),
        settings || series ? room.game : "",
        {
          ...(settings ? copyOptions(room, room.room_members.length, info) : {}),
          names: Object.fromEntries(picked.map((m) => [m.user_id, memberName(m.profiles)])),
          ...(series ? { from: room.id } : {}),
        },
      ),
    );
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={room.series_id && isHost ? "다음 회차 만들기" : "다음 모임 만들기"}
      footer={
        <Button size="lg" block loading={busy} disabled={group && !had && !name.trim()} onClick={() => void go()}>
          {series ? `${nth}회차 만들기` : "다음 모임 만들기"}
        </Button>
      }
    >
      <div className="flex flex-col gap-1 pb-2">
        <Checkbox checked={members} disabled={!people.length} onChange={(e) => setMembers(e.target.checked)}>
          <b>기존 참여자 가져오기</b>
          <span className="block text-caption text-sub">
            {people.length ? people.map((m) => memberName(m.profiles)).join(", ") : "나 말고 가져올 회원이 없어요"}
            {guests.length ? ` · 게스트 ${guests.length}명은 새 링크로 불러 주세요` : ""}
          </span>
        </Checkbox>
        <Checkbox checked={settings} onChange={(e) => setSettings(e.target.checked)}>
          <b>기존 모임 설정 가져오기</b>
          <span className="block text-caption text-sub">작품, 진행 방식, 플레이타임, 총원{info?.place || info?.cost || info?.bring ? ", 장소 · 비용 · 준비물" : ""}</span>
        </Checkbox>
        {isHost && (
          <Checkbox checked={series} onChange={(e) => setSeries(e.target.checked)}>
            <b>{room.series_id ? `${nth}회차로 이어가기` : "연속 모임으로 묶기"}</b>
            <span className="block text-caption text-sub">{room.series_id ? "회차 목록에 함께 보여요" : "이 모임이 1회차, 다음 모임이 2회차가 돼요"}</span>
          </Checkbox>
        )}
        <Checkbox checked={group && !had} disabled={!list.length || !!had || !groups} onChange={(e) => setGroup(e.target.checked)}>
          <b>이 멤버를 그룹으로 저장하기</b>
          <span className="block text-caption text-sub">{had ? `이미 "${had.name}" 그룹이 있어요` : "친구 탭 [내 그룹]에서 바로 모임을 만들 수 있어요. 나만 봐요"}</span>
        </Checkbox>
        {group && !had && <TextField label="그룹 이름" value={name} maxLength={30} showCount onChange={(e) => setName(e.target.value)} />}
        <div className="pt-2">
          <Note>응답, 확정 일정, 링크와 공지는 가져오지 않아요. 초대는 새 모임을 만든 뒤에 한 번 더 확인하고 보내요.</Note>
        </div>
      </div>
    </Sheet>
  );
}

/** 회차 목록. 연속 모임으로 지정한 방에서만. 내가 들어가 있는 회차만 보임 */
export function SeriesCard({ room, episodes, onNext }: { room: RoomWithMembers; episodes: Episode[]; /** 방장만 */ onNext?: () => void }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  if (!room.series_id) return null;
  const rows = [...episodes].sort((a, b) => (a.episode ?? 0) - (b.episode ?? 0));
  const shown = all ? rows : rows.slice(-4);
  return (
    <section aria-label="회차" className={`${CARD} flex flex-col gap-1 px-[18px] pb-[18px] pt-3.5`}>
      <h3 className="break-words text-subtitle font-bold">
        {room.game} <span className="text-[13px] font-normal text-sub">연속 모임</span>
      </h3>
      {rows.length > shown.length && (
        <button type="button" onClick={() => setAll(true)} className="h-11 self-start text-sm font-bold text-navy">
          앞 회차 {rows.length - shown.length}개 더 보기
        </button>
      )}
      <ol>
        {shown.map((e) => {
          const here = e.id === room.id;
          const s = episodeStatus(e);
          const body = (
            <>
              <b className="w-14 shrink-0 text-body">{e.episode}회차</b>
              <span className="min-w-0 flex-1 truncate text-sm text-sub">
                {e.confirmed_date ? shortDate(e.confirmed_date) : "날짜 맞추는 중"}
                {here ? " · 지금 보는 모임" : ""}
              </span>
              <Tag tone={s === "완료" ? "gray" : s === "확정" ? "navy" : "sky"}>{s}</Tag>
              {!here && <Icon name="forward" size={18} className="shrink-0 text-sub" />}
            </>
          );
          return (
            <li key={e.id} aria-current={here || undefined} className="border-t border-line first:border-0">
              {here ? (
                <div className="flex min-h-12 items-center gap-2">{body}</div>
              ) : (
                <button type="button" aria-label={`${e.episode}회차 ${e.confirmed_date ? dateLabel(e.confirmed_date) : ""} ${s} 열기`} onClick={() => router.push(`/rooms/${e.id}`)} className="flex min-h-12 w-full items-center gap-2 text-left">
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {onNext && (
        <Button block variant="soft" className="mt-2" onClick={onNext}>
          다음 회차 만들기
        </Button>
      )}
    </section>
  );
}
