"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { syncPush } from "@/lib/push";
import { failCode, reportFail } from "@/lib/report";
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
  /** 나의 기록: 켜면 하단 탭에 "기록" */
  records_enabled: boolean;
  records_paused_at: string | null;
  records_gaps: { from: string; to: string }[];
  records_synced_at: string | null;
};

type SessionValue = {
  loading: boolean;
  /** 로그인 확인이나 내 정보를 불러오지 못함(인터넷·서버). 로그아웃이나 가입 전과 다름 */
  failed: boolean;
  user: User | null;
  profile: Profile | null;
  settings: Settings | null;
  unread: number;
  friendRequests: number;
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

/** 로그인한 사람, 프로필, 설정, 안 읽은 알림 수를 앱 전체에 나눠 줍니다 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [unread, setUnread] = useState(0);
  const [friendRequests, setFriendRequests] = useState(0);

  const refreshCounts = useCallback(async () => {
    // 로그인 확인은 refresh가 getUser로 했으니 여기서는 저장된 세션의 id만 씀(인증 서버 왕복 없이)
    const { data } = await sb().auth.getSession();
    const uid = data.session?.user.id;
    if (!uid) return;
    const [n, f] = await Promise.all([
      sb().from("notifications").select("id", { count: "exact", head: true }).eq("user_id", uid).is("read_at", null),
      sb().from("friendships").select("id", { count: "exact", head: true }).eq("addressee", uid).eq("status", "pending"),
    ]);
    setUnread(n.count ?? 0);
    setFriendRequests(f.count ?? 0);
  }, []);

  const refresh = useCallback(async () => {
    const { data, error } = await sb().auth.getUser();
    const u = data.user;
    // 인터넷·서버 문제면 로그아웃으로 보지 않음
    if (!u && error && failCode(error) !== "auth" && (failCode(error) === "network" || (error.status ?? 0) >= 500)) {
      reportFail("app", "load", error);
      setFailed(true);
      setLoading(false);
      return;
    }
    if (!u) {
      setFailed(false);
      setUser(null);
      setProfile(null);
      setSettings(null);
      setLoading(false);
      return;
    }
    const [p, s] = await Promise.all([
      sb().from("profiles").select("*").eq("id", u.id).maybeSingle(),
      sb().from("user_settings").select("*").eq("user_id", u.id).maybeSingle(),
    ]);
    // 못 읽은 것을 "가입이 덜 끝남"으로 보고 약관·루틴 화면으로 보내지 않음
    if (p.error || s.error) {
      reportFail("app", "load", p.error ?? s.error);
      setFailed(true);
      setLoading(false);
      return;
    }
    setFailed(false);
    // 프로필·설정과 같이 바꿔야 가입 단계 검사가 잠깐 잘못 보내지 않음
    setUser(u);
    setProfile(p.data as Profile | null);
    setSettings(s.data as Settings | null);
    setLoading(false);
    void refreshCounts();
    void syncPush().catch(() => {});
  }, [refreshCounts]);

  const patchSettings = useCallback(
    async (patch: Partial<Settings>) => {
      if (!user) return;
      const { error } = await sb().from("user_settings").update(patch).eq("user_id", user.id);
      if (error) throw error;
      setSettings((s) => (s ? { ...s, ...patch } : s));
    },
    [user],
  );

  useEffect(() => {
    // 첫 불러오기는 다음 틱에 (렌더 중 setState 방지)
    const t = setTimeout(() => void refresh(), 0);
    const { data } = sb().auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") void refresh();
    });
    return () => {
      clearTimeout(t);
      data.subscription.unsubscribe();
    };
  }, [refresh]);

  // 새 알림·친구 요청이 오면 바로 숫자를 바꿉니다
  const uid = user?.id;
  useEffect(() => {
    if (!uid) return;
    const ch = sb()
      .channel(`me-${uid}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: `user_id=eq.${uid}` }, () => void refreshCounts())
      .on("postgres_changes", { event: "*", schema: "public", table: "friendships" }, () => void refreshCounts())
      .subscribe();
    const onFocus = () => void refreshCounts();
    window.addEventListener("focus", onFocus);
    return () => {
      void sb().removeChannel(ch);
      window.removeEventListener("focus", onFocus);
    };
  }, [uid, refreshCounts]);

  const value = useMemo(
    () => ({ loading, failed, user, profile, settings, unread, friendRequests, refresh, refreshCounts, patchSettings }),
    [loading, failed, user, profile, settings, unread, friendRequests, refresh, refreshCounts, patchSettings],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
