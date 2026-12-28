"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Chip from "@/components/common/Chip";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextArea from "@/components/common/TextArea";
import { useToast } from "@/components/common/Toast";
import { externalLinks, linkHost, linkLabel } from "@/lib/links";
import { NOTICE_NAME, noticeKinds, noticeText, type NoticeInput, type NoticeKind } from "@/lib/notice";
import { inviteUrl } from "@/lib/room";
import { hasNote, type RoomInfo } from "@/lib/roomCare";
import type { RoomWithMembers } from "@/lib/rooms";
import { Line } from "./RoomParts";

/** 모임 공유: 새 사람을 부르는 초대 링크와, 참여한 사람에게 전하는 공지를 나눔 */
export function ShareSheet({ onCopy, onNotice, onClose }: { onCopy: () => void; onNotice: () => void; onClose: () => void }) {
  return (
    <Sheet open onClose={onClose} title="모임 공유">
      <Line title="초대 링크 복사" sub="새로 함께할 사람에게 보내요. 링크를 받은 사람은 모임에 들어올 수 있어요" onClick={onCopy} />
      <Line title="공지 공유" sub="참여한 사람에게 보낼 글을 모임 상태에 맞게 써 드려요" onClick={onNotice} />
    </Sheet>
  );
}

/** 공지 공유: 만든 글을 보고 고친 뒤 복사하거나 공유함. 모임 정보는 바뀌지 않고, 대신 보내 주지도 않음 */
export function NoticeSheet({ room, info, onClose }: { room: RoomWithMembers; info: RoomInfo | null; onClose: () => void }) {
  const toast = useToast();
  const [now] = useState(() => new Date());
  const [input] = useState<NoticeInput>(() => ({
    room,
    joined: room.room_members.length,
    answered: room.room_members.filter((m) => m.submitted_at).length,
    info,
    inviteUrl: inviteUrl(room.invite_code),
    roomUrl: `${window.location.origin}/rooms/${room.id}`,
    now,
  }));
  const kinds = noticeKinds(input);
  const links = info?.links ?? [];
  /** 모집 공지는 아직 안 들어온 사람도 보니 안내(장소 등)를 처음에는 뺌 */
  const start = (kind: NoticeKind) => ({ kind, info: kind !== "invite", moa: true, out: false });
  const [pick, setPick] = useState(() => start(kinds[0]));
  const make = (p: typeof pick) => noticeText(p.kind, input, { info: p.info, moa: p.moa, links: p.out ? links : [] });
  const [text, setText] = useState(() => make(pick));
  /** 고친 글이 있을 때 고르는 것을 바꾸면 먼저 물음 */
  const [ask, setAsk] = useState<typeof pick | null>(null);
  const [canShare, setCanShare] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const t = setTimeout(() => setCanShare(typeof navigator.share === "function"), 0);
    return () => clearTimeout(t);
  }, []);
  const apply = (p: typeof pick) => {
    setPick(p);
    setText(make(p));
    setAsk(null);
  };
  const change = (p: typeof pick) => (text === make(pick) ? apply(p) : setAsk(p));
  // [외부 접속 링크 넣기]를 껐는데 장소 · 준비물 · 공지에 적은 주소가 글에 있으면 보내기 전에 한 번 알림. 글은 바꾸지 않음
  const [warn, setWarn] = useState<{ urls: string[]; how: "copy" | "share" } | null>(null);
  /** 이미 괜찮다고 한 주소. 같은 주소는 다시 묻지 않고, 새 주소가 생기면 물음 */
  const [agreed, setAgreed] = useState<string[]>([]);
  const send = (how: "copy" | "share") => {
    const urls = pick.out ? [] : externalLinks(text, window.location.host);
    if (urls.some((u) => !agreed.includes(u))) return setWarn({ urls, how });
    void (how === "copy" ? copy() : share());
  };
  const goOn = () => {
    if (!warn) return;
    setAgreed([...agreed, ...warn.urls]);
    setWarn(null);
    void (warn.how === "copy" ? copy() : share());
  };
  const fix = () => {
    const at = warn ? text.indexOf(warn.urls.find((u) => !agreed.includes(u)) ?? "") : -1;
    const len = warn?.urls.find((u) => !agreed.includes(u))?.length ?? 0;
    setWarn(null);
    // 창이 닫히며 초점을 돌려준 다음에 그 주소를 골라 둠
    setTimeout(() => {
      const t = box.current?.querySelector("textarea");
      t?.focus();
      if (at >= 0) t?.setSelectionRange(at, at + len);
    }, 0);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      toast("공지를 복사했어요. 붙여 넣어 보내 주세요");
    } catch {
      box.current?.querySelector("textarea")?.select();
      toast("복사하지 못했어요. 골라 둔 글을 직접 복사해 주세요");
    }
  };
  const share = async () => {
    try {
      await navigator.share({ text });
      toast("공지를 공유했어요");
    } catch (e) {
      if ((e as Error).name !== "AbortError") toast("공유하지 못했어요. [공지 복사]로 보내 주세요");
    }
  };
  const guests = room.room_members.some((m) => m.guest);
  return (
    <>
      <Sheet
        full
        open
        onClose={onClose}
        title="공지 공유"
        footer={
          <div className="flex gap-2">
            <Button size="lg" block variant={canShare ? "soft" : "primary"} disabled={!text.trim()} onClick={() => send("copy")}>
              공지 복사
            </Button>
            {canShare && (
              <Button size="lg" block disabled={!text.trim()} onClick={() => send("share")}>
                공유하기
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-col gap-3 pb-2">
          <div role="group" aria-label="공지 종류" className="flex flex-wrap gap-2">
            {kinds.map((k) => (
              <Chip key={k} selected={pick.kind === k} onClick={() => pick.kind !== k && change(start(k))}>
                {NOTICE_NAME[k]}
              </Chip>
            ))}
          </div>
          <div ref={box}>
            <TextArea label="공지 내용" hint="고쳐도 모임 정보는 바뀌지 않아요" className="[&_textarea]:min-h-[260px]" value={text} onChange={(e) => setText(e.target.value)} />
          </div>
          <div>
            {hasNote(info) && (
              <Checkbox checked={pick.info} onChange={(e) => change({ ...pick, info: e.target.checked })}>
                모임 안내 넣기
                <span className="block text-caption font-normal text-sub">{[info!.place && "장소", info!.cost && "비용", info!.bring && "준비물", info!.notice && "공지"].filter(Boolean).join(" · ")}</span>
              </Checkbox>
            )}
            <Checkbox checked={pick.moa} onChange={(e) => change({ ...pick, moa: e.target.checked })}>
              {pick.kind === "invite" ? "초대 링크 넣기" : "MOA 모임 링크 넣기"}
              <span className="block text-caption font-normal text-sub">
                {pick.kind === "invite" ? "이 링크를 받은 사람은 모임에 들어올 수 있어요" : `이미 참여한 회원만 열 수 있어요${guests ? ". 게스트는 처음 받은 초대 링크로 들어와요" : ""}`}
              </span>
            </Checkbox>
            {links.length > 0 && (
              <Checkbox checked={pick.out} onChange={(e) => change({ ...pick, out: e.target.checked })}>
                외부 접속 링크 넣기
                <span className="block text-caption font-normal text-sub">
                  {links.map((l) => `${linkLabel(l)}(${linkHost(l)})`).join(", ")}. 공지를 보는 누구나 열 수 있어요
                </span>
              </Checkbox>
            )}
          </div>
        </div>
      </Sheet>
      <Modal open={!!ask} title="공지를 새로 쓸까요?" description="직접 고친 내용은 사라져요." cancelLabel="그대로 두기" actions={[{ label: "새로 쓰기", onClick: () => ask && apply(ask) }]} onClose={() => setAsk(null)} />
      <Modal
        open={!!warn}
        title="작성한 공지에 외부 링크가 포함되어 있어요. 함께 공유해도 될까요?"
        description={
          <>
            공지를 보는 누구나 열 수 있어요.
            <span className="mt-1.5 line-clamp-4 block whitespace-pre-line break-all font-semibold text-ink">{warn?.urls.join("\n")}</span>
          </>
        }
        cancelLabel="고치기"
        actions={[{ label: warn?.how === "share" ? "그대로 공유" : "그대로 복사", onClick: goOn }]}
        onClose={fix}
      />
    </>
  );
}
