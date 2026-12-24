import assert from "node:assert/strict";
import { test } from "node:test";
import { createSession, sessionStatus, signedOutError } from "./sessionStore";

type U = { id: string };
type P = { name: string };
type S = { theme: string };

/** 손으로 여는 문: 요청이 언제 끝날지 테스트가 정함 */
function gate() {
  let open!: () => void;
  const wait = new Promise<void>((r) => (open = r));
  return { wait, open };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const down = () => Object.assign(new Error("server"), { code: "XX000", status: 500 });

/** 가짜 서버. stored = 이 기기에 저장된 로그인(탭끼리 같이 씀) */
function setup() {
  const w = {
    stored: null as string | null,
    storedDown: false,
    authDown: false,
    accountDown: new Set<string>(),
    hold: {} as Record<string, Promise<void> | undefined>,
    holdCounts: {} as Record<string, Promise<void> | undefined>,
    holdSave: undefined as Promise<void> | undefined,
    saved: [] as [string, Partial<S>][],
    switches: 0,
    fails: 0,
  };
  const tab = () =>
    createSession<U, P, S>({
      storedId: async () => {
        if (w.storedDown) throw down();
        return w.stored;
      },
      fetchUser: async () => {
        if (w.authDown) throw down();
        return w.stored ? { id: w.stored } : null;
      },
      fetchAccount: async (id) => {
        await w.hold[id];
        if (w.accountDown.has(id)) throw down();
        return { profile: { name: id + " 이름" }, settings: { theme: id } };
      },
      fetchCounts: async (id) => {
        await w.holdCounts[id];
        return id === "A" ? { unread: 7, friendRequests: 3 } : { unread: 1, friendRequests: 0 };
      },
      saveSettings: async (id, patch) => {
        await w.holdSave;
        w.saved.push([id, patch]);
      },
      onSwitch: () => w.switches++,
      onFail: () => w.fails++,
    });
  return { w, tab };
}
const who = (s: ReturnType<ReturnType<typeof setup>["tab"]>) => {
  const { user, profile, settings, unread, friendRequests } = s.get();
  return [user?.id ?? null, profile?.name ?? null, settings?.theme ?? null, unread, friendRequests];
};
const NOBODY = [null, null, null, 0, 0];
const A = ["A", "A 이름", "A", 7, 3];
const B = ["B", "B 이름", "B", 1, 0];

async function signedInA() {
  const x = setup();
  x.w.stored = "A";
  const s = x.tab();
  await s.refresh();
  await tick();
  assert.deepEqual(who(s), A);
  return { ...x, s };
}

test("A→B로 바꾼 뒤 B 정보를 못 읽으면 A 것이 남지 않고 재시도, 다시 읽으면 B", async () => {
  const { w, s } = await signedInA();
  w.stored = "B";
  w.accountDown.add("B");
  const done = s.identify("B");
  assert.deepEqual(who(s), NOBODY, "서버 답을 기다리지 않고 바로 비움");
  assert.equal(sessionStatus(s.get()), "loading");
  await done;
  assert.deepEqual(who(s), NOBODY);
  assert.equal(sessionStatus(s.get()), "failed");
  assert.equal(w.switches, 1, "다른 캐시도 비움");
  w.accountDown.clear();
  await s.refresh();
  await tick();
  assert.deepEqual(who(s), B);
  assert.equal(s.get().failed, false);
});

test("소식 없이 저장된 로그인만 바뀌어도(인증 서버 장애 포함) A 것을 지움", async () => {
  const { w, s } = await signedInA();
  w.stored = "B";
  w.authDown = true;
  await s.refresh();
  assert.deepEqual(who(s), NOBODY);
  assert.equal(sessionStatus(s.get()), "failed");
});

test("전환 중 늦게 끝난 A의 프로필·알림 수·설정 저장이 B를 덮지 않음", async () => {
  const { w, s } = await signedInA();
  const account = gate(), counts = gate(), save = gate();
  w.hold.A = account.wait;
  w.holdCounts.A = counts.wait;
  w.holdSave = save.wait;
  const late = [s.refresh(), s.refreshCounts(), s.patchSettings({ theme: "A가 고침" })];
  await tick();
  w.stored = "B";
  await s.identify("B");
  await tick();
  assert.deepEqual(who(s), B);
  account.open();
  counts.open();
  save.open();
  await Promise.all(late);
  await tick();
  assert.deepEqual(who(s), B);
  assert.deepEqual(w.saved, [["A", { theme: "A가 고침" }]], "이미 보낸 저장은 A 것으로만");
});

test("늦게 실패한 A의 요청도 B에게 실패로 보이지 않음", async () => {
  const { w, s } = await signedInA();
  const account = gate();
  w.hold.A = account.wait;
  w.accountDown.add("A");
  const late = s.refresh();
  await tick();
  w.stored = "B";
  await s.identify("B");
  account.open();
  await late;
  assert.equal(s.get().failed, false);
  assert.equal(w.fails, 0);
  assert.equal(who(s)[0], "B");
});

test("읽는 사이 소식 없이 계정이 바뀌면 섞인 답을 버리고 처음부터 다시 읽음", async () => {
  const { w, tab } = setup();
  w.stored = "A";
  const hold = gate();
  w.hold.A = hold.wait;
  const s = tab();
  const done = s.refresh();
  await tick();
  w.stored = "B";
  hold.open();
  await done;
  await tick();
  assert.deepEqual(who(s), B);
});

test("refresh는 더 새로운 요청까지 끝난 뒤에 끝남 (로그인 직후 바로 이동해도 비회원으로 안 보임)", async () => {
  const { w, tab } = setup();
  const s = tab();
  await s.refresh();
  assert.equal(sessionStatus(s.get()), "guest");
  w.stored = "A";
  const hold = gate();
  w.hold.A = hold.wait;
  const mine = s.refresh();
  await tick();
  void s.identify("A"); // SIGNED_IN 소식이 뒤따라 옴
  setTimeout(hold.open, 5);
  await mine;
  assert.equal(sessionStatus(s.get()), "member");
});

test("같은 사람의 일시 장애는 보던 정보를 두고, 돌아오면 스스로 다시 읽음", async () => {
  const { w, s } = await signedInA();
  for (const k of ["storedDown", "authDown"] as const) {
    w[k] = true;
    await s.refresh();
    assert.deepEqual(who(s), A);
    assert.equal(s.get().failed, true);
    assert.equal(sessionStatus(s.get()), "member");
    w[k] = false;
    await s.check();
    assert.equal(s.get().failed, false);
  }
  assert.equal(w.switches, 0);
});

test("처음부터 서버 오류면 비회원이 아니라 재시도, 저장된 로그인이 없으면 비회원", async () => {
  for (const k of ["storedDown", "authDown", "account"] as const) {
    const { w, tab } = setup();
    w.stored = "A";
    if (k === "account") w.accountDown.add("A");
    else w[k] = true;
    const s = tab();
    await s.refresh();
    assert.equal(sessionStatus(s.get()), "failed", k);
  }
  const { w, tab } = setup();
  w.authDown = true; // 비회원은 인증 서버에 묻지 않으니 장애와 상관없음
  const s = tab();
  await s.refresh();
  assert.equal(sessionStatus(s.get()), "guest");
});

test("로그인·로그아웃 반복: 매번 그 사람 것만, 로그아웃하면 아무것도 안 남음", async () => {
  const { w, tab } = setup();
  const s = tab();
  await s.refresh();
  for (const id of ["A", "B", "A", "A", "B"]) {
    w.stored = id;
    await s.identify(id);
    await tick();
    assert.deepEqual(who(s), id === "A" ? A : B);
    w.stored = null;
    const out = s.identify(null);
    assert.deepEqual(who(s), NOBODY);
    await out;
    assert.equal(sessionStatus(s.get()), "guest");
  }
});

test("로그아웃과 겹친 A의 늦은 응답이 A를 되살리지 않음", async () => {
  const { w, s } = await signedInA();
  const hold = gate();
  w.hold.A = hold.wait;
  const late = s.refresh();
  await tick();
  w.stored = null;
  await s.identify(null);
  hold.open();
  await late;
  assert.deepEqual(who(s), NOBODY);
  assert.equal(sessionStatus(s.get()), "guest");
});

test("여러 탭: 다른 탭에서 바뀐 것을 소식 없이도 돌아올 때 알아채고, 그 전에는 저장하지 않음", async () => {
  const { w, tab } = setup();
  w.stored = "A";
  const one = tab(), two = tab();
  await Promise.all([one.refresh(), two.refresh()]);
  w.stored = "B";
  await two.identify("B");
  await assert.rejects(one.patchSettings({ theme: "x" }));
  assert.deepEqual(w.saved, []);
  await one.check();
  await tick();
  assert.deepEqual(who(one), B);
  w.stored = null;
  await one.check();
  assert.deepEqual(who(one), NOBODY);
});

test("다른 탭의 소식이 저장된 로그인보다 먼저 와도 비회원이나 앞사람으로 굳지 않음", async () => {
  const { w, s } = await signedInA();
  // 로그아웃 소식이 먼저: 저장된 값은 아직 A
  const out = s.identify(null);
  setTimeout(() => (w.stored = null), 60);
  await out;
  assert.equal(sessionStatus(s.get()), "guest");
  // 로그인 소식이 먼저: 저장된 값은 아직 없음. 그 사이 다른 새로 고침이 끼어도 같음
  const into = s.identify("B");
  void s.check();
  void s.refresh();
  setTimeout(() => (w.stored = "B"), 60);
  await into;
  await tick();
  assert.deepEqual(who(s), B);
});

test("소식과 저장된 로그인이 끝내 다르면 저장된 쪽을 믿음", async () => {
  const { w, tab } = setup();
  const s = tab();
  await s.refresh();
  w.stored = "A";
  await s.identify("B");
  await tick();
  assert.deepEqual(who(s), A);
});

test("비회원이거나 못 읽은 상태에서 설정 저장은 성공한 척하지 않음", async () => {
  const { tab } = setup();
  const s = tab();
  await s.refresh();
  await assert.rejects(s.patchSettings({ theme: "x" }));
});

test("로그인이 없는 것이 확실한 오류만 로그아웃으로 봄", () => {
  assert.equal(signedOutError({ name: "AuthSessionMissingError", status: 400 }), true);
  assert.equal(signedOutError({ name: "AuthApiError", status: 403 }), true);
  for (const e of [{ name: "AuthRetryableFetchError", status: 0 }, { name: "AuthApiError", status: 500 }, { status: 429 }, { name: "AuthUnknownError" }, null]) assert.equal(signedOutError(e), false);
});
