"use client";

import { useEffect, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Chip from "@/components/common/Chip";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import Flower, { flowerColor } from "@/components/calendar/Flower";
import { FlowerDot, useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import { EVENT_COLORS } from "@/lib/eventColors";
import { collectFrom, moveCollectionWorks, previewRecords, pruneAutoRecords, unlinkCollection } from "@/lib/records/api";
import { loadRecords, reorderCollections, useRecords } from "@/lib/records/store";
import { COLLECT_RANGES, DEFAULT_KEY, type Collection, type CollectRange } from "@/lib/records/types";
import { sb } from "@/lib/supabase/client";
import { removeCovers } from "@/lib/records/cover";
import { COLLECTION_ICONS } from "./DefaultCover";
import { syncMessage } from "./RecordsOnboarding";
import { RadioList } from "./parts";

const ROW = 56;

/** L-01 컬렉션 관리: 순서 바꾸기(손잡이) · 줄마다 ⋯(고치기 · 연결 해제 · 기록 옮기기 · 삭제) · 추가 */
export default function CollectionSheet({ onClose }: { onClose: () => void }) {
  const { bundle } = useRecords();
  const toast = useToast();
  const list = bundle?.collections ?? [];
  const [edit, setEdit] = useState<Collection | "new" | null>(null);
  const [del, setDel] = useState<Collection | null>(null);
  const [menu, setMenu] = useState<Collection | null>(null);
  const [unlink, setUnlink] = useState<Collection | null>(null);
  /** del: 삭제하면서 옮기기 / 아니면 기록만 옮기기 */
  const [moveFrom, setMoveFrom] = useState<{ c: Collection; del: boolean } | null>(null);
  const workCount = (id: string) => (bundle?.works ?? []).filter((w) => w.collection_id === id).length;
  const linkKeys = (c: Collection) => (bundle?.links ?? []).filter((l) => l.collection_id === c.id).map((l) => l.category_id).concat(c.link_default ? [DEFAULT_KEY] : []);

  const doUnlink = async (c: Collection, prune: boolean) => {
    const keys = linkKeys(c);
    try {
      await unlinkCollection(c);
      const n = prune ? await pruneAutoRecords(keys, DEFAULT_KEY) : 0;
      await loadRecords({ sync: false });
      toast(n ? `연결을 끊고 자동 기록 ${n}개를 지웠어요` : "연결을 끊었어요. 모인 기록은 그대로예요");
    } catch {
      await loadRecords({ sync: false }).catch(() => {});
      toast("연결을 끊지 못했어요. 다시 시도해주세요.");
    }
  };

  const moveWorks = async (from: Collection, to: Collection) => {
    try {
      await moveCollectionWorks(from.id, to.id);
      await loadRecords({ sync: false });
      toast(`기록을 '${to.name}'(으)로 옮겼어요`);
    } catch {
      toast("옮기지 못했어요. 다시 시도해주세요.");
    }
  };

  const remove = async (c: Collection, moveTo: string | null) => {
    try {
      const covers = moveTo ? [] : (bundle?.works ?? []).filter((w) => w.collection_id === c.id).map((w) => w.cover_path);
      const { error } = await sb().rpc("records_delete_collection", { p_collection: c.id, p_move_to: moveTo });
      if (error) throw error;
      void removeCovers(covers).catch(() => {});
      await loadRecords({ sync: false });
      toast("컬렉션을 삭제했어요");
    } catch {
      toast("삭제하지 못했어요. 다시 시도해주세요.");
    }
  };

  return (
    <>
      <Sheet full open onClose={onClose} title="컬렉션 관리">
        <p className="pb-2 text-[13px] leading-normal text-sub">컬렉션에 카테고리를 연결하면 그 일정이 끝날 때 기록으로 모여요. 왼쪽 점을 잡고 끌면 순서가 바뀌어요.</p>
        <SortableCollections list={list} workCount={workCount} linkCount={(c) => linkKeys(c).length} onEdit={setEdit} onMenu={setMenu} onError={(m) => toast(m)} />
        <Button variant="soft" block className="mt-3" disabled={list.length >= 20} onClick={() => setEdit("new")}>
          <Icon name="plus" size={18} /> 컬렉션 추가
        </Button>
      </Sheet>

      <Sheet open={!!menu} onClose={() => setMenu(null)} title={menu?.name ?? ""} z="z-[60]">
        {menu && (
          <div role="menu" aria-label={`${menu.name} 메뉴`} className="-mx-1 flex flex-col pb-1">
            {[
              { label: "고치기", on: true, run: () => setEdit(menu) },
              { label: "연결 해제", on: linkKeys(menu).length > 0, run: () => setUnlink(menu) },
              { label: "기록 옮기기", on: workCount(menu.id) > 0 && list.length > 1, run: () => setMoveFrom({ c: menu, del: false }) },
            ]
              .filter((x) => x.on)
              .map((x) => (
                <button
                  key={x.label}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenu(null);
                    x.run();
                  }}
                  className="h-12 rounded-md px-3 text-left text-body font-medium hover:bg-fill"
                >
                  {x.label}
                </button>
              ))}
            <div className="my-1 border-t border-line" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setMenu(null);
                setDel(menu);
              }}
              className="h-12 rounded-md px-3 text-left text-body font-bold text-danger-text hover:bg-fill"
            >
              삭제
            </button>
          </div>
        )}
      </Sheet>

      <Modal
        open={!!unlink}
        title={`'${unlink?.name}' 연결을 끊을까요?`}
        description="원본 일정은 그대로고, 앞으로 이 컬렉션에 일정이 모이지 않아요. 이미 모인 기록은 남기거나, 후기·별점·메모가 없는 자동 기록만 지울 수 있어요."
        actions={[
          { label: "기록 남기고 끊기", onClick: () => (setUnlink(null), void doUnlink(unlink!, false)) },
          { label: "자동 기록 지우고 끊기", danger: true, onClick: () => (setUnlink(null), void doUnlink(unlink!, true)) },
        ]}
        onClose={() => setUnlink(null)}
      />

      {edit && <CollectionForm initial={edit === "new" ? null : edit} onClose={() => setEdit(null)} />}

      <Modal
        open={!!del}
        title={`'${del?.name}' 컬렉션을 삭제할까요?`}
        description={del && workCount(del.id) ? `기록 ${workCount(del.id)}개를 어디로 옮길까요? 원본 일정은 그대로예요.` : "연결한 카테고리의 일정은 더 모이지 않아요. 원본 일정은 그대로예요."}
        actions={
          del && workCount(del.id)
            ? [
                ...(list.length > 1 ? [{ label: "다른 컬렉션 고르기", onClick: () => (setMoveFrom({ c: del, del: true }), setDel(null)) }] : []),
                { label: "기록도 지우기", danger: true, onClick: () => (setDel(null), void remove(del, null)) },
              ]
            : [{ label: "삭제", danger: true, onClick: () => (setDel(null), void remove(del!, null)) }]
        }
        onClose={() => setDel(null)}
      />

      <Sheet open={!!moveFrom} onClose={() => setMoveFrom(null)} title="기록을 옮길 컬렉션" z="z-[60]">
        <p className="pb-2 text-caption leading-normal text-sub">
          {moveFrom?.del ? "기록을 옮긴 뒤 컬렉션을 지워요." : `'${moveFrom?.c.name}'의 기록 ${moveFrom ? workCount(moveFrom.c.id) : 0}개를 옮겨요. 연결한 카테고리는 그대로예요.`}
        </p>
        <div className="flex flex-wrap gap-1.5 pb-2">
          {list
            .filter((c) => c.id !== moveFrom?.c.id)
            .map((c) => (
              <Chip
                key={c.id}
                onClick={() => {
                  const m = moveFrom!;
                  setMoveFrom(null);
                  void (m.del ? remove(m.c, c.id) : moveWorks(m.c, c));
                }}
              >
                {c.name}
              </Chip>
            ))}
        </div>
      </Sheet>
    </>
  );
}

function SortableCollections({
  list,
  workCount,
  linkCount,
  onEdit,
  onMenu,
  onError,
}: {
  list: Collection[];
  workCount: (id: string) => number;
  linkCount: (c: Collection) => number;
  onEdit: (c: Collection) => void;
  onMenu: (c: Collection) => void;
  onError: (m: string) => void;
}) {
  const [drag, setDrag] = useState<{ id: string; from: number; dy: number } | null>(null);
  const start = useRef<{ y: number; id: number } | null>(null);
  const to = drag ? Math.max(0, Math.min(list.length - 1, drag.from + Math.round(drag.dy / ROW))) : -1;
  const shift = (i: number) => {
    if (!drag || i === drag.from) return 0;
    if (drag.from < to && i > drag.from && i <= to) return -ROW;
    if (drag.from > to && i < drag.from && i >= to) return ROW;
    return 0;
  };
  const drop = () => {
    if (!drag) return;
    const from = drag.from;
    setDrag(null);
    start.current = null;
    if (to === from) return;
    const ids = list.map((c) => c.id);
    const [m] = ids.splice(from, 1);
    ids.splice(to, 0, m);
    reorderCollections(ids).catch((e: Error) => onError(e.message));
  };
  if (!list.length) return <p className="py-6 text-center text-body text-sub">아직 컬렉션이 없어요</p>;
  return (
    <ul className="flex flex-col">
      {list.map((c, i) => {
        const me = drag?.id === c.id;
        return (
          <li
            key={c.id}
            className={`relative flex h-14 items-center gap-1 border-b border-line bg-surface last:border-0 ${me ? "z-10 rounded-lg shadow-[0_6px_18px_rgba(31,42,68,0.18)]" : ""}`}
            style={{ transform: `translateY(${me ? drag!.dy : shift(i)}px)`, transition: me ? undefined : "transform 180ms ease" }}
          >
            <button
              type="button"
              aria-label={`${c.name} 순서 바꾸기, 끌어서 옮겨요`}
              className="-ml-2 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-faint"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                start.current = { y: e.clientY, id: e.pointerId };
                setDrag({ id: c.id, from: i, dy: 0 });
              }}
              onPointerMove={(e) => {
                const st = start.current;
                if (!st || st.id !== e.pointerId) return;
                setDrag((d) => d && { ...d, dy: Math.max(-i * ROW - 12, Math.min((list.length - 1 - i) * ROW + 12, e.clientY - st.y)) });
              }}
              onPointerUp={drop}
              onPointerCancel={drop}
            >
              <Icon name="grip" size={20} />
            </button>
            <FlowerDot color={c.color} size={22} />
            <button type="button" onClick={() => onEdit(c)} className="ml-2 flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left">
              <span className="truncate text-body font-semibold">{c.name}</span>
              <span className="text-caption text-sub">
                기록 {workCount(c.id)}개{linkCount(c) ? ` · 카테고리 ${linkCount(c)}개 연결` : " · 연결 없음"}
              </span>
            </button>
            <button type="button" aria-label={`${c.name} 메뉴`} aria-haspopup="menu" onClick={() => onMenu(c)} className="flex size-11 items-center justify-center text-navy">
              <Icon name="more" size={22} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** 컬렉션 고치기·추가: 이름 · 아이콘 · 색 · 연결 카테고리 · (새로 연결하는 카테고리의) 지난 일정 범위 */
function CollectionForm({ initial, onClose }: { initial: Collection | null; onClose: () => void }) {
  const { bundle } = useRecords();
  const toast = useToast();
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const collections = bundle?.collections ?? [];
  const links = bundle?.links ?? [];
  const mine = (initial ? links.filter((l) => l.collection_id === initial.id).map((l) => l.category_id) : []).concat(initial?.link_default ? [DEFAULT_KEY] : []);
  const [name, setName] = useState(initial?.name ?? "");
  const [icon, setIcon] = useState(initial?.icon ?? "flower");
  const [color, setColor] = useState<string | null>(initial ? initial.color : "blue");
  const [picked, setPicked] = useState<string[]>(mine);
  const [range, setRange] = useState<CollectRange>("all");
  const [prune, setPrune] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [err, setErr] = useState<string>();
  const [busy, setBusy] = useState(false);

  const added = picked.filter((k) => !mine.includes(k));
  const removed = mine.filter((k) => !picked.includes(k));
  const addedKey = added.join() + range;

  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      if (!added.length) return setCount(null);
      previewRecords(
        added.filter((k) => k !== DEFAULT_KEY),
        added.includes(DEFAULT_KEY),
        collectFrom(range),
      ).then(
        (p) => live && setCount(p.total),
        () => live && setCount(null),
      );
    }, 250);
    return () => {
      live = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addedKey]);

  /** 다른 컬렉션에 연결된 카테고리 */
  const elsewhere = (k: string) => {
    if (k === DEFAULT_KEY) {
      const d = collections.find((c) => c.link_default && c.id !== initial?.id);
      return d?.name ?? null;
    }
    const l = links.find((x) => x.category_id === k && x.collection_id !== initial?.id);
    return l ? (collections.find((c) => c.id === l.collection_id)?.name ?? null) : null;
  };

  const save = async () => {
    const n = name.trim();
    if (!n) return setErr("이름을 넣어 주세요");
    if (collections.some((c) => c.name === n && c.id !== initial?.id)) return setErr("같은 이름의 컬렉션이 있어요");
    setBusy(true);
    try {
      let id = initial?.id;
      if (id) {
        const { error } = await sb().from("record_collections").update({ name: n, icon, color }).eq("id", id);
        if (error) throw error;
      } else {
        const pos = collections.length ? Math.max(...collections.map((c) => c.position)) + 1 : 0;
        const { data, error } = await sb().from("record_collections").insert({ name: n, icon, color, position: pos }).select("id").single();
        if (error || !data) throw error;
        id = data.id as string;
      }
      const from = collectFrom(range);
      const rmCats = removed.filter((k) => k !== DEFAULT_KEY);
      if (rmCats.length) {
        const { error } = await sb().from("record_collection_links").delete().in("category_id", rmCats);
        if (error) throw error;
      }
      const addCats = added.filter((k) => k !== DEFAULT_KEY);
      if (addCats.length) {
        const { error } = await sb()
          .from("record_collection_links")
          .upsert(addCats.map((category_id) => ({ category_id, collection_id: id, collect_from: from })), { onConflict: "category_id" });
        if (error) throw error;
      }
      if (removed.includes(DEFAULT_KEY)) await sb().from("record_collections").update({ link_default: false }).eq("id", id);
      const pruned = removed.length && prune ? await pruneAutoRecords(removed, DEFAULT_KEY) : 0;
      if (added.includes(DEFAULT_KEY)) {
        await sb().from("record_collections").update({ link_default: false }).eq("link_default", true).neq("id", id);
        const { error } = await sb().from("record_collections").update({ link_default: true, default_collect_from: from }).eq("id", id);
        if (error) throw error;
      }
      const res = await loadRecords({ force: true });
      toast(pruned ? `자동 기록 ${pruned}개를 지웠어요` : (syncMessage(res) ?? (initial ? "컬렉션을 바꿨어요" : "컬렉션을 만들었어요")));
      onClose();
    } catch (e) {
      const code = (e as { code?: string } | null)?.code;
      setErr(code === "23505" ? "같은 이름의 컬렉션이 있어요" : undefined);
      if (code !== "23505") toast("저장하지 못했어요. 다시 시도해주세요.");
      await loadRecords({ sync: false }).catch(() => {});
      setBusy(false);
    }
  };

  const rows = [...(categories ?? []).map((c) => ({ key: c.id, name: c.name, color: c.color })), { key: DEFAULT_KEY, name: defaultName, color: null }];

  return (
    <Sheet
      open
      z="z-[60]"
      onClose={onClose}
      title={initial ? "컬렉션 수정" : "컬렉션 추가"}
      footer={
        <div className="flex flex-col gap-2">
          {(added.length > 0 || removed.length > 0) && (
            <p className="text-caption leading-normal text-sub">
              {added.length > 0 && (count == null ? "지난 일정을 세는 중…" : `지난 일정 ${count}개가 추가돼요. `)}
              {removed.length > 0 &&
                (prune ? "연결을 끊은 카테고리의 자동 기록 중 후기·별점·메모가 없는 것은 지워지고, 앞으로는 안 모여요." : "연결을 끊은 카테고리의 기록은 이 컬렉션에 남고, 앞으로는 안 모여요.")}
            </p>
          )}
          <div className="flex gap-2">
            <Button variant="ghost" block onClick={onClose}>
              취소
            </Button>
            <Button block loading={busy} onClick={save}>
              저장
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        <TextField
          label="이름"
          value={name}
          maxLength={10}
          showCount
          placeholder="예: 머더미스터리"
          error={err}
          onChange={(e) => {
            setName(e.target.value);
            setErr(undefined);
          }}
        />
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold">아이콘</span>
          <div role="radiogroup" aria-label="컬렉션 아이콘" className="-mx-1 flex flex-wrap">
            {COLLECTION_ICONS.map((it) => (
              <button
                key={it.key}
                type="button"
                role="radio"
                aria-checked={icon === it.key}
                aria-label={it.label}
                onClick={() => setIcon(it.key)}
                className={`m-0.5 flex size-11 items-center justify-center rounded-lg ${icon === it.key ? "bg-navy text-lime" : "bg-fill text-sub"}`}
              >
                {it.icon ? <Icon name={it.icon} size={22} /> : <FlowerDot color={null} size={22} />}
              </button>
            ))}
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <span className="text-[13px] font-semibold">대표 색</span>
          <div role="radiogroup" aria-label="컬렉션 색" className="-mx-1.5 flex flex-wrap">
            {EVENT_COLORS.map((c) => {
              const on = (color ?? null) === c.key;
              return (
                <button key={c.label} type="button" role="radio" aria-checked={on} aria-label={c.label} onClick={() => setColor(c.key)} className="relative flex size-11 items-center justify-center">
                  <Flower colors={[flowerColor(c.key)]} size={32} selected={on} />
                  {on && <Icon name="check" size={16} className="relative text-white" />}
                </button>
              );
            })}
          </div>
        </div>
        <div className="flex flex-col">
          <span className="text-[13px] font-semibold">연결할 카테고리</span>
          <span className="text-caption text-sub">카테고리 하나는 컬렉션 하나에만 연결돼요</span>
          {rows.map((r) => {
            const other = elsewhere(r.key);
            const on = picked.includes(r.key);
            return (
              <Checkbox
                key={r.key}
                className="border-b border-line"
                checked={on}
                onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r.key] : p.filter((k) => k !== r.key)))}
              >
                <span className="flex items-center gap-2">
                  <FlowerDot color={r.color} size={18} />
                  <span className={`text-body font-semibold ${other && !on ? "text-faint" : ""}`}>{r.name}</span>
                  {other && <span className="text-caption text-sub">{on ? `${other}에서 옮겨와요` : `${other}에 연결됨`}</span>}
                </span>
              </Checkbox>
            );
          })}
        </div>
        {removed.length > 0 && (
          <Checkbox checked={prune} onChange={(e) => setPrune(e.target.checked)}>
            <span className="flex flex-col">
              <span className="text-body font-semibold">후기·별점 없는 자동 기록 지우기</span>
              <span className="text-caption text-sub">연결을 끊은 카테고리에서 모인 것만. 원본 일정은 그대로예요</span>
            </span>
          </Checkbox>
        )}
        {added.length > 0 && (
          <div className="flex flex-col">
            <span className="text-[13px] font-semibold">새로 연결한 카테고리의 지난 일정</span>
            <RadioList label="지난 일정 범위" options={COLLECT_RANGES} value={range} onPick={setRange} />
          </div>
        )}
      </div>
    </Sheet>
  );
}
