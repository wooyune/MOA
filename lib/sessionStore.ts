/**
 * 로그인한 사람의 정보(프로필·설정·알림 수·친구 요청 수)를 담는 곳. 화면·Supabase와 떼어 놓아 테스트할 수 있음.
 *
 * 지키는 것
 * - 담긴 값은 늘 `owner` 한 사람 것. 사람이 바뀌면 새 정보를 읽기 전에 먼저 비움.
 * - 늦게 끝난 요청은 버림: 요청마다 순번(`turn`)을 받고, 그 사이 새 요청이나 계정 변경이 있으면 쓰지 않음.
 * - 같은 사람의 통신 실패면 보던 값을 그대로 두고 `failed`만 켬. 처음 읽거나 사람이 바뀌었으면 `user`가 비어 재시도 화면.
 */
export type SessionState<U, P, S> = {
  loading: boolean;
  /** 로그인 확인이나 내 정보를 불러오지 못함(인터넷·서버). 로그아웃이나 가입 전과 다름 */
  failed: boolean;
  user: U | null;
  profile: P | null;
  settings: S | null;
  unread: number;
  friendRequests: number;
};

export type SessionIO<U, P, S> = {
  /** 이 기기에 저장된 로그인의 id. 없으면 null, 확인하지 못하면 오류를 던짐 */
  storedId: () => Promise<string | null>;
  /** 인증 서버에 물어본 로그인한 사람. 로그아웃된 것이 확실하면 null, 확인하지 못하면 오류를 던짐 */
  fetchUser: () => Promise<U | null>;
  fetchAccount: (id: string) => Promise<{ profile: P | null; settings: S | null }>;
  fetchCounts: (id: string) => Promise<{ unread: number; friendRequests: number }>;
  saveSettings: (id: string, patch: Partial<S>) => Promise<void>;
  /** 사람이 바뀌어 비울 때. 다른 곳의 계정별 캐시도 같이 비움 */
  onSwitch?: () => void;
  onFail?: (e: unknown) => void;
  /** 내 정보를 다 읽은 뒤 */
  onReady?: () => void;
};

export type SessionStatus = "loading" | "failed" | "guest" | "member";

/** 화면이 볼 상태 하나. "확인하지 못함"(failed)을 비회원(guest)으로 보지 않게 모두 이것으로 판단 */
export function sessionStatus(s: { loading: boolean; failed: boolean; user: unknown }): SessionStatus {
  if (s.user) return "member"; // 같은 사람의 새로 고침이 실패해도 보던 화면을 그대로 둠
  if (s.loading) return "loading";
  return s.failed ? "failed" : "guest";
}

/** 로그인이 없는 것이 확실한 오류인지. 인터넷·서버·요청 제한은 "모름"이라 false */
export function signedOutError(e: unknown): boolean {
  const { name, status } = (e ?? {}) as { name?: unknown; status?: unknown };
  if (name === "AuthSessionMissingError") return true;
  if (name === "AuthRetryableFetchError" || typeof status !== "number") return false;
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

const EMPTY = { user: null, profile: null, settings: null, unread: 0, friendRequests: 0 };
export const INITIAL_SESSION: SessionState<never, never, never> = { loading: true, failed: false, ...EMPTY };

export function createSession<U extends { id: string }, P, S>(io: SessionIO<U, P, S>) {
  let state: SessionState<U, P, S> = INITIAL_SESSION;
  /** 지금 담긴 정보의 주인. null = 비회원, undefined = 아직 모름 */
  let owner: string | null | undefined;
  let turn = 0;
  /** 소식으로 들었지만 아직 저장된 로그인에서 확인하지 못한 id. undefined = 없음 */
  let heard: string | null | undefined;
  let countTurn = 0;
  let latest: Promise<void> = Promise.resolve();
  const subs = new Set<() => void>();

  const set = (patch: Partial<SessionState<U, P, S>>) => {
    state = { ...state, ...patch };
    subs.forEach((f) => f());
  };

  /** 주인을 바꿈. 같은 사람이면 아무것도 하지 않음 */
  const adopt = (id: string | null) => {
    if (owner === id) return;
    const known = owner !== undefined;
    owner = id;
    countTurn++;
    if (known) io.onSwitch?.();
    set({ ...EMPTY, failed: false, loading: id !== null });
  };

  const load = async (mine: number) => {
    const stale = () => mine !== turn;
    try {
      let id = await io.storedId();
      // 다른 탭의 소식이 쿠키보다 먼저 올 수 있음 → 잠깐 기다려 봄. 끝내 다르면 저장된 쪽을 믿음
      for (let i = 0; i < 20 && !stale() && heard !== undefined && id !== heard; i++) {
        await new Promise((r) => setTimeout(r, 50));
        id = await io.storedId();
      }
      if (stale()) return;
      heard = undefined;
      adopt(id);
      if (!id) return set({ loading: false, failed: false });
      const user = await io.fetchUser();
      if (stale()) return;
      if (!user) {
        adopt(null);
        return set({ loading: false, failed: false });
      }
      const account = user.id === id ? await io.fetchAccount(id) : null;
      if (stale()) return;
      // 읽는 사이 다른 탭에서 계정이 바뀌었으면 섞인 답일 수 있어 처음부터 다시
      const now = await io.storedId();
      if (stale()) return;
      if (!account || now !== id) return void refresh();
      set({ loading: false, failed: false, user, ...account });
      void refreshCounts();
      io.onReady?.();
    } catch (e) {
      if (stale()) return;
      io.onFail?.(e);
      set({ loading: false, failed: true });
    }
  };

  /** 다시 읽음. 도중에 더 새로운 요청이 생기면 그것까지 끝난 뒤에 끝남 */
  const refresh = async (): Promise<void> => {
    if (!state.user && !state.loading && state.failed) set({ loading: true });
    latest = load(++turn);
    let seen;
    do {
      seen = latest;
      await seen;
    } while (seen !== latest);
  };

  const refreshCounts = async () => {
    const id = state.user?.id;
    if (!id) return;
    const mine = ++countTurn;
    try {
      const counts = await io.fetchCounts(id);
      if (mine === countTurn && owner === id) set(counts);
    } catch {
      // 숫자를 못 읽으면 보던 숫자를 그대로 둠
    }
  };

  const patchSettings = async (patch: Partial<S>) => {
    const id = state.user?.id;
    if (!id || (await io.storedId()) !== id) throw new Error("로그인한 계정을 확인하지 못했어요. 다시 시도해 주세요.");
    await io.saveSettings(id, patch);
    if (owner === id && state.settings) set({ settings: { ...state.settings, ...patch } });
  };

  return {
    get: () => state,
    subscribe: (f: () => void) => {
      subs.add(f);
      return () => {
        subs.delete(f);
      };
    },
    refresh,
    refreshCounts,
    patchSettings,
    /** 로그인·로그아웃 소식(다른 탭 포함). 사람이 바뀌었으면 서버 답을 기다리지 않고 바로 비움 */
    identify: (id: string | null) => {
      heard = id;
      if (owner !== undefined) adopt(id);
      return refresh();
    },
    /** 화면으로 돌아왔을 때: 저장된 로그인이 보던 사람과 다르거나 지난번에 실패했으면 다시 읽음 */
    check: async () => {
      if (state.loading) return;
      const id = await io.storedId().catch(() => owner);
      if (state.failed || id !== owner) await refresh();
    },
  };
}
