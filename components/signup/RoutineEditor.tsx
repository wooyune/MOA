"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import TimeRangePicker from "@/components/calendar/TimeRangePicker";
import { daysLabel, EXCLUSIVE_PRESET, groupRoutine, ordered, ROUTINE_PRESETS, routineByDay, type Routine } from "@/lib/schedule";
import { DAY, endLabel, hhmm, WEEKDAYS } from "@/lib/time";

type ByDay = (null | { start: number; end: number })[];

/** 루틴을 고르는 상태. 프리셋 여러 개 + 줄 고치기 */
export function useRoutineState(initial: Routine | null | undefined) {
  const [byDay, setByDay] = useState<ByDay>(() => routineByDay(initial ?? []));
  const [presets, setPresets] = useState<string[]>([]);
  const [custom, setCustom] = useState(!!initial?.length);
  return {
    byDay,
    presets,
    custom,
    rules: groupRoutine(byDay),
    empty: byDay.every((d) => !d),
    togglePreset(key: string) {
      const next = presets.includes(key)
        ? presets.filter((k) => k !== key)
        : key === EXCLUSIVE_PRESET
          ? [key]
          : [...presets.filter((k) => k !== EXCLUSIVE_PRESET), key];
      setPresets(next);
      setCustom(false);
      setByDay(routineByDay(ROUTINE_PRESETS.filter((p) => next.includes(p.key)).map((p) => p.rule)));
    },
    startCustom() {
      setPresets([]);
      setCustom(true);
      setByDay(Array(7).fill(null));
    },
    applyRow(prevDays: number[], days: number[], start: number, end: number) {
      setByDay((cur) => {
        const n = [...cur];
        for (const d of prevDays) n[d] = null;
        for (const d of days) n[d] = { start, end };
        return n;
      });
    },
  };
}

export type RoutineState = ReturnType<typeof useRoutineState>;

/** A-04 ②~④ / M-01 루틴: 프리셋, 묶음 줄, 일주일 막대, 시간 바꾸기 시트 */
export default function RoutineEditor({ state, showPresets = true }: { state: RoutineState; showPresets?: boolean }) {
  const [edit, setEdit] = useState<{ prevDays: number[]; days: number[]; start: number; end: number } | null>(null);

  return (
    <div className="flex flex-col gap-5">
      {showPresets && (
        <div className="flex flex-col gap-2">
          {ROUTINE_PRESETS.map((p) => {
            const on = state.presets.includes(p.key);
            return (
              <button
                key={p.key}
                type="button"
                aria-pressed={on}
                onClick={() => state.togglePreset(p.key)}
                className={`flex h-[60px] items-center gap-3 rounded-xl px-4 text-left ${on ? "bg-navy text-white" : "bg-surface shadow-[0_0_0_1px_var(--color-line)]"}`}
              >
                <span className={`flex size-6 items-center justify-center rounded-sm ${on ? "bg-lime text-navy" : "shadow-[inset_0_0_0_1.5px_var(--color-gray-strong)]"}`}>
                  {on && <Icon name="check" size={14} />}
                </span>
                <span className="flex-1">
                  <span className="block text-body font-bold">{p.label}</span>
                  <span className={`block text-caption font-normal ${on ? "text-white/80" : "text-sub"}`}>{p.desc}</span>
                </span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={state.startCustom}
            className={`h-12 rounded-xl text-sm font-semibold ${state.custom && !state.presets.length ? "bg-sky-light text-ink" : "text-sub underline"}`}
          >
            직접 정할게요
          </button>
        </div>
      )}

      {(!state.empty || state.custom) && (
        <div className="flex flex-col gap-2">
          {state.rules.map((r) => (
            <div key={r.days.join()} className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3 shadow-[0_0_0_1px_var(--color-line)]">
              <div className="min-w-0 flex-1">
                <p className="text-body font-bold">{daysLabel(r.days)}</p>
                <p className="text-[13px] text-sub">
                  {hhmm(r.start)} ~ {endLabel(r.end)}
                </p>
              </div>
              <Button size="sm" variant="soft" onClick={() => setEdit({ prevDays: r.days, days: r.days, start: r.start, end: r.end })}>
                시간 바꾸기
              </Button>
            </div>
          ))}
          {state.byDay.some((d) => !d) && (
            <button
              type="button"
              onClick={() => setEdit({ prevDays: [], days: [], start: 21 * 60, end: 25 * 60 })}
              className="flex h-12 items-center justify-center gap-1 rounded-xl text-sm font-bold text-navy shadow-[inset_0_0_0_1.5px_var(--color-border)]"
            >
              <Icon name="plus" size={18} /> 요일 추가
            </button>
          )}
        </div>
      )}

      {!state.empty && <WeekBars byDay={state.byDay} />}

      <Sheet
        open={!!edit}
        onClose={() => setEdit(null)}
        title="시간 바꾸기"
        footer={
          edit && (
            <div className="flex gap-2">
              <Button variant="ghost" block onClick={() => setEdit(null)}>
                취소
              </Button>
              <Button
                block
                disabled={edit.start === edit.end % DAY && edit.end - edit.start >= DAY}
                onClick={() => {
                  state.applyRow(edit.prevDays, edit.days, edit.start, edit.end);
                  setEdit(null);
                }}
              >
                적용
              </Button>
            </div>
          )
        }
      >
        {edit && (
          <div className="flex flex-col gap-4">
            <div className="flex justify-between gap-1">
              {[1, 2, 3, 4, 5, 6, 0].map((d) => {
                const on = edit.days.includes(d);
                return (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={on}
                    onClick={() => setEdit({ ...edit, days: on ? edit.days.filter((x) => x !== d) : ordered([...edit.days, d]) })}
                    className={`flex size-11 items-center justify-center rounded-full text-sm font-bold ${on ? "bg-navy text-white" : "bg-fill text-ink"}`}
                  >
                    {WEEKDAYS[d]}
                  </button>
                );
              })}
            </div>
            <p className="text-caption text-sub">게임을 시작할 수 있는 시간대예요. 이 사이 언제든 시작할 수 있어요.</p>
            <TimeRangePicker
              start={edit.start}
              end={edit.end}
              keepEnd
              labels={["이때부터 시작 가능", "이때까지 시작 가능"]}
              onChange={(s, e) => setEdit({ ...edit, start: s, end: e })}
            />
            {edit.start === edit.end % DAY && <p className="text-caption font-semibold text-danger-text">시작과 끝이 같아요</p>}
            {edit.days.length === 0 && <p className="text-caption text-sub">요일을 모두 끄면 이 줄이 지워져요.</p>}
            {edit.end > DAY && (
              <p className="text-caption text-sub">
                다음 날 {hhmm(edit.end)}까지 시작할 수 있어요
              </p>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** 요일별 루틴을 낮 12시 ~ 다음 날 6시 막대로 */
export function WeekBars({ byDay }: { byDay: ByDay }) {
  // 보통은 12시~다음 날 6시. 낮 시간(하루 종일 등)이 있으면 0시부터 보여 줍니다
  const times = byDay.filter((t): t is { start: number; end: number } => !!t);
  const from = times.some((t) => t.start < 12 * 60) ? 0 : 12 * 60;
  const to = from === 0 ? Math.max(24 * 60, Math.ceil(Math.max(...times.map((t) => t.end)) / 360) * 360) : 30 * 60;
  const span = to - from;
  const labels: number[] = [];
  for (let m = from; m <= to; m += 6 * 60) labels.push(m);
  return (
    <div className="rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]" aria-label="일주일 루틴">
      <div className="mb-2 flex justify-between pl-7 text-[10px] text-sub">
        {labels.map((m) => (
          <span key={m}>{m === 24 * 60 ? 24 : (m / 60) % 24}시</span>
        ))}
      </div>
      <div className="flex flex-col gap-1.5">
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const t = byDay[d];
          const a = t ? Math.max(0, (t.start - from) / span) : 0;
          const b = t ? Math.min(1, (t.end - from) / span) : 0;
          return (
            <div key={d} className="flex items-center gap-2">
              <span className={`w-5 text-caption ${d === 0 ? "text-danger-text" : "text-sub"}`}>{WEEKDAYS[d]}</span>
              <div className="relative h-3.5 flex-1 rounded-full bg-routine">
                {t && b > a && <span className="absolute inset-y-0 rounded-full bg-navy" style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
