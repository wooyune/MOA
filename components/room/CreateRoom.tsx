"use client";

import { draft, stage, type Options } from "@/lib/records/roomDraft";
import { reportFail } from "@/lib/report";
import { useSession } from "@/lib/session";
import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import MiniCalendar from "@/components/calendar/MiniCalendar";
import { errorText } from "@/lib/data";
import { rpc, sb } from "@/lib/supabase/client";
import { BasisPick, ModeField, PlayField, PrefField } from "./TimeFields";
import { hasRoutine, type Mode } from "@/lib/avail";
import { PREF_OPTIONS } from "@/lib/room";
import { addDays, addMonths, dateLabel, diffDays, monthEnd, today, type DateStr } from "@/lib/time";

const CAP_CHIPS = [2, 3, 4, 5, 6];
/** 최소 인원 고르기: 전원 + 총원보다 적은 수 (큰 수부터) */
function minOptions(cap: number): { v: number | null; label: string; desc?: string }[] {
  const out: { v: number | null; label: string; desc?: string }[] = [{ v: null, label: "전원", desc: `${cap}명 모두 되는 날만 "가능"` }];
  for (let k = cap - 1; k >= 2; k--) out.push({ v: k, label: `${k}명 이상`, desc: k === cap - 1 ? `${k}명 이상 되는 날도 연한 색 + "${k}/${cap}"` : undefined });
  return out;
}

/** 방을 만든 뒤 모임방 상세에서 친구 불러오기 시트를 띄우라는 표시 */
export const INVITE_FLAG = "moa:invite-after-create";

const short = (d: DateStr) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;

/** 새 방을 앞 모임의 다음 회차로. 앞 모임이 아직 연속 모임이 아니면 1회차로 먼저 정함 */
async function joinSeries(from: string, id: string) {
  const { data, error } = await sb().from("rooms").select("series_id").eq("id", from).single();
  if (error) throw error;
  if (!data.series_id) await rpc("set_room_series", { p_room: from });
  await rpc("set_room_series", { p_room: id, p_from: from });
}

/** R-02 모임 개설 */
export default function CreateRoom() {
  const router = useRouter();
  const toast = useToast();
  const t = today();
  const maxEnd = monthEnd(addMonths(t, 12));
  const [name, setName] = useState("");
  const [game, setGame] = useState("");
  const { user, settings } = useSession();
  const me = user?.id;
  const [titles, setTitles] = useState<string[]>([]);
  useEffect(() => {
    if (!me) return;
    let live = true;
    void sb().from("record_works").select("title").eq("user_id", me).order("created_at", { ascending: false }).limit(200)
      .then(({ data }) => {
        if (live && data) setTitles([...new Set(data.map((row) => row.title as string).filter((v) => v.length <= 20))]);
      });
    return () => { live = false; };
  }, [me]);
  const [play, setPlay] = useState<number | null>(null);
  /** 진행 방식. 고르지 않으면 만들 수 없음 */
  const [mode, setMode] = useState<Mode | null>(null);
  /** 추천에 시간까지 넣을지. 끄면 날짜만 추천 (시간 입력은 그대로) */
  const [useTime, setUseTime] = useState(true);
  const [start, setStart] = useState<DateStr>(t);
  const [end, setEnd] = useState<DateStr>(addDays(addMonths(t, 2), -1));
  const [min, setMin] = useState<number | null>(null);
  const [cap, setCapRaw] = useState<number | null>(null);
  const [pref, setPref] = useState(PREF_OPTIONS[0].key);
  const [invites, setInvites] = useState<string[]>([]);
  /** 다른 모임에서 가져온 것 (다음 모임 만들기 · 모임 복제 · 내 그룹) */
  const [brought, setBrought] = useState<Options | null>(null);
  useEffect(() => {
    const token = new URLSearchParams(location.search).get("draft");
    if (!me || !token) return;
    const item = draft(me, token);
    if (!item) return;
    const timer = setTimeout(() => {
      setGame(item.game.slice(0,20));
      setInvites(item.ids);
      if (item.start && item.end && item.start>=today()) {setStart(item.start);setEnd(item.end);}
      if (item.time === false) setUseTime(false);
      if (item.mode) setMode(item.mode);
      if (item.play) setPlay(item.play);
      if (item.capacity) setCapRaw(item.capacity);
      if (item.pref) setPref(item.pref);
      if (item.min && item.capacity && item.min < item.capacity) setMin(item.min);
      if (item.name) setName(item.name.slice(0, 20));
      if (item.capacity || item.info || item.from || item.names) setBrought(item);
      draft(me, token, true);
    }, 0);
    return () => clearTimeout(timer);
  }, [me]);
  const setCap = (v: number) => {
    setCapRaw(v);
    if (min !== null && min >= v) setMin(null); // 최소 인원은 총원보다 적어야
  };
  const [rangeOpen, setRangeOpen] = useState(false);
  const [more, setMore] = useState(false);
  const [minOpen, setMinOpen] = useState(false);
  const [leave, setLeave] = useState(false);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);

  const dirty = !!(name || game || play);
  const prefOpt = PREF_OPTIONS.find((o) => o.key === pref) ?? PREF_OPTIONS[0];
  /** 아직 안 정한 필수 항목. 화면에 나오는 순서 */
  const missing = [!game.trim() && "작품명", !mode && "진행 방식", !cap && "총원", !play && "플레이타임"].filter(Boolean);
  const ready = missing.length === 0;
  const deadline = addDays(t, 14);

  const back = () => (dirty ? setLeave(true) : router.push("/rooms"));

  const submit = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const id = await rpc<string>("create_room", { p_name: name.trim() || game.trim(), p_game: game.trim(), p_playtime: play, p_start: start, p_end: end, p_min: min, p_capacity: cap, p_pref_start: prefOpt.start, p_pref_end: prefOpt.end, p_meet_mode: mode, ...(useTime ? {} : { p_use_time: false }) });
      // 방은 이미 만들어졌으니, 아래 둘이 실패해도 방으로 가고 모임 설정에서 다시 할 수 있음
      const extra: Promise<unknown>[] = [];
      if (brought?.info) extra.push(rpc("set_room_info", { p_room: id, p_info: brought.info, p_notify: false }));
      if (brought?.from) extra.push(joinSeries(brought.from, id));
      const failed = (await Promise.allSettled(extra)).filter((r) => r.status === "rejected");
      if (failed.length) {
        reportFail("room", "save", (failed[0] as PromiseRejectedResult).reason);
        toast("모임은 만들었지만 회차나 안내를 가져오지 못했어요. 모임 설정에서 다시 정해 주세요.");
      }
      if (me && invites.length) stage(me, id, invites, "", { names: brought?.names });
      sessionStorage.setItem(INVITE_FLAG, id);
      router.replace(`/rooms/${id}`);
    } catch (e) {
      toast(errorText(e, "모임을 만들지 못했어요. 다시 시도해주세요."));
      setBusy(false);
    }
  };

  const nameField = (
    <TextField
      label="방 이름 (선택)"
      hint="비우면 작품명으로 만들어요."
      placeholder={game.trim() || "예: 금요일 머미팟"}
      value={name}
      maxLength={20}
      showCount
      onChange={(e) => setName(e.target.value)}
    />
  );
  const gameField = (
    <TextField
      label="작품명 또는 게임명"
      placeholder="예: 안개 속 저택"
      hint="기록에 모을 때 작품명으로 쓰여요."
      autoFocus
      list={titles.length ? "my-work-titles" : undefined}
      value={game}
      maxLength={20}
      showCount
      onChange={(e) => setGame(e.target.value)}
      onBlur={() => setTouched(true)}
      error={touched && !game.trim() ? "작품명 또는 게임명을 넣어 주세요" : undefined}
    />
  );
  const capField = (
    <div className="flex flex-col gap-1.5">
      <div className="flex justify-between">
        <span className="text-[13px] font-semibold">모임 총원 (나 포함)</span>
        <span className="text-caption text-sub">2~20명</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2.5">
        {CAP_CHIPS.map((c) => (
          <button
            key={c}
            type="button"
            aria-pressed={cap === c}
            onClick={() => setCap(c)}
            className={`relative after:absolute after:-inset-y-1 after:inset-x-0 h-9 rounded-full px-3.5 text-[13px] ${cap === c ? "bg-navy font-bold text-white" : "bg-fill font-semibold"}`}
          >
            {c}명
          </button>
        ))}
        <div className="ml-auto flex h-9 items-center rounded-full bg-surface shadow-[inset_0_0_0_1.5px_var(--color-border)]">
          <button type="button" aria-label="한 명 줄이기" disabled={!cap || cap <= 2} onClick={() => setCap(Math.max(2, (cap ?? 3) - 1))} className="relative after:absolute after:-inset-y-1 after:inset-x-0 flex size-9 items-center justify-center text-ink disabled:text-faint">
            −
          </button>
          <span className="min-w-[52px] text-center text-[13px] font-bold" aria-live="polite">
            {cap ? `${cap}명` : "-"}
          </span>
          <button type="button" aria-label="한 명 늘리기" disabled={!!cap && cap >= 20} onClick={() => setCap(Math.min(20, (cap ?? 1) + 1))} className="relative after:absolute after:-inset-y-1 after:inset-x-0 flex size-9 items-center justify-center text-ink disabled:text-faint">
            +
          </button>
        </div>
      </div>
      <p className="text-caption font-normal text-sub">총원 모두가 가능 시간을 제출하면 방장이 확정할 수 있어요. 그전까지는 응답한 사람만 반영한 임시 후보가 보여요.</p>
    </div>
  );
  const row = (label: string, title: string, desc: string, btn: string, onClick: () => void) => (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">{label}</span>
      <div className="flex items-center gap-2 rounded-lg bg-fill px-4 py-3">
        <div className="min-w-0 flex-1">
          <p className="text-body font-bold">{title}</p>
          <p className="text-caption font-normal text-sub">{desc}</p>
        </div>
        <button type="button" onClick={onClick} className="relative after:absolute after:-inset-y-1 after:inset-x-0 h-9 shrink-0 rounded-full bg-surface px-3.5 text-[13px] font-bold shadow-[inset_0_0_0_1.5px_var(--color-border)]">
          {btn}
        </button>
      </div>
    </div>
  );
  const days = diffDays(start, end) + 1;
  const rangeField = row("날짜 범위", `${short(start)} ~ ${short(end)}`, `${days}일 · 멤버가 시간을 넣을 수 있는 기간`, "직접 설정", () => setRangeOpen(true));
  const timeField = (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">무엇을 맞출까요?</span>
      <BasisPick time={useTime} onPick={setUseTime} />
      <p className="text-caption font-normal text-sub">만든 뒤에도 모임 설정에서 바꿀 수 있어요.</p>
    </div>
  );
  const minField = row(
    "최소 인원",
    !cap ? "총원을 먼저 정해 주세요" : min ? `${min}명 이상` : "전원",
    !cap ? "총원보다 적은 수만 고를 수 있어요" : min ? `${min}명 이상 되는 날도 연한 색으로 보여요` : `${cap}명 모두 되는 날만 "가능"으로 봐요`,
    "바꾸기",
    () => cap && setMinOpen(true),
  );
  const notice = (
    <>
      <div className="flex gap-3 rounded-xl bg-sky-light/60 p-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-surface text-navy">
          <Icon name="home" size={16} />
        </span>
        <div>
          <p className="text-sm font-bold">가능 시간을 모아 후보를 찾아요</p>
          <p className="text-caption font-normal leading-normal text-sub">{mode && hasRoutine(mode === "offline" ? settings?.routine_offline : settings?.routine) ? `방을 만들면 내 ${mode === "offline" ? "오프라인" : "온라인"} 가능일로 바로 제출돼요.` : "방을 만든 뒤 내 가능 시간을 선택해 주세요."} 초대받은 사람도 직접 제출해야 해요. 각자의 캘린더에서 바쁜 시간은 자동으로 제외돼요.</p>
        </div>
      </div>
      <p className="flex gap-1.5 text-caption font-normal text-sub">
        <Icon name="info" size={14} className="mt-px shrink-0" />
        협의 기간은 만든 날부터 2주예요 ({short(deadline)}까지). 지나면 알려드려요.
      </p>
    </>
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="md:hidden">
        <TopBar title="모임 만들기" onBack={back} />
      </div>
      <div className="mx-auto flex w-full max-w-[880px] flex-1 flex-col px-4 pb-4 md:px-6 md:pt-8">
        <div className="flex flex-1 flex-col md:flex-none md:rounded-card md:bg-surface md:p-6 md:shadow-[0_0_0_1px_var(--color-line)]">
          <h1 className="hidden pb-5 text-title1 md:block">모임 만들기</h1>
          {brought && (
            <p role="status" className="mb-4 flex gap-1.5 rounded-xl bg-sky-light px-3.5 py-3 text-[13px] leading-normal">
              <Icon name="info" size={16} className="mt-0.5 shrink-0 text-navy" />
              <span>
                {[brought.capacity ? "지난 모임의 설정을 가져왔어요. 날짜 범위는 새로 정해 주세요." : "", brought.from ? "만들면 다음 회차로 묶여요." : "", invites.length ? `${invites.length}명은 만든 뒤 초대 창에서 확인하고 불러요.` : ""].filter(Boolean).join(" ")}
              </span>
            </p>
          )}
          <div className="grid flex-1 grid-cols-1 content-start gap-5 md:grid-cols-2 md:gap-x-6">
            <div className="flex min-w-0 flex-col gap-5">
              {gameField}
              <datalist id="my-work-titles">{titles.map((title) => <option key={title} value={title} />)}</datalist>
              <ModeField required mode={mode} setMode={setMode} hint="온라인과 오프라인 중 하나를 골라야 만들 수 있어요. 멤버마다 온라인과 오프라인 가능일을 따로 정해 둘 수 있어요." />
              {timeField}
              {capField}
            </div>
            <div className="flex min-w-0 flex-col gap-5">
              <PlayField play={play} setPlay={setPlay} />
              {rangeField}
              <div className="flex flex-col gap-5 border-t border-line">
                <button type="button" aria-expanded={more} onClick={() => setMore((v) => !v)} className="flex h-12 items-center justify-between gap-2 text-left text-body font-bold">
                  상세 설정
                  <span className="flex min-w-0 items-center gap-1 text-[13px] font-normal text-sub">
                    {!more && <span className="truncate">{[name.trim(), min ? `${min}명 이상` : "전원", prefOpt.key === PREF_OPTIONS[0].key ? "" : prefOpt.label].filter(Boolean).join(" · ")}</span>}
                    <Icon name="down" size={18} className={more ? "rotate-180" : ""} />
                  </span>
                </button>
                {more && (
                  <>
                    {nameField}
                    {minField}
                    <PrefField pref={pref} setPref={setPref} />
                  </>
                )}
              </div>
              {notice}
            </div>
          </div>
          <div className="sticky bottom-0 mt-6 bg-cream pb-[env(safe-area-inset-bottom)] pt-2 md:static md:flex md:items-center md:justify-end md:gap-2 md:bg-transparent">
            {!ready && (
              <p id="create-missing" className="pb-1.5 text-center text-caption font-normal text-sub md:pb-0 md:pr-2">
                아직 안 정한 것: {missing.join(" · ")}
              </p>
            )}
            <span className="hidden md:block">
              <Button variant="ghost" onClick={back}>
                취소
              </Button>
            </span>
            <Button size="lg" block disabled={!ready} aria-describedby={ready ? undefined : "create-missing"} loading={busy} onClick={submit} className="md:!h-11 md:!w-auto">
              모임 만들기
            </Button>
          </div>
        </div>
      </div>

      {rangeOpen && (
        <RangeSheet
          start={start}
          end={end}
          min={t}
          max={maxEnd}
          onClose={() => setRangeOpen(false)}
          onApply={(s, e) => {
            setStart(s);
            setEnd(e);
            setRangeOpen(false);
          }}
        />
      )}
      {minOpen && cap && (
        <MinSheet
          cap={cap}
          value={min}
          onClose={() => setMinOpen(false)}
          onApply={(v) => {
            setMin(v);
            setMinOpen(false);
          }}
        />
      )}
      <Modal
        open={leave}
        title="만들던 모임을 그만둘까요?"
        description="쓴 내용은 저장되지 않아요."
        cancelLabel="계속 쓰기"
        actions={[{ label: "그만두기", danger: true, onClick: () => router.push("/rooms") }]}
        onClose={() => setLeave(false)}
      />
    </div>
  );
}

function RangeSheet({ start, end, min, max, onClose, onApply }: { start: DateStr; end: DateStr; min: DateStr; max: DateStr; onClose: () => void; onApply: (s: DateStr, e: DateStr) => void }) {
  const [s, setS] = useState<DateStr>(start);
  const [e, setE] = useState<DateStr | null>(end);
  const [which, setWhich] = useState<"start" | "end">("start");
  const pick = (d: DateStr) => {
    if (which === "start" || !e || d < s) {
      setS(d);
      if (e && e < d) setE(null);
      setWhich("end");
    } else {
      setE(d);
    }
  };
  const box = (k: "start" | "end", label: string, v: DateStr | null) => (
    <button
      type="button"
      aria-pressed={which === k}
      onClick={() => setWhich(k)}
      className={`flex h-14 flex-1 flex-col items-start justify-center rounded-lg px-3.5 text-left ${which === k ? "bg-sky-light shadow-[inset_0_0_0_2px_var(--color-navy)]" : "bg-fill"}`}
    >
      <span className="text-caption text-sub">{label}</span>
      <span className="text-subtitle font-bold">{v ? dateLabel(v) : "끝 날짜"}</span>
    </button>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title="날짜 범위 직접 설정"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button block disabled={!e} onClick={() => e && onApply(s, e)}>
            {e ? `${diffDays(s, e) + 1}일로 정하기` : "끝 날짜를 골라 주세요"}
          </Button>
        </div>
      }
    >
      <div className="flex items-center gap-2 pb-3">
        {box("start", "시작", s)}
        <span className="text-sub">~</span>
        {box("end", "끝", e)}
      </div>
      <MiniCalendar range={{ start: s, end: e }} min={min} max={max} onChange={pick} initialMonth={which === "end" && e ? e : s} />
      <p className="pt-2 text-caption font-normal text-sub">
        최대 {Number(max.slice(0, 4))}년 {Number(max.slice(5, 7))}월까지 고를 수 있어요. 지난 날은 고를 수 없어요.
      </p>
    </Sheet>
  );
}

function MinSheet({ cap, value, onClose, onApply }: { cap: number; value: number | null; onClose: () => void; onApply: (v: number | null) => void }) {
  const [v, setV] = useState<number | null>(value);
  return (
    <Sheet
      open
      onClose={onClose}
      title="최소 인원"
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" onClick={onClose}>
            취소
          </Button>
          <Button block onClick={() => onApply(v)}>
            적용
          </Button>
        </div>
      }
    >
      <div role="radiogroup" aria-label="최소 인원" className="flex flex-col">
        {minOptions(cap).map((o) => (
          <label key={o.label} className="flex min-h-14 cursor-pointer items-center gap-3 border-b border-line last:border-0">
            <input type="radio" name="min" className="peer sr-only" checked={v === o.v} onChange={() => setV(o.v)} />
            <span aria-hidden className="flex size-[22px] shrink-0 items-center justify-center rounded-full shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)] peer-checked:shadow-[inset_0_0_0_6px_var(--color-navy)] peer-focus-visible:outline-2 peer-focus-visible:outline-navy" />
            <span>
              <span className="block text-body font-bold">{o.label}</span>
              {o.desc && <span className="block text-caption font-normal text-sub">{o.desc}</span>}
            </span>
          </label>
        ))}
      </div>
      <p className="pt-3 text-caption font-normal leading-normal text-sub">&quot;전원&quot;은 총원 {cap}명 모두예요. 숫자를 고르면 그 인원 이상인 날을 모임방 캘린더에 연한 색으로 보여줘요.</p>
    </Sheet>
  );
}
