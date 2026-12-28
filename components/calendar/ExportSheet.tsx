"use client";

import { useEffect, useState } from "react";
import Checkbox from "@/components/common/Checkbox";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { Line, Note } from "@/components/room/RoomParts";
import { googleUrl, icsName, icsText, type CalEvent } from "@/lib/calendar";

/** 다른 캘린더에 추가: Google · Apple · 파일 저장 · 공유. 내보내기만 하고 서로 맞추지는 않음 */
export default function ExportSheet({ event, detail, onClose, z }: { event: CalEvent; /** 켜야만 들어가는 내용(장소·메모 등). 없으면 묻지 않음 */ detail?: { label: string; note?: string; fields: Partial<CalEvent> }; onClose: () => void; z?: "z-[60]" }) {
  const toast = useToast();
  const [more, setMore] = useState(false);
  const [canShare, setCanShare] = useState(false);
  const e = more && detail ? { ...event, ...detail.fields } : event;
  const make = () => new File([icsText(e)], icsName(e.title), { type: "text/calendar" });
  useEffect(() => {
    const t = setTimeout(() => setCanShare(!!navigator.canShare?.({ files: [new File(["x"], "a.ics", { type: "text/calendar" })] })), 0);
    return () => clearTimeout(t);
  }, []);
  const save = (apple: boolean) => {
    const url = URL.createObjectURL(make());
    const a = document.createElement("a");
    a.href = url;
    a.download = icsName(e.title);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    toast(apple ? "내려받은 일정 파일을 열어 캘린더에 추가해 주세요" : "일정 파일을 저장했어요");
  };
  const share = async () => {
    try {
      await navigator.share({ files: [make()], title: e.title });
    } catch (err) {
      if ((err as Error).name !== "AbortError") toast("공유하지 못했어요. 파일로 저장한 뒤 보내 주세요.");
    }
  };
  return (
    <Sheet open onClose={onClose} title="다른 캘린더에도 추가" z={z}>
      {detail && (
        <Checkbox checked={more} onChange={(x) => setMore(x.target.checked)}>
          {detail.label}
          {detail.note && <span className="block text-caption text-sub">{detail.note}</span>}
        </Checkbox>
      )}
      <div className="border-t border-line first:border-0">
        <a href={googleUrl(e)} target="_blank" rel="noopener noreferrer" className="block">
          <Line title="Google 캘린더에 추가" sub={e.repeat?.skip.length ? "새 창에서 [저장]을 눌러요. 반복에서 뺀 날은 Google에 그대로 들어가요" : "새 창에서 [저장]을 눌러요"} aside={<Icon name="forward" size={18} className="shrink-0 text-sub" />} />
        </a>
        <Line title="Apple 캘린더에 추가" sub="아이폰 · 맥에서 일정 파일을 열어 추가해요" onClick={() => save(true)} />
        <Line title="일정 파일(.ics) 저장" sub="Outlook 등 다른 캘린더에서 열 수 있어요" onClick={() => save(false)} />
        {canShare && <Line title="일정 파일 공유" sub="메신저나 메일로 보내요" onClick={() => void share()} />}
      </div>
      <div className="pt-2">
        <Note>한 번 넣는 거라, 나중에 MOA에서 일정이 바뀌어도 다른 캘린더에는 반영되지 않아요. 바뀌면 다시 추가해 주세요.</Note>
      </div>
    </Sheet>
  );
}
