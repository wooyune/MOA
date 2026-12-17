"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import Modal from "@/components/common/Modal";
import Sheet from "@/components/common/Sheet";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import {
  addCategory,
  categoriesSnapshot,
  deleteCategory,
  reorderCategories,
  loadCategories,
  subscribeCategories,
  updateCategory,
  type Category,
} from "@/lib/categories";
import { EVENT_COLORS } from "@/lib/eventColors";
import Checkbox from "@/components/common/Checkbox";
import RecordsOnboarding from "@/components/records/RecordsOnboarding";
import { DEFAULT_KEY } from "@/lib/records/types";
import { enableRecords, fetchLinks } from "@/lib/records/api";
import { loadRecords } from "@/lib/records/store";
import { sb } from "@/lib/supabase/client";
import { useSession } from "@/lib/session";
import Flower, { flowerColor } from "./Flower";

/** 카테고리 목록 (불러오기 포함) */
export function useCategories() {
  const list = useSyncExternalStore(
    subscribeCategories,
    categoriesSnapshot,
    () => null,
  );
  useEffect(() => {
    void loadCategories().catch(() => {});
  }, []);
  return list;
}

/** 카테고리 없는 일정의 이름 (내가 바꾼 이름, 없으면 "기본") */
export function useDefaultCategoryName() {
  return useSession().settings?.default_category_name || "기본";
}

export function FlowerDot({
  color,
  size = 18,
}: {
  color: string | null;
  size?: number;
}) {
  return (
    <span className="relative shrink-0" style={{ width: size, height: size }}>
      <Flower colors={[flowerColor(color)]} size={size} />
    </span>
  );
}

/** 카테고리 관리: 이름과 색(8가지)을 정하고, 일정은 카테고리를 고르면 그 색이 돼요 */
export default function CategorySheet({
  onClose,
  z = "z-50",
}: {
  onClose: () => void;
  z?: "z-50" | "z-[60]" | "z-[70]";
}) {
  const list = useCategories();
  const defaultName = useDefaultCategoryName();
  const [edit, setEdit] = useState<{
    id?: string;
    name: string;
    color: string | null;
    isDefault?: boolean;
  } | null>(null);
  const [del, setDel] = useState<Category | null>(null);
  const [onboard, setOnboard] = useState<string | null>(null);
  const toast = useToast();

  return (
    <>
      <Sheet open onClose={onClose} title="카테고리 관리" z={z}>
        <p className="pb-3 text-[13px] leading-normal text-sub">
          일정에 카테고리를 고르면 홈 캘린더 꽃이 그 색으로 피어요. 카테고리가
          없는 일정은 회색 &quot;{defaultName}&quot;이에요. 왼쪽 점을 잡고 끌면 순서가 바뀌어요.
        </p>
        <ul className="flex flex-col">
          <li className="flex h-[52px] items-center gap-1 border-b border-line">
            <span aria-hidden className="-ml-2 size-11 shrink-0" />
            <FlowerDot color={null} size={22} />
            <button
              type="button"
              onClick={() =>
                setEdit({ name: defaultName, color: null, isDefault: true })
              }
              className="ml-2 flex min-h-11 flex-1 items-center text-left text-body font-semibold"
            >
              {defaultName}
            </button>
            <button
              type="button"
              aria-label={`${defaultName} 이름 수정`}
              onClick={() =>
                setEdit({ name: defaultName, color: null, isDefault: true })
              }
              className="flex size-11 items-center justify-center text-sub"
            >
              <Icon name="pen" size={18} />
            </button>
            <span className="size-11" aria-hidden />
          </li>
          {list === null && (
            <li className="py-4 text-center text-caption text-sub">
              불러오는 중…
            </li>
          )}
          {list && (
            <SortableRows
              list={list}
              onEdit={(c) => setEdit({ id: c.id, name: c.name, color: c.color })}
              onDelete={setDel}
              onError={(m) => toast(m)}
            />
          )}
        </ul>
        <Button
          variant="soft"
          block
          className="mt-3"
          disabled={(list?.length ?? 0) >= 20}
          onClick={() => setEdit({ name: "", color: "blue" })}
        >
          <Icon name="plus" size={18} /> 카테고리 추가
        </Button>
      </Sheet>

      {edit && (
        <CategoryForm
          initial={edit}
          z={z === "z-50" ? "z-[60]" : "z-[70]"}
          onClose={() => setEdit(null)}
          onSaved={(msg) => (setEdit(null), toast(msg))}
          onStartRecords={(key) => (setEdit(null), setOnboard(key))}
        />
      )}
      {onboard && <RecordsOnboarding initialCategory={onboard} onClose={() => setOnboard(null)} />}

      <Modal
        open={!!del}
        title={`'${del?.name}' 카테고리를 삭제할까요?`}
        description={`이 카테고리의 일정은 지워지지 않고 회색 '${defaultName}'(으)로 바뀌어요.`}
        actions={[
          {
            label: "삭제",
            danger: true,
            onClick: async () => {
              const c = del!;
              setDel(null);
              await deleteCategory(c.id).then(
                () => toast("카테고리를 삭제했어요"),
                (e: Error) => toast(e.message),
              );
            },
          },
        ]}
        onClose={() => setDel(null)}
      />
    </>
  );
}

const ROW = 52;

/**
 * 카테고리 줄들. 왼쪽 손잡이(점 6개)를 잡고 위아래로 끌면 순서가 바뀌어요.
 * 끄는 줄은 손가락을 따라오고, 나머지는 한 칸씩 비켜 줘요. 놓으면 저장(홈 할 일 묶음 순서도 같이 바뀜).
 */
function SortableRows({
  list,
  onEdit,
  onDelete,
  onError,
}: {
  list: Category[];
  onEdit: (c: Category) => void;
  onDelete: (c: Category) => void;
  onError: (msg: string) => void;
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
    navigator.vibrate?.(10);
    reorderCategories(ids).catch((e: Error) => onError(e.message));
  };

  return (
    <>
      {list.map((c, i) => {
        const me = drag?.id === c.id;
        return (
          <li
            key={c.id}
            className={`relative flex h-[52px] items-center gap-1 border-b border-line bg-surface last:border-0 ${me ? "z-10 rounded-lg shadow-[0_6px_18px_rgba(31,42,68,0.18)]" : ""}`}
            style={{
              transform: `translateY(${me ? drag!.dy : shift(i)}px)`,
              transition: me ? undefined : "transform 180ms ease",
            }}
          >
            <button
              type="button"
              aria-label={`${c.name} 순서 바꾸기, 끌어서 옮겨요`}
              className="-ml-2 flex size-11 shrink-0 cursor-grab touch-none items-center justify-center text-faint active:cursor-grabbing"
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                start.current = { y: e.clientY, id: e.pointerId };
                setDrag({ id: c.id, from: i, dy: 0 });
              }}
              onPointerMove={(e) => {
                const st = start.current;
                if (!st || st.id !== e.pointerId) return;
                const min = -i * ROW;
                const max = (list.length - 1 - i) * ROW;
                setDrag((d) => d && { ...d, dy: Math.max(min - 12, Math.min(max + 12, e.clientY - st.y)) });
              }}
              onPointerUp={drop}
              onPointerCancel={drop}
            >
              <Icon name="grip" size={20} />
            </button>
            <FlowerDot color={c.color} size={22} />
            <button type="button" onClick={() => onEdit(c)} className="ml-2 flex min-h-11 flex-1 items-center text-left text-body font-semibold">
              {c.name}
            </button>
            <button type="button" aria-label={`${c.name} 수정`} onClick={() => onEdit(c)} className="flex size-11 items-center justify-center text-sub">
              <Icon name="pen" size={18} />
            </button>
            <button type="button" aria-label={`${c.name} 삭제`} onClick={() => onDelete(c)} className="flex size-11 items-center justify-center text-danger-text">
              <Icon name="trash" size={18} />
            </button>
          </li>
        );
      })}
    </>
  );
}

function CategoryForm({
  initial,
  z,
  onClose,
  onSaved,
  onStartRecords,
}: {
  initial: {
    id?: string;
    name: string;
    color: string | null;
    isDefault?: boolean;
  };
  z: "z-[60]" | "z-[70]";
  onClose: () => void;
  onSaved: (msg: string) => void;
  /** 기록을 아직 안 켠 사람이 "모아보기"를 골랐을 때 (L-00으로) */
  onStartRecords: (categoryKey: string) => void;
}) {
  const defaultName = useDefaultCategoryName();
  const recordsOn = !!useSession().settings?.records_enabled;
  // 이 카테고리의 일정 모아보기 (기록 컬렉션에 연결돼 있는지). undefined = 불러오는 중
  const [linked, setLinked] = useState<boolean | undefined>(recordsOn ? undefined : false);
  const [collect, setCollect] = useState(false);
  useEffect(() => {
    if (!recordsOn) return;
    fetchLinks().then(
      ({ links, defaultCollection }) => {
        const on = initial.isDefault ? !!defaultCollection : !!initial.id && links.some((l) => l.category_id === initial.id);
        setLinked(on);
        setCollect(on);
      },
      () => setLinked(false),
    );
  }, [recordsOn, initial.id, initial.isDefault]);

  /** 저장한 뒤 연결 바꾸기. 기록을 안 켰으면 L-00을 엶 */
  const applyCollect = async (id: string | null, catName: string) => {
    if (collect === !!linked) return null;
    if (!recordsOn) {
      onStartRecords(id ?? DEFAULT_KEY);
      return "skip";
    }
    if (collect) {
      await enableRecords([{ category_id: id, name: catName }], null);
    } else if (id) {
      await sb().from("record_collection_links").delete().eq("category_id", id);
    } else {
      await sb().from("record_collections").update({ link_default: false }).eq("link_default", true);
    }
    await loadRecords({ sync: false }).catch(() => {});
    return null;
  };
  const [name, setName] = useState(initial.name);
  const [color, setColor] = useState<string | null>(initial.color);
  const [err, setErr] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const { patchSettings } = useSession();
  const save = async () => {
    const n = name.trim();
    if (!n) return setErr("이름을 넣어 주세요");
    const others = (categoriesSnapshot() ?? [])
      .filter((c) => c.id !== initial.id)
      .map((c) => c.name);
    if (initial.isDefault ? others.includes(n) : n === defaultName)
      return setErr("같은 이름의 카테고리가 있어요");
    setBusy(true);
    try {
      if (initial.isDefault) {
        await patchSettings({
          default_category_name: n === "기본" ? null : n,
        }).catch(() => {
          throw new Error("저장하지 못했어요. 다시 시도해주세요.");
        });
        window.dispatchEvent(new Event("moa:categories"));
        if ((await applyCollect(null, n)) === "skip") return;
        return onSaved("이름을 바꿨어요");
      }
      let id = initial.id;
      if (id) await updateCategory(id, name, color);
      else id = (await addCategory(name, color)).id;
      if ((await applyCollect(id, n)) === "skip") return;
      onSaved(initial.id ? "카테고리를 바꿨어요" : "카테고리를 만들었어요");
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      z={z}
      onClose={onClose}
      title={
        initial.isDefault
          ? "기본 카테고리 이름"
          : initial.id
            ? "카테고리 수정"
            : "카테고리 추가"
      }
      footer={
        <div className="flex gap-2">
          <Button variant="ghost" block onClick={onClose}>
            취소
          </Button>
          <Button block loading={busy} onClick={save}>
            저장
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4 pb-1">
        <TextField
          label="이름"
          value={name}
          maxLength={10}
          showCount
          placeholder="예: 회사, 운동, 약속"
          onChange={(e) => {
            setName(e.target.value);
            setErr(undefined);
          }}
          error={err}
        />
        {initial.isDefault ? (
          <p className="flex items-center gap-2 text-caption text-sub">
            <FlowerDot color={null} /> 카테고리를 고르지 않은 일정이에요. 색은
            회색으로 고정돼요.
          </p>
        ) : (
          <div className="flex flex-col gap-1">
            <span className="text-[13px] font-semibold">색</span>
            <div
              role="radiogroup"
              aria-label="카테고리 색"
              className="-mx-1.5 flex flex-wrap"
            >
              {EVENT_COLORS.map((c) => {
                const on = (color ?? null) === c.key;
                return (
                  <button
                    key={c.label}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    aria-label={c.label}
                    onClick={() => setColor(c.key)}
                    className="relative flex size-11 items-center justify-center"
                  >
                    <Flower
                      colors={[flowerColor(c.key)]}
                      size={32}
                      selected={on}
                    />
                    {on && (
                      <Icon
                        name="check"
                        size={16}
                        className="relative text-white"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <Checkbox checked={collect} disabled={linked === undefined} onChange={(e) => setCollect(e.target.checked)}>
          <span className="flex flex-col">
            <span className="text-body font-semibold">이 카테고리의 일정 모아보기</span>
            <span className="text-caption text-sub">
              {recordsOn ? "끝난 일정이 나의 기록에 같은 이름의 컬렉션으로 모여요" : "저장하면 나의 기록을 켜는 안내가 열려요"}
            </span>
          </span>
        </Checkbox>
      </div>
    </Sheet>
  );
}
