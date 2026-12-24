"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { FlowerDot, useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import { setMeetingCategory } from "@/lib/records/api";
import { loadRecords } from "@/lib/records/store";
import { useSession } from "@/lib/session";
import { sb } from "@/lib/supabase/client";
import RecordsOnboarding from "./RecordsOnboarding";

/**
 * 모임의 "내 카테고리" 줄 (나만 씀). 확정 모임이 내 캘린더에 이 카테고리 색으로 보이고,
 * 연결된 카테고리면 모임이 끝난 뒤 기록에 모임. 확정 화면(askRecords)에서만 기록을 안 켠 사람에게 L-00을 엶
 */
export default function MeetingCategory({ roomId, me, askRecords = true, onSaved }: { roomId: string; me: string; askRecords?: boolean; onSaved?: () => void }) {
  const toast = useToast();
  const { settings } = useSession();
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const [cat, setCat] = useState<string | null | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);
  const [onboard, setOnboard] = useState<string | null>(null);

  useEffect(() => {
    void sb()
      .from("room_members")
      .select("category_id")
      .eq("room_id", roomId)
      .eq("user_id", me)
      .maybeSingle()
      .then(({ data }) => setCat((data?.category_id as string | null) ?? null));
  }, [roomId, me]);

  const current = categories?.find((c) => c.id === cat);

  const pick = async (id: string | null) => {
    setOpen(false);
    if (saving) return;
    setSaving(true);
    const prev = cat;
    setCat(id);
    try {
      await setMeetingCategory(roomId, id);
      onSaved?.();
    } catch {
      setCat(prev);
      setSaving(false);
      return toast("저장하지 못했어요. 다시 시도해주세요.");
    }
    // 저장 후 수집만 실패해도 이미 저장된 카테고리를 되돌리지 않는다.
    try {
      if (settings?.records_enabled) {
        await loadRecords({ force: true });
      } else if (id && askRecords) {
        return setOnboard(id);
      }
      toast(id ? "내 캘린더에 이 카테고리 색으로 보여요" : "카테고리를 뺐어요");
    } catch {
      toast("카테고리는 저장했어요. 기록을 다시 열어 주세요.");
    } finally {
      setSaving(false);
    }
  };

  if (cat === undefined) return null;
  return (
    <>
      <button type="button" disabled={saving} onClick={() => setOpen(true)} className="flex min-h-[52px] items-center gap-2 rounded-xl bg-surface px-4 text-left shadow-[0_0_0_1px_var(--color-line)]">
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold">내 카테고리</span>
          <span className="block text-caption text-sub">내 캘린더에 이 색으로 보여요 · 나만 보여요</span>
        </span>
        {current ? (
          <span className="flex items-center gap-1.5 text-sm font-semibold">
            <FlowerDot color={current.color} size={16} /> {current.name}
          </span>
        ) : (
          <span className="text-sm text-sub">고르지 않음</span>
        )}
        <Icon name="forward" size={16} className="text-sub" />
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="내 카테고리">
        <ul className="flex flex-col pb-2">
          {[...(categories ?? []).map((c) => ({ id: c.id as string | null, name: c.name, color: c.color })), { id: null, name: `고르지 않음 (${defaultName})`, color: null }].map((c) => (
            <li key={c.id ?? "none"}>
              <button type="button" onClick={() => pick(c.id)} className="flex min-h-[52px] w-full items-center gap-3 border-b border-line text-left">
                <FlowerDot color={c.color} size={20} />
                <span className={`flex-1 text-body ${cat === c.id ? "font-bold" : "font-medium"}`}>{c.name}</span>
                {cat === c.id && <Icon name="check" size={18} className="text-navy" />}
              </button>
            </li>
          ))}
        </ul>
        {!categories?.length && <p className="pb-3 text-caption text-sub">카테고리는 홈 ⋯ 메뉴의 [카테고리 관리]에서 만들어요.</p>}
      </Sheet>
      {onboard && <RecordsOnboarding initialCategory={onboard} onClose={() => setOnboard(null)} />}
    </>
  );
}
