"use client";

import PlayersPicker from "./PlayersPicker";
import DurationInput from "./DurationInput";
import { useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { buildViews, playDateLabel, similar, type WorkView } from "@/lib/records/search";
import { addManualPlay, addManualWork, loadRecords, useRecords } from "@/lib/records/store";
import { sb } from "@/lib/supabase/client";
import { SessionNotes, type Notes } from "./People";
import { field } from "./Journal";
import DatePrecisionPicker, { type PreciseDate } from "./DatePrecisionPicker";

/**
 * L-05 과거 기록 직접 등록. 필수는 작품명 + 컬렉션. 캘린더에 일정을 만들지 않음.
 * workId를 주면 그 작품에 회차만 추가.
 * 저장 전 같은 컬렉션에 비슷한 작품이 있으면 L-07 안내를 먼저 띄움.
 */
export default function ManualRecordSheet({ onClose, onSaved, workId }: { onClose: () => void; onSaved?: (workId: string) => void; workId?: string }) {
  const { bundle } = useRecords();
  const toast = useToast();
  const collections = bundle?.collections ?? [];
  const work = workId ? bundle?.works.find((w) => w.id === workId) : undefined;
  const [title, setTitle] = useState("");
  const [coll, setColl] = useState<string | null>(collections[0]?.id ?? null);
  const [newColl, setNewColl] = useState("기록");
  const [when, setWhen] = useState<PreciseDate>({ date: null, date_precision: "unknown" });
  const [time, setTime] = useState<{ start: number; end: number } | null>(null);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [dup, setDup] = useState<WorkView | null>(null);

  const [rating, rate] = useState<number | null>(null);
  const [players, setPlayers] = useState<number | null>(null);
  const [dur, setDur] = useState<number | null>(null);
  const [notes, edit] = useState<Notes>({
    role: null, people: [], character: null, seq_override: null, campaign: null, memo: null, review: null,
  });
  const play = () => ({
    ...notes,
    people: notes.people?.length ? notes.people : undefined,
    campaign: notes.campaign || undefined,
    date: when.date,
    date_precision: when.date_precision,
    start_min: when.date_precision === "day" && time ? time.start : null,
    end_min: when.date_precision === "day" && time ? time.end : null,
    play_minutes: when.date_precision === "day" && time ? null : dur,
  });

  const ensureCollection = async () => {
    if (coll) return coll;
    const { data, error } = await sb().from("record_collections").insert({ name: newColl.trim() || "기록" }).select("id").single();
    if (error || !data) throw new Error(error?.code === "23505" ? "같은 이름의 컬렉션이 있어요" : "저장하지 못했어요. 다시 시도해주세요.");
    await loadRecords({ sync: false }).catch(() => {});
    setColl(data.id as string);
    return data.id as string;
  };

  const run = async (fn: () => Promise<string>, msg: string) => {
    setBusy(true);
    try {
      const id = await fn();
      toast(msg);
      onClose();
      onSaved?.(id);
    } catch (e) {
      toast((e as Error).message);
      setBusy(false);
    }
  };

  const save = (force = false) => {
    if (work) return run(async () => (await addManualPlay(work.id, play()), work.id), "회차를 추가했어요");
    const t = title.trim();
    if (!t) return setErr("작품 이름을 넣어 주세요");
    if (!force && bundle && coll) {
      const same = buildViews(bundle).find((v) => v.work.collection_id === coll && similar(v.work.title, t));
      if (same) return setDup(same);
    }
    return run(async () => addManualWork(t, await ensureCollection(), play(), rating, players), "기록을 추가했어요");
  };

  return (
    <>
      <Sheet full
        open
        onClose={onClose}
        title={work ? `${work.title} · 회차 추가` : "기록 직접 추가"}
        footer={
          <div className="flex gap-2">
            <Button variant="ghost" onClick={onClose}>
              취소
            </Button>
            <Button block loading={busy} onClick={() => save()}>
              저장
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4 pb-1">
          {!work && (
            <>
              <TextField
                label="작품 이름"
                placeholder="예: 안개 속 저택"
                value={title}
                maxLength={60}
                showCount
                error={err}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setErr(undefined);
                }}
              />
              <div className="flex flex-col gap-1.5">
                <span className="text-[13px] font-semibold">컬렉션</span>
                {collections.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {collections.map((c) => (
                      <Chip key={c.id} selected={coll === c.id} onClick={() => setColl(c.id)}>
                        {c.name}
                      </Chip>
                    ))}
                  </div>
                ) : (
                  <TextField label="새 컬렉션 이름" value={newColl} maxLength={10} onChange={(e) => setNewColl(e.target.value)} hint="컬렉션이 없어서 새로 만들어요" />
                )}
              </div>
            </>
          )}
          <DatePrecisionPicker
            value={when}
            onChange={(v) => {
              setWhen(v);
              if (v.date_precision !== "day") setTime(null);
            }}
          />
          {when.date_precision === "day" &&
            (time ? (
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-semibold">시간</span>
                  <button type="button" onClick={() => setTime(null)} className="h-9 text-caption font-semibold text-sub">
                    시간 빼기
                  </button>
                </div>
                <TimeRangePicker start={time.start} end={time.end} onChange={(start, end) => setTime({ start, end })} />
              </div>
            ) : (
              <Button variant="outline" onClick={() => setTime({ start: 19 * 60, end: 22 * 60 })}>
                시간 넣기 (선택)
              </Button>
            ))}
          {!(when.date_precision === "day" && time) && <DurationInput value={dur} onChange={setDur} />}
          <details>
            <summary className="cursor-pointer py-2 text-sm font-bold text-navy">역할 · 함께한 사람 · 감상 (선택)</summary>
            <SessionNotes value={notes} set={edit}/>
            {!work && <div className="mt-3 text-sm"><PlayersPicker value={players} onChange={setPlayers} /></div>}
            {!work && <label className="mt-3 block text-sm">새 작품 별점
              <select aria-label="새 작품 별점" className={field} value={rating??0} onChange={e=>rate(Number(e.target.value)||null)}>
                <option value={0}>평가 안 함</option>
                {Array.from({length:10},(_,i)=>5-i/2).map(n=><option key={n} value={n}>★ {n.toFixed(1)}</option>)}
              </select>
              <span className="text-caption text-sub">기존 작품에 회차만 추가할 때는 원래 별점을 유지해요.</span>
            </label>}
          </details>
        </div>
      </Sheet>

      <Modal
        open={!!dup}
        title="이전에 기록한 작품이에요"
        description={dup ? `${dup.work.title} · ${dup.latest ? playDateLabel(dup.latest) : ""} · ${dup.plays.length}회` : undefined}
        actions={[
          {
            label: "회차 추가",
            onClick: () => {
              const w = dup!.work.id;
              setDup(null);
              void run(async () => (await addManualPlay(w, play()), w), "회차를 추가했어요");
            },
          },
          {
            label: "새 작품으로 등록",
            soft: true,
            onClick: () => {
              setDup(null);
              void save(true);
            },
          },
          {
            label: "기록 보기",
            soft: true,
            onClick: () => {
              const w = dup!.work.id;
              setDup(null);
              onClose();
              onSaved?.(w);
            },
          },
        ]}
        onClose={() => setDup(null)}
      />
    </>
  );
}
