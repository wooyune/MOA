"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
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
  loadCategories,
  subscribeCategories,
  updateCategory,
  type Category,
} from "@/lib/categories";
import { EVENT_COLORS } from "@/lib/eventColors";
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
  const toast = useToast();

  return (
    <>
      <Sheet open onClose={onClose} title="카테고리 관리" z={z}>
        <p className="pb-3 text-[13px] leading-normal text-sub">
          일정에 카테고리를 고르면 홈 캘린더 꽃이 그 색으로 피어요. 카테고리가
          없는 일정은 회색 &quot;{defaultName}&quot;이에요.
        </p>
        <ul className="flex flex-col">
          <li className="flex min-h-[52px] items-center gap-3 border-b border-line">
            <FlowerDot color={null} size={22} />
            <button
              type="button"
              onClick={() =>
                setEdit({ name: defaultName, color: null, isDefault: true })
              }
              className="flex min-h-11 flex-1 items-center text-left text-body font-semibold"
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
          {list?.map((c) => (
            <li
              key={c.id}
              className="flex min-h-[52px] items-center gap-3 border-b border-line last:border-0"
            >
              <FlowerDot color={c.color} size={22} />
              <button
                type="button"
                onClick={() =>
                  setEdit({ id: c.id, name: c.name, color: c.color })
                }
                className="flex min-h-11 flex-1 items-center text-left text-body font-semibold"
              >
                {c.name}
              </button>
              <button
                type="button"
                aria-label={`${c.name} 수정`}
                onClick={() =>
                  setEdit({ id: c.id, name: c.name, color: c.color })
                }
                className="flex size-11 items-center justify-center text-sub"
              >
                <Icon name="pen" size={18} />
              </button>
              <button
                type="button"
                aria-label={`${c.name} 삭제`}
                onClick={() => setDel(c)}
                className="flex size-11 items-center justify-center text-danger-text"
              >
                <Icon name="trash" size={18} />
              </button>
            </li>
          ))}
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
        />
      )}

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

function CategoryForm({
  initial,
  z,
  onClose,
  onSaved,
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
}) {
  const defaultName = useDefaultCategoryName();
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
        return onSaved("이름을 바꿨어요");
      }
      if (initial.id) await updateCategory(initial.id, name, color);
      else await addCategory(name, color);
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
      </div>
    </Sheet>
  );
}
