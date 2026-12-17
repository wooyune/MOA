"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Sheet from "@/components/common/Sheet";
import Skeleton from "@/components/common/Skeleton";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import TopBar from "@/components/layout/TopBar";
import { FlowerDot } from "@/components/calendar/CategorySheet";
import { buildViews, orderPlays, playDateLabel, similar } from "@/lib/records/search";
import { confirmWork, deleteWork, resolveSource, updateWork, useRecords } from "@/lib/records/store";
import { isVisible, type Play } from "@/lib/records/types";
import { durationLabel } from "@/lib/time";
import {Cover,Journal,Regroup} from "./Journal";
import {roles} from "@/lib/records/types";
import { errorText } from "@/lib/data";
import ManualRecordSheet from "./ManualRecordSheet";
import PlaySheet, { STATUS_LABEL, timeLabel } from "./PlaySheet";

/**
 * L-04 작품 상세 (1단계): 기본 표지 · 작품명 · 회차 목록 · [참여했어요] · 원본 링크 · 이름 고치기 · 컬렉션 옮기기 · 삭제.
 * 모바일은 전체 화면(/records/w/[id]), PC는 목록 오른쪽 패널(panel)
 */
export default function WorkDetail({ id, panel, onClose }: { id: string; panel?: boolean; onClose?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const { bundle, status } = useRecords();
  const [playOpen, setPlayOpen] = useState<{ play: Play; seq: number | null } | null>(null);
  const [sheet, setSheet] = useState<"rename" | "move" | "add" | "dup" | "regroup" | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [name, setName] = useState("");

  const work = bundle?.works.find((w) => w.id === id);
  const collection = bundle?.collections.find((c) => c.id === work?.collection_id);
  const all = useMemo(() => orderPlays((bundle?.plays ?? []).filter((p) => p.work_id === id)), [bundle, id]);
  const visible = all.filter(isVisible);
  const hidden = all.filter((p) => !isVisible(p));
  const latest = [...visible].reverse().find((p) => p.date) ?? visible[visible.length - 1];
  const auto = visible.some((p) => p.status === "auto");
  const minutes = visible.reduce((s, p) => s + (p.start_min != null && p.end_min != null ? p.end_min - p.start_min : 0), 0);
  const similarWorks = useMemo(
    () => (bundle && work ? buildViews(bundle).filter((v) => v.work.id !== work.id && v.work.collection_id === work.collection_id && similar(v.work.title, work.title)) : []),
    [bundle, work],
  );
  const source = [...all].reverse().find((p) => p.source_event_id || p.source_room_id || p.source_type !== "manual");

  const close = () => (panel ? onClose?.() : router.push("/records"));
  const bar = (title: string, right?: React.ReactNode) =>
    panel ? (
      <div className="flex min-h-14 items-center gap-1 border-b border-line pl-4 pr-2">
        <h2 className="min-w-0 flex-1 truncate text-subtitle font-bold">{title}</h2>
        {right}
        <button type="button" aria-label="닫기" onClick={onClose} className="flex size-11 items-center justify-center text-sub">
          <Icon name="close" size={20} />
        </button>
      </div>
    ) : (
      <TopBar title={title} right={right} onBack={() => (window.history.length > 1 ? router.back() : router.push("/records"))} />
    );

  if (!work)
    return (
      <div className="flex flex-1 flex-col">
        {bar("기록")}
        {status === "ok" ? (
          <EmptyState title="기록을 찾지 못했어요" description="지워졌거나 다른 계정의 기록이에요" action={<Button onClick={close}>기록 목록으로</Button>} />
        ) : (
          <div className="flex gap-4 p-4" aria-busy="true">
            <Skeleton className="aspect-[4/3] w-2/5 rounded-md" />
            <div className="flex flex-1 flex-col gap-2 pt-2">
              <Skeleton className="h-4 w-4/5" />
              <Skeleton className="h-3 w-2/5" />
            </div>
          </div>
        )}
      </div>
    );

  // L-06 캠페인: 같은 캠페인 안에서 회차 번호를 따로 셈 (캠페인 없는 회차끼리 따로)
  const campaignOf = (p: Play) => p.campaign?.trim() || "";
  const seqOf = (p: Play) => {
    const i = visible.filter((x) => campaignOf(x) === campaignOf(p)).indexOf(p);
    return i < 0 ? null : (p.seq_override ?? i + 1);
  };
  const campaigns = [...new Set([...visible].reverse().map(campaignOf))];
  const grouped = campaigns.some(Boolean);
  const gone = all.filter((p) => p.source_gone && p.status !== "excluded");

  return (
    <div className="flex flex-1 flex-col">
      {bar(
        work.title,
        <MoreMenu
          plain
          label="작품 메뉴"
          items={[
            {
              label: "작품 이름 고치기",
              onSelect: () => {
                setName(work.title);
                setSheet("rename");
              },
            },
            ...((bundle?.collections.length ?? 0) > 1 ? [{ label: "컬렉션 옮기기", onSelect: () => setSheet("move") }] : []),
            ...(all[0]?.people ? [{label:"작품 묶기 · 분리",onSelect:()=>setSheet("regroup")}] : []),
            { label: "작품 삭제", danger: true, onSelect: () => setAskDelete(true) },
          ]}
        />,
      )}
      <div className={`flex flex-col gap-5 px-4 pb-10 ${panel ? "pt-4" : "pt-2 md:mx-auto md:w-full md:max-w-2xl md:pt-6"}`}>
        <section className="flex flex-col gap-3 md:flex-row md:gap-4">
          <div className="w-full shrink-0 md:w-2/5">
            <Cover work={work} collection={collection}/>
          </div>
          <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
            <h1 className="break-all text-title2">{work.title}</h1>
            <p className="flex items-center gap-1.5 text-caption text-sub">
              <FlowerDot color={collection?.color ?? null} size={14} /> {collection?.name}
            </p>
            {latest && (
              <p className="pt-1 text-[13px] text-ink">
                {playDateLabel(latest)} {timeLabel(latest) ?? ""}
              </p>
            )}
            <p className="text-caption text-sub">
              {work.players ? `${work.players}인 · ` : ""}
              {visible.length}회{minutes ? ` · 총 ${durationLabel(minutes)}` : ""}
              {auto ? " · 자동 기록" : ""}
            </p>
            {auto && (
              <Button
                size="sm"
                className="mt-2 self-start"
                onClick={() =>
                  confirmWork(work.id).then(
                    () => toast("참여한 기록으로 남겼어요"),
                    (e: Error) => toast(e.message),
                  )
                }
              >
                <Icon name="check" size={16} /> 참여했어요
              </Button>
            )}
          </div>
        </section>

        <Journal key={work.id} work={work} collection={collection}/>
        {sheet==="regroup" && <Regroup work={work} plays={visible} close={()=>setSheet(null)} done={close}/>}
        {work.dup_hint && (
          <section className="flex items-center gap-3 rounded-xl bg-sky-light px-4 py-3">
            <p className="min-w-0 flex-1 text-[13px] font-semibold">같은 작품일까요? 이름이 비슷한 기록이 있어요</p>
            <Button size="sm" variant="outline" onClick={() => setSheet("dup")}>
              확인
            </Button>
          </section>
        )}

        {gone.length > 0 && (
          <section className="flex flex-col gap-2 rounded-xl bg-fill px-4 py-3">
            <p className="text-[13px] font-semibold text-gray-text">
              {gone.some((p) => p.source_type === "meeting") ? "모임방이 없어졌어요" : "원본 일정이 지워졌어요"} · 회차 {gone.length}개
            </p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() =>
                  // 원본과 연결을 끊고 직접 넣은 기록으로 바꿈 (다음 수집 때 다시 묻지 않음)
                  resolveSource(
                    gone.map((p) => p.id),
                    true,
                  ).then(
                    () => toast("기록을 남겼어요"),
                    (e: Error) => toast(errorText(e)),
                  )
                }
              >
                기록 남기기
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={async () => {
                  try {
                    await resolveSource(
                      gone.map((p) => p.id),
                      false,
                    );
                    toast("기록을 지웠어요");
                    if (gone.length === all.length) close();
                  } catch (e) {
                    toast((e as Error).message);
                  }
                }}
              >
                기록 지우기
              </Button>
            </div>
          </section>
        )}

        <section aria-label="플레이 회차">
          <h2 className="pb-1 text-body font-bold">플레이 회차 {visible.length}</h2>
          <p className="pb-2 text-caption text-sub">회차를 눌러 역할과 함께한 사람을 기록해요.</p>
          {grouped ? (
            <div className="flex flex-col gap-3">
              {campaigns.map((c) => {
                const list = [...visible].reverse().filter((p) => campaignOf(p) === c);
                return (
                  <div key={c || "-"}>
                    <h3 className="pb-1 text-caption font-bold text-sub">
                      {c || "캠페인 없음"} · {list.length}회
                    </h3>
                    <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
                      {list.map((p) => (
                        <PlayRow key={p.id} play={p} seq={seqOf(p)} grouped onOpen={() => setPlayOpen({ play: p, seq: seqOf(p) })} />
                      ))}
                    </ul>
                  </div>
                );
              })}
              {hidden.length > 0 && (
                <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
                  {hidden.map((p) => (
                    <PlayRow key={p.id} play={p} seq={null} onOpen={() => setPlayOpen({ play: p, seq: null })} />
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
              {[...visible].reverse().map((p) => (
                <PlayRow key={p.id} play={p} seq={seqOf(p)} onOpen={() => setPlayOpen({ play: p, seq: seqOf(p) })} />
              ))}
              {hidden.map((p) => (
                <PlayRow key={p.id} play={p} seq={null} onOpen={() => setPlayOpen({ play: p, seq: null })} />
              ))}
            </ul>
          )}
          <Button variant="soft" block className="mt-2" onClick={() => setSheet("add")}>
            <Icon name="plus" size={18} /> 회차 추가
          </Button>
        </section>

        <section className="flex flex-col gap-1 text-[13px]">
          {source?.source_type === "event" &&
            (source.source_event_id && !source.source_gone ? (
              <Link href={`/?date=${source.date}`} className="flex h-11 items-center gap-1 font-semibold text-navy">
                원본 일정 보기 <Icon name="forward" size={14} />
              </Link>
            ) : (
              <p className="text-caption text-faint">원본 일정이 지워졌어요</p>
            ))}
          {source?.source_type === "meeting" &&
            (source.source_room_id ? (
              <Link href={`/rooms/${source.source_room_id}`} className="flex h-11 items-center gap-1 font-semibold text-navy">
                연결된 모임방 보기 <Icon name="forward" size={14} />
              </Link>
            ) : (
              <p className="text-caption text-faint">모임방이 없어졌어요</p>
            ))}
        </section>
      </div>

      {playOpen && <PlaySheet play={playOpen.play} seq={playOpen.seq} onClose={() => setPlayOpen(null)} />}
      {sheet === "add" && <ManualRecordSheet workId={work.id} onClose={() => setSheet(null)} />}

      <Sheet
        open={sheet === "rename"}
        onClose={() => setSheet(null)}
        title="작품 이름 고치기"
        footer={
          <Button
            block
            disabled={!name.trim()}
            onClick={() => {
              setSheet(null);
              void updateWork(work.id, { title: name.trim(), title_edited: true }).then(
                () => toast("이름을 바꿨어요"),
                (e: Error) => toast(e.message),
              );
            }}
          >
            저장
          </Button>
        }
      >
        <TextField label="작품 이름" value={name} maxLength={60} showCount onChange={(e) => setName(e.target.value)} hint="고치면 원본 일정 제목이 바뀌어도 따라가지 않아요" />
      </Sheet>

      <Sheet open={sheet === "move"} onClose={() => setSheet(null)} title="컬렉션 옮기기">
        <div className="flex flex-wrap gap-1.5 pb-2">
          {bundle?.collections.map((c) => (
            <Chip
              key={c.id}
              selected={c.id === work.collection_id}
              onClick={() => {
                setSheet(null);
                if (c.id !== work.collection_id)
                  void updateWork(work.id, { collection_id: c.id, collection_edited: true }).then(
                    () => toast(`${c.name}(으)로 옮겼어요`),
                    (e: Error) => toast(e.message),
                  );
              }}
            >
              {c.name}
            </Chip>
          ))}
        </div>
      </Sheet>

      <Sheet open={sheet === "dup"} onClose={() => setSheet(null)} title="이름이 비슷한 기록">
        <ul className="flex flex-col">
          {similarWorks.map((v) => (
            <li key={v.work.id} className="flex min-h-[56px] items-center gap-2 border-b border-line">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{v.work.title}</span>
                <span className="block text-caption text-sub">
                  {v.latest ? playDateLabel(v.latest) : ""} · {v.plays.length}회
                </span>
              </span>
              <Button
                size="sm"
                variant="soft"
                onClick={() => {
                  setSheet(null);
                  if (panel) router.push(`/records/w/${v.work.id}`);
                  else router.replace(`/records/w/${v.work.id}`);
                }}
              >
                기록 보기
              </Button>
            </li>
          ))}
          {!similarWorks.length && <li className="py-6 text-center text-body text-sub">지금은 비슷한 기록이 없어요</li>}
        </ul>
        <p className="py-3 text-caption leading-normal text-sub">이름만 보고 합치지 않아요.</p>{all[0]?.people&&<Button block className="mb-2" onClick={()=>setSheet("regroup")}>작품 묶기 · 분리</Button>}
        <Button
          block
          variant="ghost"
          onClick={() => {
            setSheet(null);
            void updateWork(work.id, { dup_hint: false }).catch(() => {});
          }}
        >
          다른 작품이에요
        </Button>
      </Sheet>

      <Modal
        open={askDelete}
        title="작품을 삭제할까요?"
        description="회차 기록이 모두 지워져요. 원본 일정은 그대로이고, 이 일정들은 다시 모이지 않아요."
        actions={[
          {
            label: "삭제",
            danger: true,
            onClick: async () => {
              setAskDelete(false);
              try {
                await deleteWork(work.id);
                toast("작품을 삭제했어요");
                close();
              } catch (e) {
                toast((e as Error).message);
              }
            },
          },
        ]}
        onClose={() => setAskDelete(false)}
      />
    </div>
  );
}

function PlayRow({ play, seq, grouped, onOpen }: { play: Play; seq: number | null; grouped?: boolean; onOpen: () => void }) {
  const off = !isVisible(play);
  return (
    <li className="border-b border-line last:border-0">
      <button type="button" onClick={onOpen} className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2 text-left">
        <span className={`w-9 shrink-0 text-[13px] font-bold ${off ? "text-faint" : "text-navy"}`}>{seq ? `${seq}회` : "–"}</span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-body ${off ? "text-faint line-through" : "font-semibold"}`}>
            {playDateLabel(play)} {timeLabel(play) ?? ""}
          </span>
          <span className="block truncate text-caption text-sub">
            {[
              grouped ? null : play.campaign,play.role&&roles[play.role],play.people?.length?play.people[0].name+(play.people.length>1?" 외 "+(play.people.length-1)+"명":""):null,
              play.status === "auto" ? "확인 전" : play.status === "confirmed" ? null : STATUS_LABEL[play.status],
              play.source_type === "manual" ? "직접 추가" : play.source_type === "meeting" ? "확정 모임" : null,
              play.source_gone ? (play.source_type === "meeting" ? "모임방이 없어졌어요" : "원본 일정이 지워졌어요") : null,
            ]
              .filter(Boolean)
              .join(" · ") || "참여했어요"}
          </span>
        </span>
        <Icon name="forward" size={16} className="text-sub" />
      </button>
    </li>
  );
}
