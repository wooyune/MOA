"use client";

import { createContext, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { clearCategories } from "@/lib/categories";
import { clearFeatures, loadFeatures } from "@/lib/features";
import { dropDraft } from "@/lib/feedback";
import { syncPush } from "@/lib/push";
import { resumeRecords } from "@/lib/records/api";
import { clearCoverUrls } from "@/lib/records/cover";
import { clearRecords } from "@/lib/records/store";
import { reportFail } from "@/lib/report";
import { createSession, INITIAL_SESSION, signedOutError, type SessionState } from "@/lib/sessionStore";
import { sb } from "@/lib/supabase/client";
import type { Routine } from "@/lib/schedule";
import type { Profile } from "@/lib/room";

export type Settings = {
  user_id: string;
  /** 평소 플레이 가능 시간 (온라인) */
  routine: Routine | null;
  /** 평소 플레이 가능 시간 (오프라인) */
  routine_offline: Routine | null;
  /** 개인 일정 자동 반영. 확정 모임은 이 값과 상관없이 늘 빠짐 */
  apply_events: boolean;
  visibility: "private" | "busy" | "title";
  notify: Record<string, boolean>;
  terms_version: number;
  terms_agreed_at: string | null;
  push_asked: boolean;
  /** 카테고리 없는 일정의 이름. null이면 "기본" */
  default_category_name: string | null;
  /** 나의 기록. 켜고 끄는 설정은 없고, false면 앱을 열 때 켬(서버 함수가 이 값을 봄) */
  records_enabled: boolean;
  records_paused_at: string | null;
  records_gaps: { from: string; to: string }[];
  records_synced_at: string | null;
};

type State = SessionState<User, Profile, Settings>;
type SessionValue = State & {
  refresh: () => Promise<void>;
  refreshCounts: () => Promise<void>;
  patchSettings: (patch: Partial<Settings>) => Promise<void>;
};

const Ctx = createContext<SessionValue | null>(null);

export function useSession() {
  const v = useContext(Ctx);
  if (!v) throw new Error("SessionProvider 밖에서 useSession을 썼어요");
  return v;
}

const makeStore = () =>
  createSession<User, Profile, Settings>({
    storedId: async () => {
      const { data, error } = await sb().auth.getSession();
      if (error && !signedOutError(error)) throw error;
      return data.session?.user.id ?? null;
    },
    fetchUser: async () => {
      const { data, error } = await sb().auth.getUser();
      if (!data.user && error && !signedOutError(error)) throw error;
      return data.user;
    },
    fetchAccount: async (id) => {
      const [p, s] = await Promise.all([
        sb().from("profiles").select("*").eq("id", id).maybeSingle(),
        sb().from("user_settings").select("*").eq("user_id", id).maybeSingle(),
      ]);
      // 못 읽은 것을 "가입이 덜 끝남"으로 보고 약관·루틴 화면으로 보내지 않음
      if (p.error || s.error) throw p.error ?? s.error;
      // 기록은 늘 켜 둠. 연결한 카테고리가 없으면 아무것도 모으지 않음. 실패하면 다음에 열 때 다시
      if (s.data && !(s.data as Settings).records_enabled) void resumeRecords(true).catch((e) => reportFail("app", "settings", e));
      return { profile: p.data as Profile | null, settings: s.data as Settings | null };
    },
    fetchCounts: async (id) => {
      const [n, f] = await Promise.all([
        sb().from("notifications").select("id", { count: "exact", head: true }).eq("user_id", id).is("read_at", null),
        sb().from("friendships").select("id", { count: "exact", head: true }).eq("addressee", id).eq("status", "pending"),
      ]);
      if (n.error || f.error) throw n.error ?? f.error;
      return { unread: n.count ?? 0, friendRequests: f.count ?? 0 };
    },
    saveSettings: async (id, patch) => {
      const { error } = await sb().from("user_settings").update(patch).eq("user_id", id);
      if (error) throw error;
    },
    onSwitch: () => {
      clearCategories();
      clearRecords();
      clearCoverUrls();
      clearFeatures();
      dropDraft();
    },
    onFail: (e) => reportFail("app", "load", e),
    onReady: () => {
      void syncPush().catch(() => {});
      void loadFeatures();
    },
  });

/** 로그인한 사람, 프로필, 설정, 안 읽은 알림 수를 앱 전체에 나눠 줍니다. 계정이 바뀔 때의 규칙은 sessionStore.ts */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [store] = useState(makeStore);
  const state = useSyncExternalStore(store.subscribe, store.get, () => INITIAL_SESSION as State);

  useEffect(() => {
    // 첫 불러오기는 다음 틱에 (렌더 중 setState 방지)
    const t = setTimeout(() => void store.refresh(), 0);
    const { data } = sb().auth.onAuthStateChange((event, session) => {
      const id = session?.user.id ?? null;
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED" || (event === "TOKEN_REFRESHED" && id !== store.get().user?.id)) void store.identify(id);
    });
    // 다른 탭의 소식을 놓쳤을 수 있어 돌아올 때 확인하고, 인터넷이 돌아오면 실패한 것을 다시 읽음
    const check = () => {
      if (document.hidden) return;
      void store.check();
      if (store.get().user) void loadFeatures();
    };
    window.addEventListener("focus", check);
    window.addEventListener("pageshow", check);
    window.addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      clearTimeout(t);
      data.subscription.unsubscribe();
      window.removeEventListener("focus", check);
      window.removeEventListener("pageshow", check);
      window.removeEventListener("online", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [store]);

  // 새 알림·친구 요청이 오면 바로 숫자를 바꿉니다
  const uid = state.user?.id;
  useEffect(() => {
    if (!uid) return;
    const count = () => void store.refreshCounts();
    const ch = sb()
      .channel(`me-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, count)
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, count)
      .subscribe();
    window.addEventListener("focus", count);
    return () => {
      void sb().removeChannel(ch);
      window.removeEventListener("focus", count);
    };
  }, [uid, store]);

  const value = useMemo(() => ({ ...state, refresh: store.refresh, refreshCounts: store.refreshCounts, patchSettings: store.patchSettings }), [state, store]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
