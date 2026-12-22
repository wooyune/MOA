"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/common/Avatar";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import Switch from "@/components/common/Switch";
import SelectField from "@/components/common/SelectField";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import NicknameFields, { useNicknameForm } from "@/components/signup/NicknameForm";
import RoutineEditor, { useRoutineState, WeekBars } from "@/components/signup/RoutineEditor";
import TermsViewer from "@/components/signup/TermsViewer";
import RepeatRoom from "@/components/room/RepeatRoom";
import RecordsOnboarding from "@/components/records/RecordsOnboarding";
import { disableRecords } from "@/lib/records/api";
import { myAvailMap, saveMyAvail } from "@/components/room/useRoomData";
import { formatPhone, RECOVERY_QUESTIONS, signOut } from "@/lib/auth";
import { fullName } from "@/lib/friends";
import { memberName, playLabel, roomDays, whenLabel } from "@/lib/room";
import { fetchMyRooms, type RoomWithMembers } from "@/lib/rooms";
import { prefillRows, routineByDay, routineSummary, SlotMap, type Routine } from "@/lib/schedule";
import { askPush, sendTestPush } from "@/lib/push";
import { installState, promptInstall, subscribeInstall, type InstallState } from "@/lib/install";
import { removeMyPhotos, uploadPhoto } from "@/lib/avatar";
import { removeAllCovers } from "@/lib/records/cover";
import { useSession, type Settings } from "@/lib/session";
import { rpc, sb } from "@/lib/supabase/client";
import { today } from "@/lib/time";

/** 알림 설정 스위치 (끄면 웹 푸시만 끊기고 알림창에는 남음). key는 user_settings.notify */
export const NOTIFY_GROUPS: { group: string; items: { key: string; label: string; types: string[] }[] }[] = [
  {
    group: "모임",
    items: [
      { key: "confirm", label: "모임 확정 · 확정 취소", types: ["confirmed", "confirm_canceled"] },
      { key: "reminder", label: "모임 시작 전 알림", types: ["reminder"] },
      { key: "all_submitted", label: "모두 모여 후보가 나왔을 때", types: ["all_submitted"] },
      { key: "change", label: "변경 요청", types: ["change_request", "change_kept"] },
    ],
  },
  {
    group: "모임방",
    items: [
      { key: "room_invite", label: "새 모임 초대", types: ["room_invite"] },
      { key: "room_news", label: "방 소식", types: ["member_left", "became_host", "deadline_member", "deadline_host"] },
    ],
  },
  { group: "친구", items: [{ key: "friend_request", label: "친구 요청", types: ["friend_request"] }, {key:"record_request",label:"기록·작품 비교 요청",types:["record_request"]}] },
];

const VIS: { v: Settings["visibility"]; label: string; desc: string }[] = [
  { v: "private", label: "비공개", desc: "친구에게 캘린더가 보이지 않아요" },
  { v: "busy", label: "일정 있음만", desc: "일정이 있는 시간만 회색으로 보여요 (기본)" },
  { v: "title", label: "제목까지 공개", desc: "일정 제목까지 보여요" },
];

/** 루틴을 방들에 다시 채움: 오늘부터 남은 날의 내 가능한 시간을 새 루틴으로 바꿈 */
async function applyRoutine(rooms: RoomWithMembers[], me: string, routine: Routine) {
  const t = today();
  for (const r of rooms) {
    const from = r.range_start > t ? r.range_start : t;
    if (from > r.range_end) continue;
    const { data } = await sb().from("availability").select("id,user_id,date,start_min,end_min,kind").eq("room_id", r.id).eq("user_id", me);
    const m = myAvailMap(r, (data ?? []) as never, me);
    const fresh = new SlotMap(r.range_start, roomDays(r));
    // 지난 날은 그대로 두고, 오늘부터는 루틴으로
    const cut = m.index(from, 0);
    for (let i = 0; i < cut; i++) fresh.bits[i] = m.bits[i];
    for (const row of prefillRows(routine, from, r.range_end, r.playtime_min)) fresh.set(row.date, row.start_min, row.end_min, 1);
    await saveMyAvail(r.id, me, fresh);
    // 직접 푼 칸·"하루 종일 가능"으로 정한 날도 오늘부터는 지움
    const picked = myAvailMap(r, (data ?? []) as never, me, "start");
    if (picked.bits.some((b, i) => b && i >= cut)) {
      picked.bits.fill(0, cut);
      await saveMyAvail(r.id, me, picked, "start");
    }
  }
}

/** M-01 내 정보 */
export default function MeView({ terms, privacy }: { terms: string; privacy: string }) {
  const router = useRouter();
  const toast = useToast();
  const session = useSession();
  const { user, profile, settings, patchSettings } = session;
  const me = user!.id;
  const [sheet, setSheet] = useState<"profile" | "routine" | "past" | "vis" | "recovery" | "install" | null>(null);
  const install = useSyncExternalStore(subscribeInstall, installState, () => "manual" as InstallState);
  const [myQ, setMyQ] = useState<string | null | undefined>(undefined); // undefined = 불러오는 중, null = 없음
  const [ask, setAsk] = useState<"logout" | "withdraw" | "records-off" | null>(null);
  const [recordsOn, setRecordsOn] = useState(false);
  const [withdrawInfo, setWithdrawInfo] = useState<{ rooms: number; host_rooms: number } | null>(null);
  const [rooms, setRooms] = useState<RoomWithMembers[] | null>(null);
  const [past, setPast] = useState<RoomWithMembers[] | null>(null);
  const [routineAsk, setRoutineAsk] = useState<{ routine: Routine; submitted: RoomWithMembers[] } | null>(null);
  const [doc, setDoc] = useState<"terms" | "privacy" | null>(null);
  const [perm, setPerm] = useState<NotificationPermission | "unsupported">("granted");
  const [testing, setTesting] = useState(false);

  const openWithdraw = async () => {
    setWithdrawInfo(await rpc<{ rooms: number; host_rooms: number }>("withdraw_preview").catch(() => ({ rooms: 0, host_rooms: 0 })));
    setAsk("withdraw");
  };

  useEffect(() => {
    fetchMyRooms().then(setRooms, () => setRooms([]));
    fetchMyRooms(true).then(setPast, () => setPast([]));
    rpc<string | null>("my_recovery_question").then(setMyQ, () => setMyQ(undefined));
    const t = setTimeout(() => {
      setPerm(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
      const q = new URLSearchParams(window.location.search);
      if (q.has("withdraw")) void openWithdraw();
      if (q.has("routine")) {
        setSheet("routine");
        window.history.replaceState(null, "", "/me");
      }
    }, 0);
    return () => clearTimeout(t);
  }, []);

  const byDay = useMemo(() => routineByDay(settings?.routine ?? []), [settings?.routine]);
  const hasRoutine = !!settings?.routine?.length;
  const off = (key: string) => settings?.notify?.[key] === false;

  const saveRoutine = async (routine: Routine) => {
    try {
      await patchSettings({ routine });
      // 등록한(확정 전) 방은 루틴으로 계산돼 있으니, 다시 계산할지 묻는다. 등록 전인 방은 등록할 때 새 루틴이 쓰임
      const submitted = (rooms ?? []).filter((r) => !r.confirmed_date && r.room_members.some((m) => m.user_id === me && !!m.submitted_at));
      setSheet(null);
      if (submitted.length) setRoutineAsk({ routine, submitted });
      else toast("루틴을 저장했어요");
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
    }
  };

  const row = (label: ReactNode, value: ReactNode, onClick: () => void) => (
    <button type="button" onClick={onClick} className="flex min-h-[52px] w-full items-center gap-2 border-b border-line text-left last:border-0">
      <span className="flex-1 text-body font-semibold">{label}</span>
      <span className="text-sm text-sub">{value}</span>
      <Icon name="forward" size={16} className="text-sub" />
    </button>
  );

  const left = (
    <div className="flex flex-col gap-4">
      <section className="flex items-center gap-3 rounded-card bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <Avatar profile={profile} size={56} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-subtitle font-bold">
            {profile?.nickname}
            <span className="font-normal text-sub">#{profile?.tag}</span>
          </p>
          <p className="text-caption font-normal text-sub">{user?.phone ? `${formatPhone(user.phone)} · 로그인은 닉네임으로 해요` : `${user?.email ?? ""}로 로그인했어요`}</p>
        </div>
        <Button size="sm" variant="ghost" onClick={() => setSheet("profile")}>
          수정
        </Button>
      </section>

      <section className="flex flex-col gap-3 rounded-card bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-body font-bold">{hasRoutine ? "루틴 · 평소 게임 시간" : "루틴 · 아직 없어요"}</p>
            <p className="text-caption font-normal text-sub">{hasRoutine ? routineSummary(settings?.routine) : "평소 게임 시간을 정해 두면 모임방에 미리 채워져요."}</p>
          </div>
          <Button size="sm" variant={hasRoutine ? "ghost" : "primary"} onClick={() => setSheet("routine")}>
            {hasRoutine ? "바꾸기" : "설정하기"}
          </Button>
        </div>
        {hasRoutine && (
          <div className="hidden md:block">
            <WeekBars byDay={byDay} />
          </div>
        )}
      </section>
    </div>
  );

  const right = (
    <div className="flex flex-col gap-4">
      <section className="rounded-card bg-surface px-4 shadow-[0_0_0_1px_var(--color-line)]">
        {row("지난 모임", past ? `${past.length}개` : "", () => setSheet("past"))}
        {row("친구에게 보이는 내 캘린더", VIS.find((v) => v.v === settings?.visibility)?.label ?? "일정 있음만", () => setSheet("vis"))}
        {row("본인확인 질문 (비밀번호 찾기)", myQ === undefined ? "" : myQ ?? "등록해 주세요", () => setSheet("recovery"))}
      </section>

      <section aria-label="나의 기록" className="rounded-card bg-surface px-4 shadow-[0_0_0_1px_var(--color-line)] [&>div]:border-0">
        <Switch
          label="기록 모아보기"
          description="끝난 일정으로 작품과 함께한 기록을 모아요. 켜면 하단에 [기록] 탭이 생겨요"
          checked={!!settings?.records_enabled}
          onChange={(on) => (on ? setRecordsOn(true) : setAsk("records-off"))}
        />
      </section>

      <section id="notify" aria-label="알림 설정" className="rounded-card bg-surface px-4 pb-2 pt-4 shadow-[0_0_0_1px_var(--color-line)]">
        <h2 className="text-body font-bold">알림 설정</h2>
        <p className="pb-2 pt-1 text-caption font-normal leading-normal text-sub">끄면 푸시만 안 오고 알림창(종 아이콘)에는 그대로 쌓여요. 아이폰은 [앱 다운로드]로 설치해야 푸시를 받을 수 있어요.</p>
        {(perm === "default" || perm === "denied") && (
          <div className="mb-2 flex items-center gap-2 rounded-xl bg-lime px-3 py-2">
            <p className="flex-1 text-caption font-semibold">이 브라우저의 알림이 꺼져 있어요. 켜야 푸시를 받을 수 있어요.</p>
            {perm === "default" && (
              <Button size="sm" onClick={async () => setPerm(await askPush())}>
                켜기
              </Button>
            )}
          </div>
        )}
        {NOTIFY_GROUPS.map((g) => (
          <div key={g.group} className="pt-2">
            <p className="text-caption font-bold text-sub">{g.group}</p>
            {g.items.map((it) => (
              <Switch
                key={it.key}
                label={it.label}
                checked={!off(it.key)}
                onChange={(on) => {
                  const next = { ...(settings?.notify ?? {}) };
                  if (on) delete next[it.key];
                  else next[it.key] = false;
                  void patchSettings({ notify: next }).catch(() => toast("저장하지 못했어요. 다시 시도해주세요."));
                }}
              />
            ))}
          </div>
        ))}
        <Button
          variant="soft"
          size="sm"
          block
          className="mb-2 mt-3"
          loading={testing}
          onClick={async () => {
            setTesting(true);
            const msg = await sendTestPush().catch(() => "보내지 못했어요. 다시 시도해주세요.");
            setTesting(false);
            if (typeof Notification !== "undefined") setPerm(Notification.permission);
            toast(msg);
          }}
        >
          <Icon name="bell" size={16} /> 테스트 알림 보내기
        </Button>
      </section>

      <section className="rounded-card bg-surface px-4 shadow-[0_0_0_1px_var(--color-line)]">
        {row(
          "앱 다운로드",
          install === "app" ? "앱으로 쓰고 있어요" : "홈 화면에 MOA 설치",
          async () => {
            if (install === "app") return toast("이미 앱으로 쓰고 있어요");
            if (install === "prompt") {
              if (await promptInstall()) toast("MOA를 설치했어요");
              return;
            }
            setSheet("install");
          },
        )}
        {row("이용약관", "", () => setDoc("terms"))}
        {row("개인정보 처리방침", "", () => setDoc("privacy"))}
        {row("로그아웃", "", () => setAsk("logout"))}
      </section>
      <button type="button" onClick={openWithdraw} className="h-11 self-center text-caption font-semibold text-faint underline">
        탈퇴하기
      </button>
    </div>
  );

  return (
    <div className="flex flex-1 flex-col">
      <div className="mx-auto w-full max-w-5xl md:hidden">
        <TopBar title="내 정보" backHref="/" />
      </div>
      <div className="mx-auto grid w-full max-w-5xl flex-1 content-start gap-4 px-4 pb-10 md:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] md:gap-6 md:px-6 md:pt-6">
        <h1 className="hidden text-title1 md:col-span-2 md:block">내 정보</h1>
        {left}
        {right}
      </div>

      {sheet === "profile" && profile && <ProfileSheet onClose={() => setSheet(null)} />}
      {sheet === "routine" && <RoutineSheet initial={settings?.routine} onClose={() => setSheet(null)} onSave={saveRoutine} />}
      {sheet === "recovery" && (
        <RecoverySheet
          current={myQ ?? null}
          onClose={() => setSheet(null)}
          onSaved={(q) => {
            setMyQ(q);
            setSheet(null);
            toast("본인확인 답을 저장했어요");
          }}
        />
      )}
      {sheet === "install" && <InstallSheet ios={install === "ios"} onClose={() => setSheet(null)} />}
      {sheet === "past" && <PastSheet rooms={past ?? []} me={me} onClose={() => setSheet(null)} />}
      {sheet === "vis" && (
        <Sheet open onClose={() => setSheet(null)} title="친구에게 보이는 내 캘린더">
          <p className="pb-2 text-[13px] leading-normal text-sub">친구 탭에서 친구가 내 시간표를 볼 때만 적용돼요. 모임방에서는 늘 회색 &quot;불가능&quot;으로 보여요.</p>
          <div role="radiogroup" aria-label="공개 범위" className="flex flex-col gap-2">
            {VIS.map((o) => {
              const on = settings?.visibility === o.v;
              return (
                <button
                  key={o.v}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => {
                    void patchSettings({ visibility: o.v }).then(
                      () => toast(`${o.label}로 바꿨어요`),
                      () => toast("저장하지 못했어요. 다시 시도해주세요."),
                    );
                  }}
                  className={`flex items-center gap-3 rounded-xl p-3 text-left ${on ? "bg-sky-light shadow-[inset_0_0_0_2px_var(--color-navy)]" : "bg-fill"}`}
                >
                  <VisPreview v={o.v} />
                  <span className="flex-1">
                    <span className="block text-body font-bold">{o.label}</span>
                    <span className="block text-caption font-normal text-sub">{o.desc}</span>
                  </span>
                  {on && <Icon name="check" size={18} className="text-navy" />}
                </button>
              );
            })}
          </div>
        </Sheet>
      )}

      {doc && <TermsViewer title={doc === "terms" ? "이용약관" : "개인정보 처리방침"} source={doc === "terms" ? terms : privacy} onClose={() => setDoc(null)} />}

      <Modal
        open={!!routineAsk}
        title={`참여 중인 방 ${routineAsk?.submitted.length ?? 0}개에도 적용할까요?`}
        description={routineAsk?.submitted.map((r) => r.name).join(", ")}
        actions={[
          {
            label: `${routineAsk?.submitted.length ?? 0}개 방에도 적용`,
            onClick: async () => {
              const a = routineAsk!;
              setRoutineAsk(null);
              await applyRoutine(a.submitted, me, a.routine).then(
                () => toast(`루틴을 ${a.submitted.length}개 방에도 적용했어요`),
                () => toast("일부 방에 적용하지 못했어요"),
              );
            },
          },
          {
            label: "새로 들어갈 방에만",
            onClick: () => {
              setRoutineAsk(null);
              toast("루틴을 저장했어요");
            },
          },
        ]}
        onClose={() => setRoutineAsk(null)}
      />
      {recordsOn && <RecordsOnboarding onClose={() => setRecordsOn(false)} onDone={() => router.push("/records")} />}
      <Modal
        open={ask === "records-off"}
        title="기록 메뉴를 숨길까요?"
        description="모은 기록은 그대로 남아요. 다시 켜면 이어서 모아요."
        actions={[
          {
            label: "숨기기",
            onClick: async () => {
              setAsk(null);
              try {
                await disableRecords();
                await session.refresh();
                toast("기록 메뉴를 숨겼어요");
              } catch {
                toast("저장하지 못했어요. 다시 시도해주세요.");
              }
            },
          },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "logout"}
        title="로그아웃할까요?"
        actions={[
          {
            label: "로그아웃",
            onClick: async () => {
              await signOut();
              router.replace("/login");
            },
          },
        ]}
        onClose={() => setAsk(null)}
      />
      <Modal
        open={ask === "withdraw"}
        title="MOA를 탈퇴할까요?"
        description={
          <>
            {withdrawInfo && withdrawInfo.rooms > 0
              ? `들어간 모임방 ${withdrawInfo.rooms}개에서 나가고${withdrawInfo.host_rooms ? `, 내가 방장인 ${withdrawInfo.host_rooms}개는 다음 멤버에게 넘어가요` : "요"}. `
              : ""}
            내 일정과 친구, 알림이 모두 지워지고 되돌릴 수 없어요.
          </>
        }
        actions={[
          {
            label: "탈퇴",
            danger: true,
            onClick: async () => {
              try {
                if (session.profile) await removeMyPhotos(session.profile.id).catch(() => {});
                if (session.profile) await removeAllCovers(session.profile.id).catch(() => {});
                await rpc("withdraw");
                await signOut().catch(() => {});
                router.replace("/login");
              } catch {
                toast("탈퇴하지 못했어요. 다시 시도해주세요.");
              }
            },
          },
        ]}
        onClose={() => setAsk(null)}
      />
    </div>
  );
}

function VisPreview({ v }: { v: Settings["visibility"] }) {
  return (
    <span aria-hidden className="flex h-12 w-10 shrink-0 flex-col gap-1 rounded-sm bg-surface p-1 shadow-[0_0_0_1px_var(--color-line)]">
      {v === "private" ? (
        <span className="flex flex-1 items-center justify-center text-gray-strong">
          <Icon name="lock" size={16} />
        </span>
      ) : (
        <>
          <span className="h-3 rounded-xs bg-fill px-0.5 text-[7px] font-bold leading-3 text-gray-text">{v === "title" ? "알바" : ""}</span>
          <span className="h-4 rounded-xs bg-fill px-0.5 text-[7px] font-bold leading-3 text-gray-text">{v === "title" ? "수업" : ""}</span>
        </>
      )}
    </span>
  );
}

function ProfileSheet({ onClose }: { onClose: () => void }) {
  const toast = useToast();
  const session = useSession();
  const p = session.profile!;
  const form = useNicknameForm(p.nickname ?? "", p.tag ?? "");
  const [busy, setBusy] = useState(false);
  const changed = form.nickname !== p.nickname || form.tag !== p.tag;

  const save = async () => {
    setBusy(true);
    try {
      if (changed) {
        const r = await rpc<string>("set_profile", { p_nick: form.nickname, p_tag: form.tag });
        if (r === "nick_taken") {
          form.markNickTaken();
          setBusy(false);
          return;
        }
        if (r === "taken") {
          const s = await rpc<{ suggestions: string[] }>("check_tag", { p_nick: form.nickname, p_tag: form.tag });
          form.markTaken(s.suggestions);
          setBusy(false);
          return;
        }
      }
      await session.refresh();
      toast("프로필을 바꿨어요");
      onClose();
    } catch {
      toast("저장하지 못했어요. 다시 시도해주세요.");
      setBusy(false);
    }
  };

  const fileRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast("사진 파일만 올릴 수 있어요");
      return;
    }
    setPhotoBusy(true);
    try {
      await uploadPhoto(p.id, file);
      await session.refresh();
      toast("사진을 바꿨어요");
    } catch {
      toast("사진을 올리지 못했어요. 다른 사진으로 다시 시도해주세요.");
    }
    setPhotoBusy(false);
  };

  const resetPhoto = async () => {
    setPhotoBusy(true);
    await sb().from("profiles").update({ avatar_url: null }).eq("id", p.id);
    await removeMyPhotos(p.id).catch(() => {});
    await session.refresh();
    setPhotoBusy(false);
    toast("기본 이미지로 바꿨어요");
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title="프로필 수정"
      footer={
        <Button block size="lg" disabled={!form.valid || !changed} loading={busy} onClick={save}>
          저장
        </Button>
      }
    >
      <div className="flex items-center gap-3 pb-5">
        <Avatar profile={p} size={64} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="soft" loading={photoBusy} onClick={() => fileRef.current?.click()}>
            사진 바꾸기
          </Button>
          {p.avatar_url && (
            <Button size="sm" variant="ghost" disabled={photoBusy} onClick={resetPhoto}>
              기본 이미지
            </Button>
          )}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            void pickPhoto(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      <NicknameFields form={form} profile={p} />
      <p className="pt-3 text-caption font-normal leading-normal text-sub">태그를 바꾸면 예전 {fullName(p)}로는 더 이상 찾을 수 없어요.</p>
    </Sheet>
  );
}

function RoutineSheet({ initial, onClose, onSave }: { initial: Routine | null | undefined; onClose: () => void; onSave: (r: Routine) => Promise<void> }) {
  const state = useRoutineState(initial);
  const [busy, setBusy] = useState(false);
  return (
    <Sheet
      open
      wide
      onClose={onClose}
      title="평소 게임 시간"
      footer={
        <Button
          block
          size="lg"
          disabled={state.empty}
          loading={busy}
          onClick={async () => {
            setBusy(true);
            await onSave(state.rules);
            setBusy(false);
          }}
        >
          저장
        </Button>
      }
    >
      <p className="pb-4 text-[13px] text-sub">고르는 시간은 <b className="font-semibold text-ink">게임을 시작할 수 있는 시간</b>이에요. 모임방에서는 그 방의 플레이 시간만큼 뒤까지 &apos;가능&apos;으로 채워져요.</p>
      <RoutineEditor state={state} />
    </Sheet>
  );
}

function PastSheet({ rooms, me, onClose }: { rooms: RoomWithMembers[]; me: string; onClose: () => void }) {
  const [open, setOpen] = useState<RoomWithMembers | null>(null);
  const sorted = [...rooms].sort((a, b) => (b.confirmed_date ?? "").localeCompare(a.confirmed_date ?? ""));
  const groups: { month: string; items: RoomWithMembers[] }[] = [];
  for (const r of sorted) {
    const m = r.confirmed_date ? `${Number(r.confirmed_date.slice(0, 4))}년 ${Number(r.confirmed_date.slice(5, 7))}월` : "기타";
    const last = groups[groups.length - 1];
    if (last?.month === m) last.items.push(r);
    else groups.push({ month: m, items: [r] });
  }
  if (open) {
    return (
      <Sheet open onClose={onClose} title={open.name} aside={<button type="button" onClick={() => setOpen(null)} className="h-9 px-2 text-caption font-semibold text-sub">목록</button>}>
        <div className="rounded-card bg-fill p-4 text-gray-text">
          <p className="text-caption font-bold">끝난 모임</p>
          <p className="pt-1 text-subtitle font-bold text-ink">
            {whenLabel(open, open.confirmed_date!, open.confirmed_start!)}
          </p>
          <p className="text-sm">
            {open.game} · {playLabel(open)}
          </p>
        </div>
        <RepeatRoom room={open} me={me}/>
        <p className="pb-2 pt-4 text-caption font-bold text-sub">같이 한 사람 {open.room_members.length}명</p>
        <ul className="flex flex-wrap gap-1.5">
          {open.room_members.map((m) => (
            <li key={m.user_id} className="flex h-8 items-center gap-1 rounded-full bg-sky-light px-3 text-[13px] font-semibold">
              {m.user_id === open.host_id && <Icon name="crown" size={13} className="text-navy" label="방장" />}
              {memberName(m.profiles)}{m.guest && " · 게스트"}
              {m.user_id === me && <span className="text-sub">(나)</span>}
            </li>
          ))}
        </ul>
      </Sheet>
    );
  }
  return (
    <Sheet open onClose={onClose} title={`지난 모임 ${rooms.length}`}>
      <p className="pb-3 text-[13px] text-sub">끝난 모임 기록이에요. 보기만 할 수 있고 지울 수 없어요.</p>
      {rooms.length === 0 ? (
        <p className="py-8 text-center text-sm text-sub">아직 끝난 모임이 없어요</p>
      ) : (
        groups.map((g) => (
          <section key={g.month} className="pb-3">
            <h3 className="pb-1.5 text-caption font-bold text-sub">{g.month}</h3>
            <ul className="flex flex-col gap-1.5">
              {g.items.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => setOpen(r)} className="flex w-full items-center gap-3 rounded-xl bg-fill px-4 py-3 text-left">
                    <Icon name="roomDone" size={22} className="text-gray-strong" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-bold">{r.name}</span>
                      <span className="block text-caption font-normal text-sub">
                        {r.game} · {r.confirmed_date ? whenLabel(r, r.confirmed_date, r.confirmed_start!, { end: false }) : ""} · {r.room_members.length}명
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      )}
    </Sheet>
  );
}

/** 본인확인 질문 답 등록·변경 (비밀번호 찾기에 씀) */
function RecoverySheet({ current, onClose, onSaved }: { current: string | null; onClose: () => void; onSaved: (q: string) => void }) {
  const had = !!current;
  const [question, setQuestion] = useState<string>(current && (RECOVERY_QUESTIONS as readonly string[]).includes(current) ? current : RECOVERY_QUESTIONS[0]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string>();
  return (
    <Sheet
      open
      onClose={onClose}
      title="본인확인 질문"
      footer={
        <Button
          block
          size="lg"
          loading={busy}
          disabled={!answer.trim()}
          onClick={async () => {
            setBusy(true);
            const r = await rpc<string>("set_recovery_answer", { p_question: question, p_answer: answer }).catch(() => "error");
            setBusy(false);
            if (r === "ok") onSaved(question);
            else setErr("저장하지 못했어요. 다시 시도해주세요.");
          }}
        >
          {had ? "바꾸기" : "등록하기"}
        </Button>
      }
    >
      <p className="pb-3 text-[13px] leading-normal text-sub">비밀번호를 잊었을 때 이 답으로 찾아요. 띄어쓰기·대소문자는 안 따져요.</p>
      <SelectField label="질문" options={RECOVERY_QUESTIONS} value={question} onChange={(e) => setQuestion(e.target.value)} className="mb-3" />
      <TextField
        label="답"
        autoComplete="off"
        maxLength={40}
        placeholder="비밀번호를 잊었을 때 쓸 답"
        value={answer}
        onChange={(e) => {
          setAnswer(e.target.value);
          setErr(undefined);
        }}
        error={err}
      />
    </Sheet>
  );
}

/** 코드로 설치 창을 띄울 수 없을 때(아이폰 사파리 등) 직접 설치하는 순서 */
function InstallSheet({ ios, onClose }: { ios: boolean; onClose: () => void }) {
  const steps: ReactNode[] = ios
    ? [
        <>Safari 아래쪽 <b className="text-ink">공유 버튼</b>(네모에 위 화살표)을 눌러요</>,
        <>목록을 내려 <b className="text-ink">홈 화면에 추가</b>를 눌러요</>,
        <>오른쪽 위 <b className="text-ink">추가</b>를 누르면 홈 화면에 MOA가 생겨요</>,
      ]
    : [
        <>브라우저 오른쪽 위 <b className="text-ink">메뉴(⋮)</b>를 눌러요</>,
        <><b className="text-ink">앱 설치</b> 또는 <b className="text-ink">홈 화면에 추가</b>를 눌러요</>,
        <>홈 화면에 생긴 MOA 아이콘으로 열면 돼요</>,
      ];
  return (
    <Sheet
      open
      onClose={onClose}
      title="MOA 앱으로 설치하기"
      footer={
        <Button block onClick={onClose}>
          확인
        </Button>
      }
    >
      <div className="flex flex-col gap-3 pb-1">
        <p className="text-[13px] leading-normal text-sub">
          {ios ? "아이폰은 Safari에서만 설치할 수 있어요. 설치하면 앱처럼 열리고 알림도 받을 수 있어요." : "설치하면 주소를 넣지 않고 앱처럼 바로 열 수 있어요."}
        </p>
        <ol className="flex flex-col gap-2">
          {steps.map((t, i) => (
            <li key={i} className="flex items-start gap-3 rounded-xl bg-fill p-3 text-body text-sub">
              <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-navy text-caption font-bold text-white">{i + 1}</span>
              <span className="pt-0.5">{t}</span>
            </li>
          ))}
        </ol>
      </div>
    </Sheet>
  );
}
