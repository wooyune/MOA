"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextArea from "@/components/common/TextArea";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { errorText } from "@/lib/data";
import { reportFail } from "@/lib/report";
import { cleanLink, hasInfo, INFO_MAX, linkName, type RoomInfo } from "@/lib/roomCare";
import type { RoomWithMembers } from "@/lib/rooms";
import { rpc } from "@/lib/supabase/client";
import { CARD, Line, Pairs } from "./RoomParts";

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};

/** 모임 안내(장소 · 링크 · 비용 · 준비물 · 공지). 참여자에게만 보이고 방장만 고침 */
export default function RoomInfoCard({ room, info, onEdit }: { room: Pick<RoomWithMembers, "meet_mode">; info: RoomInfo | null; /** 방장이고 끝나지 않았을 때 */ onEdit?: () => void }) {
  if (!info || !hasInfo(info))
    return onEdit ? (
      <section aria-label="모임 안내" className={`${CARD} px-3.5`}>
        <Line title="모임 안내 적기" sub={`장소, ${linkName(room.meet_mode)}, 비용, 준비물, 공지를 멤버에게 보여 줘요`} onClick={onEdit} />
      </section>
    ) : null;
  const rows: [string, React.ReactNode][] = [];
  if (info.place) rows.push(["장소", info.place]);
  if (info.cost) rows.push(["비용", info.cost]);
  if (info.bring) rows.push(["준비물", <span key="b" className="whitespace-pre-line break-words">{info.bring}</span>]);
  return (
    <section aria-label="모임 안내" className={`${CARD} flex flex-col gap-3 px-[18px] pb-[18px] pt-2`}>
      <div className="flex items-center">
        <h3 className="flex-1 text-subtitle font-bold">모임 안내</h3>
        {onEdit && (
          <button type="button" aria-label="모임 안내 수정" onClick={onEdit} className="-mr-2 h-11 px-2 text-sm font-bold text-navy">
            수정
          </button>
        )}
      </div>
      {info.notice && <p className="whitespace-pre-line break-words rounded-lg bg-lime px-3.5 py-3 text-sm leading-normal">{info.notice}</p>}
      {rows.length > 0 && <Pairs rows={rows} />}
      {info.link && (
        <a href={info.link} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-12 items-center gap-2 rounded-lg bg-sky-light px-3.5 text-body font-bold">
          <span className="min-w-0 flex-1 truncate">
            {linkName(room.meet_mode)} 열기 <span className="text-[13px] font-normal text-sub">{host(info.link)}</span>
          </span>
          <Icon name="forward" size={18} className="shrink-0 text-sub" />
        </a>
      )}
    </section>
  );
}

/** 모임 안내 고치기 (방장) */
export function RoomInfoSheet({ room, info, onClose, onSaved }: { room: RoomWithMembers; info: RoomInfo | null; onClose: () => void; onSaved: () => Promise<void> }) {
  const toast = useToast();
  const [v, setV] = useState(() => ({ place: info?.place ?? "", link: info?.link ?? "", cost: info?.cost ?? "", bring: info?.bring ?? "", notice: info?.notice ?? "" }));
  const [first] = useState(() => JSON.stringify(v));
  const [tell, setTell] = useState(true);
  const [bad, setBad] = useState(false);
  const [drop, setDrop] = useState(false);
  const [busy, setBusy] = useState(false);
  const confirmed = !!room.confirmed_date;
  const members = room.room_members.filter((m) => !m.guest && m.user_id !== room.host_id).length;
  const dirty = JSON.stringify(v) !== first;
  const set = (k: keyof typeof v) => (e: { target: { value: string } }) => {
    setV((o) => ({ ...o, [k]: e.target.value }));
    if (k === "link") setBad(false);
  };
  const close = () => (busy ? undefined : dirty ? setDrop(true) : onClose());
  const save = async () => {
    const link = v.link.trim() ? cleanLink(v.link) : null;
    if (v.link.trim() && !link) return setBad(true);
    setBusy(true);
    try {
      const n = await rpc<number>("set_room_info", { p_room: room.id, p_info: { ...v, link }, p_notify: confirmed && tell });
      await onSaved();
      toast(n ? `모임 안내를 저장하고 ${n}명에게 알렸어요` : "모임 안내를 저장했어요");
      onClose();
    } catch (e) {
      reportFail("room", "save", e);
      toast(errorText(e));
      setBusy(false);
    }
  };
  return (
    <>
      <Sheet
        full
        open
        onClose={close}
        title="모임 안내"
        footer={
          <Button size="lg" block loading={busy} disabled={!dirty} onClick={() => void save()}>
            저장
          </Button>
        }
      >
        <div className="flex flex-col gap-5 pb-2">
          <p className="text-[13px] leading-normal text-sub">적은 것만 보여요. 이 방에 들어온 사람에게만 보이고 초대 화면에는 나오지 않아요.</p>
          <TextField label="장소" placeholder={room.meet_mode === "online" ? "예: 디스코드 음성 채널" : "예: 홍대입구역 9번 출구 보드게임 카페"} value={v.place} maxLength={INFO_MAX.place} onChange={set("place")} />
          <TextField label={linkName(room.meet_mode)} type="text" inputMode="url" autoCapitalize="none" placeholder="https://" value={v.link} maxLength={INFO_MAX.link} onChange={set("link")} error={bad ? "웹 주소를 확인해 주세요. 예: https://discord.gg/abc" : undefined} />
          <TextField label="비용" placeholder="예: 1인 15,000원" value={v.cost} maxLength={INFO_MAX.cost} onChange={set("cost")} />
          <TextArea label="준비물" rows={2} placeholder="예: 캐릭터 시트, 주사위" value={v.bring} maxLength={INFO_MAX.bring} showCount onChange={set("bring")} />
          <TextArea label="공지" placeholder="멤버가 꼭 알아야 할 것을 적어 주세요" value={v.notice} maxLength={INFO_MAX.notice} showCount onChange={set("notice")} />
          {confirmed && members > 0 && (
            <Checkbox checked={tell} onChange={(e) => setTell(e.target.checked)}>
              저장하면서 멤버에게 알리기
              <span className="block text-caption text-sub">내용은 알림에 나오지 않아요{room.room_members.some((m) => m.guest) ? ". 게스트에게는 가지 않아요" : ""}</span>
            </Checkbox>
          )}
        </div>
      </Sheet>
      <Modal open={drop} title="고친 내용을 버릴까요?" description="쓴 내용은 저장되지 않아요." cancelLabel="계속 쓰기" actions={[{ label: "그만두기", danger: true, onClick: onClose }]} onClose={() => setDrop(false)} />
    </>
  );
}
