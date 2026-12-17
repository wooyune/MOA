"use client";

import { useEffect, useState } from "react";
import Icon from "@/components/common/Icon";
import Sheet from "@/components/common/Sheet";
import { useToast } from "@/components/common/Toast";
import { FlowerDot, useCategories, useDefaultCategoryName } from "@/components/calendar/CategorySheet";
import { fetchLinks, setMeetingCategory } from "@/lib/records/api";
import { useSession } from "@/lib/session";
import { sb } from "@/lib/supabase/client";
import RecordsOnboarding from "./RecordsOnboarding";

/**
 * R-05 확정 모임의 "내 카테고리" 줄 (나만 씀). 연결된 카테고리를 고르면 모임이 끝난 뒤 기록에 모임.
 * 기록을 안 켠 사람이 카테고리를 고르면 L-00을 엶
 */
export default function MeetingCategory({ roomId, me }: { roomId: string; me: string }) {
  const toast = useToast();
  const { settings } = useSession();
  const categories = useCategories();
  const defaultName = useDefaultCategoryName();
  const [cat, setCat] = useState<string | null | undefined>(undefined);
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
    const prev = cat;
    setCat(id);
    try {
      await setMeetingCategory(roomId, id);
      if (!id) return toast("카테고리를 뺐어요");
      if (!settings?.records_enabled) return setOnboard(id);
      const { links } = await fetchLinks();
      toast(links.some((l) => l.category_id === id) ? "모임이 끝나면 나의 기록에 모여요" : "카테고리를 정했어요");
    } catch {
      setCat(prev);
      toast("저장하지 못했어요. 다시 시도해주세요.");
    }
  };

  if (cat === undefined) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex min-h-[52px] items-center gap-2 rounded-xl bg-surface px-4 text-left shadow-[0_0_0_1px_var(--color-line)]">
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold">내 카테고리</span>
          <span className="block text-caption text-sub">나만 보여요 · 기록에 모을 때 써요</span>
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
