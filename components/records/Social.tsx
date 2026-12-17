"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { rpc } from "@/lib/supabase/client";
import { fullName } from "@/lib/friends";
import type { Profile } from "@/lib/room";
import { requests, respond, getGroups, saveGroup, type Group, type Inbox, type Requests } from "@/lib/records/social";
import type { RecordsBundle } from "@/lib/records/types";
import { eligible, summary, teams } from "@/lib/records/insights";
import { playDateLabel, similar } from "@/lib/records/search";
import { loadRecords } from "@/lib/records/store";
import { durationLabel } from "@/lib/time";
import { useToast } from "@/components/common/Toast";
import Sheet from "@/components/common/Sheet";
import Button from "@/components/common/Button";
import Checkbox from "@/components/common/Checkbox";
import Modal from "@/components/common/Modal";
import { People, useFriends } from "./People";
import { field } from "./Journal";
import { timeLabel } from "./PlaySheet";
import RoomButton from "./RoomButton";

const box = "min-w-0 space-y-3 break-all rounded-xl border border-line bg-surface p-3 text-sm";
/** 서버가 보내는 영어 오류 코드를 사용자 문구로 */
const ERRORS: [string, string][] = [
  ["too frequent", "같은 요청은 하루 뒤에 다시 보낼 수 있어요."],
  ["duplicate key", "이미 사용한 그룹 이름이에요."],
  ["friend required", "지금 친구인 사람에게만 보낼 수 있어요."],
  ["preview changed", "기록이 바뀌었어요. 다시 골라 보내 주세요."],
  ["answer required", "답을 골라 주세요."],
  ["invalid request", "보낼 내용을 다시 확인해 주세요."],
  ["request closed", "이미 끝난 요청이에요."],
  ["already handled", "이미 처리한 요청이에요."],
];
const errorText = (message: string) =>
  ERRORS.find(([code]) => message.includes(code))?.[1] ?? "처리하지 못했어요. 친구와 기록 상태를 다시 확인해 주세요.";

export const SOCIAL_SECTIONS = ["고정 멤버", "기록 보내기", "작품 비교", "요청함"] as const;
const sections = SOCIAL_SECTIONS;
/** job이 글자를 돌려주면 그 글자로 알림 (여러 작품 비교에서 일부만 보냈을 때) */
type Run = (job: () => Promise<unknown>, message: string) => Promise<void>;
type Data = { bundle: RecordsBundle; groups: Group[]; friends: Profile[]; run: Run };
/** 함께한 친구의 고정 멤버 · 기록 보내기 · 작품 비교 · 요청함. 여는 버튼은 부모(⋯ 메뉴)가 두고, 여기서는 받은 요청 알림 띠만 보여 줌 */
export default function Social({ bundle, tab, select }: { bundle: RecordsBundle; tab: number; select: (i: number) => void }) {
  const [data, load] = useState<{ groups: Group[]; mail: Requests }>(),
    [failed, fail] = useState(false),
    [busy, wait] = useState(false),
    [version, retry] = useState(0);
  const { friends, failed: friendError } = useFriends(),
    toast = useToast();
  useEffect(() => {
    let live = true;
    Promise.all([getGroups(), requests()]).then(
      ([groups, mail]) => {
        if (live) load({ groups, mail });
      },
      () => {
        if (live) fail(true);
      },
    );
    return () => {
      live = false;
    };
  }, [version]);
  const refresh = () => {
    fail(false);
    load(undefined);
    retry((v) => v + 1);
  };
  const run: Run = async (job, message) => {
    if (busy) return;
    wait(true);
    try {
      const result = await job();
      toast(typeof result === "string" ? result : message);
      refresh();
    } catch (err) {
      toast(errorText((err as Error).message ?? ""));
    } finally {
      wait(false);
    }
  };
  const count = data?.mail.incoming.filter((m) => m.answer === null).length;
  const props = { bundle, friends: friends ?? [], groups: data?.groups ?? [], run };
  return (
    <>
      {!!count && (
        <button type="button" onClick={() => select(3)} className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-lime px-3.5 text-left text-sm">
          <span className="flex-1 font-semibold text-ink">받은 기록 요청 {count}개</span>
          <span className="text-caption font-bold text-navy">확인하기</span>
        </button>
      )}
      {tab >= 0 && (
        <Sheet open title={sections[tab]} onClose={() => !busy && select(-1)}>
          {friendError || failed ? (
            <p>
              이 기능을 불러오지 못했어요.{" "}
              <button className="underline" onClick={() => (friendError ? location.reload() : refresh())}>
                다시 시도
              </button>
            </p>
          ) : !data || !friends ? (
            <p>불러오는 중…</p>
          ) : (
            <fieldset className="min-w-0 space-y-4 pb-2 text-sm" disabled={busy}>
              {tab === 0 ? (
                <Groups {...props} />
              ) : tab === 3 ? (
                <Mailbox {...props} mail={data.mail} refresh={refresh} />
              ) : (
                <Send {...props} compare={tab === 2} />
              )}
            </fieldset>
          )}
        </Sheet>
      )}
    </>
  );
}
function Groups({ bundle, friends, groups, run }: Data) {
  const [draft, edit] = useState<Group | null>(null);
  const [askDelete, setAskDelete] = useState<Group | null>(null);
  const plays = eligible(bundle);
  const recommended = teams(plays)
    .filter(
      ([ids, n]) =>
        n >= 2 &&
        !groups.some(
          (g) =>
            g.people
              .map((x) => x.id)
              .sort()
              .join(",") === ids,
        ),
    )
    .slice(0, 3);
  const present = (id: string) => friends.some((f) => f.id === id);
  const name = (id: string, fallback: string) => {
    const f = friends.find((f) => f.id === id);
    return f ? fullName(f) : fallback;
  };
  if (draft)
    return (
      <div className="space-y-3">
        <label>
          그룹 이름
          <input
            className={field}
            maxLength={30}
            value={draft.name}
            onChange={(e) => edit({ ...draft, name: e.target.value })}
            placeholder="금요일 머미팟"
          />
        </label>
        <People editingGroup people={draft.people} set={(people) => edit({ ...draft, people })} />
        <div className="flex gap-2">
          <Button variant="ghost" onClick={() => edit(null)}>
            취소
          </Button>
          <Button
            block
            disabled={!draft.name.trim() || !draft.people.length || draft.people.length > 30}
            onClick={() => run(() => saveGroup({ ...draft, name: draft.name.trim() }), "고정 멤버를 저장했어요")}
          >
            저장 · {draft.people.length}/30
          </Button>
        </div>
      </div>
    );
  return (
    <>
      <p className="text-sub">나만 볼 수 있어요. 그룹을 저장해도 초대가 가지 않아요. 모임에 부를 때는 현재 친구만 선택돼요.</p>
      <Button block onClick={() => edit({ name: "", people: [] })}>
        그룹 만들기
      </Button>
      {recommended.map(([ids, n]) => {
        const people = ids
          .split(",")
          .map((id) => plays.flatMap((p) => p.people ?? []).find((x) => x.id === id)!)
          .filter((x) => x.id.startsWith("local:") || present(x.id));
        return (
          people.length > 1 && (
            <button key={ids} className={box + " w-full text-left"} onClick={() => edit({ name: "", people })}>
              추천 · {n}회 함께한 조합 ＋<br />
              {people.map((x) => name(x.id, x.name)).join(", ")}
            </button>
          )
        );
      })}
      {groups.map((g) => {
        const ids = g.people.map((x) => x.id),
          list = plays.filter((p) => ids.every((id) => p.people?.some((x) => x.id === id))),
          s = summary(list);
        return (
          <article className={box} key={g.id}>
            <b className="text-base">
              {g.name} · 나 포함 {ids.length + 1}명
            </b>
            <p>{g.people.map((x) => name(x.id, x.name)).join(", ")}</p>
            <details>
              <summary className="cursor-pointer font-bold text-navy">
                기록 보기 · 작품 {s.works}개 · {s.count}회 · {durationLabel(s.total)}
              </summary>
              {!list.length && <p className="mt-2 text-sub">모두 태그한 회차가 여기에 모여요.</p>}
              {list.map((p) => (
                <Link className="block py-2" key={p.id} href={"/records/w/" + p.work_id}>
                  {bundle.works.find((w) => w.id === p.work_id)?.title} · {playDateLabel(p)}
                </Link>
              ))}
            </details>
            <div className="flex flex-wrap gap-2">
              {ids.some(present) && <RoomButton ids={ids.filter(present)} />}
              <Button variant="outline" size="sm" onClick={() => edit(g)}>
                수정
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAskDelete(g)}
              >
                삭제
              </Button>
            </div>
          </article>
        );
      })}
      <Modal
        open={!!askDelete}
        title="고정 멤버를 삭제할까요?"
        description="그룹만 지워지고 기존 기록은 그대로예요."
        actions={[{ label: "삭제", danger: true, onClick: () => { const g = askDelete; setAskDelete(null); if (g) run(() => saveGroup(g, true), "그룹을 지웠어요"); } }]}
        onClose={() => setAskDelete(null)}
      />
    </>
  );
}
function Send({ compare, bundle, friends, groups, run }: Data & { compare: boolean }) {
  const [ids, pick] = useState<string[]>([]),
    [id, play] = useState(""),
    [rows, setRows] = useState<{ title: string; answer: string }[]>([{ title: "", answer: "" }]),
    [q, query] = useState("");
  const list = eligible(bundle).reverse(),
    chosen = list.find((p) => p.id === id),
    works = new Map(bundle.works.map((w) => [w.id, w.title]));
  // L-14: 후보 작품 최대 10개를 한 번에. 작품마다 요청 하나(답·결과는 작품별)
  const titles = rows.map((r) => ({ ...r, title: r.title.trim() })).filter((r) => r.title);
  const target = compare ? titles.map((r) => r.title).join(", ") : chosen && works.get(chosen.work_id);
  const ready = compare ? titles.length > 0 && titles.every((r) => r.answer) && new Set(titles.map((r) => r.title.toLowerCase())).size === titles.length : !!target;
  const edit = (i: number, patch: Partial<{ title: string; answer: string }>) =>
    setRows(rows.map((r, j) => {
      if (j !== i) return r;
      const next = { ...r, ...patch };
      // 내 기록에 비슷한 작품이 있으면 "경험 있음"을 먼저 골라 둠 (본인이 확인)
      if (patch.title !== undefined) next.answer = [...works.values()].some((t) => similar(t, patch.title!)) ? "seen" : "";
      return next;
    }));
  const recipients = friends.filter((f) => ids.includes(f.id)).map((f) => fullName(f));
  const when = chosen ? [playDateLabel(chosen), timeLabel(chosen)].filter(Boolean).join(" · ") : "";
  const send = () =>
    compare
      ? run(async () => {
          const failed: string[] = [];
          let first: unknown = null;
          for (const r of titles) {
            try {
              await rpc("records_send", { p_kind: "compare", p_ids: ids, p_play: null, p_title: r.title, p_answer: r.answer, p_preview: null });
            } catch (e) {
              failed.push(r.title);
              first ??= e;
            }
          }
          if (failed.length === titles.length) throw first;
          return failed.length ? `${titles.length - failed.length}개를 보냈어요. 보내지 못한 작품: ${failed.join(", ")}` : undefined;
        }, "요청함에서 확인할 수 있어요.")
      : run(
          async () => {
            // records_send는 요청 id(uuid)를 돌려줌. 토스트에 나오지 않게 버림
            await rpc("records_send", {
              p_kind: "share",
              p_ids: ids,
              p_play: chosen?.id ?? null,
              p_title: target,
              p_answer: null,
              p_preview: chosen ? [chosen.date, chosen.date_precision, chosen.start_min, chosen.end_min] : null,
            });
          },
          "요청함에서 확인할 수 있어요.",
        );
  if (!friends.length) return <p>친구를 추가한 뒤 이용해 주세요.</p>;
  return (
    <>
      {compare ? (
        <>
          <p className="text-sub">후보 작품을 최대 10개까지 한 번에 물어볼 수 있어요. 동명 작품은 판본도 적어 주세요. GM이나 스포일러 경험도 ‘경험 있음’으로 답해요.</p>
          {rows.map((r, i) => (
            <div key={i} className="flex flex-col gap-1.5 rounded-lg border border-line p-2">
              <div className="flex items-center gap-1">
                <input
                  className={field + " mt-0 min-w-0 flex-1"}
                  list="my-titles"
                  maxLength={60}
                  aria-label={`비교할 작품 ${i + 1}`}
                  value={r.title}
                  onChange={(e) => edit(i, { title: e.target.value })}
                  placeholder="작품 이름과 판본"
                />
                {rows.length > 1 && (
                  <button aria-label={`작품 ${i + 1} 빼기`} className="size-10 shrink-0 text-sub" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                    ×
                  </button>
                )}
              </div>
              <select className={field + " mt-0"} aria-label={`작품 ${i + 1} 내 경험`} value={r.answer} onChange={(e) => edit(i, { answer: e.target.value })}>
                <option value="">내 경험 선택</option>
                <option value="new">미플레이</option>
                <option value="seen">경험 있음</option>
              </select>
            </div>
          ))}
          <datalist id="my-titles">
            {Array.from(new Set(works.values())).map((t) => (
              <option key={t} value={t} />
            ))}
          </datalist>
          {rows.length < 10 && (
            <Button variant="outline" size="sm" onClick={() => setRows([...rows, { title: "", answer: "" }])}>
              + 작품 추가
            </Button>
          )}
        </>
      ) : (
        <label>
          보낼 회차
          <select className={field} value={id} onChange={(e) => play(e.target.value)}>
            <option value="">작품과 날짜를 선택해 주세요</option>
            {list.map((p) => (
              <option key={p.id} value={p.id}>
                {works.get(p.work_id)} · {playDateLabel(p)} {timeLabel(p)}
              </option>
            ))}
          </select>
        </label>
      )}
      {groups.length > 0 && (
        <select
          className={field}
          aria-label="그룹 선택"
          value=""
          onChange={(e) => {
            const g = groups.find((x) => x.id === e.target.value);
            pick(friends.filter((f) => g?.people.some((x) => x.id === f.id)).map((f) => f.id));
          }}
        >
          <option value="">고정 멤버에서 친구 선택</option>
          {groups.map((g) => (
            <option value={g.id} key={g.id}>
              {g.name}
            </option>
          ))}
        </select>
      )}
      <div>
        <input className={field} placeholder="친구 검색" value={q} onChange={(e) => query(e.target.value)} />
        <div className="max-h-44 overflow-y-auto">
          {friends
            .filter((f) => fullName(f).toLowerCase().includes(q.trim().toLowerCase()))
            .map((f) => (
              <Checkbox
                key={f.id}
                checked={ids.includes(f.id)}
                onChange={(e) => pick(e.target.checked ? [...ids, f.id] : ids.filter((i) => i !== f.id))}
              >
                {fullName(f)}
              </Checkbox>
            ))}
        </div>
      </div>
      <div className={box}>
        <b>미리보기 · {ids.length}명</b>
        <p>{recipients.join(", ") || "친구를 선택해 주세요."}</p>
        <p>
          {target} {when}
        </p>
        <p className="text-caption text-sub">
          {compare
            ? "친구에게 작품명과 참여 인원이 보여요. 모두 답하면 내 답을 포함한 합계만 확인할 수 있어요." + (ids.length === 1 ? " 친구가 한 명이면 합계로 서로의 답을 알 수 있어요." : "")
            : "친구에게 작품명과 입력된 날짜·시간만 보내요. 친구가 수락하면 개인 기록에 사본이 생겨요."}
        </p>
      </div>
      <Button block disabled={!ids.length || ids.length > 30 || !ready} onClick={send}>
        {compare ? `경험 비교 요청 보내기${titles.length > 1 ? ` (${titles.length}개)` : ""}` : "기록 보내기"}
      </Button>
    </>
  );
}
function Mailbox({ mail, refresh, ...props }: Data & { mail: Requests; refresh: () => void }) {
  const [only, filter] = useState(false);
  const [askClose, setAskClose] = useState<string | null>(null);
  const sent = mail.outgoing.filter((m) => !only || (!m.closed && m.kind === "compare" && m.experienced === 0));
  return (
    <>
      <div className="flex items-center justify-between">
        <b>받은 요청</b>
        <Button size="sm" variant="ghost" onClick={refresh}>
          새로고침
        </Button>
      </div>
      {!mail.incoming.length && <p className="text-sub">받은 요청이 없어요.</p>}
      {mail.incoming.map((m) => (
        <Receive key={m.id} {...props} item={m} />
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <b>보낸 요청</b>
        <Checkbox checked={only} onChange={() => filter(!only)}>
          전원 미플레이만
        </Checkbox>
      </div>
      {!sent.length && <p className="text-sub">표시할 요청이 없어요.</p>}
      {sent.map((m) => (
        <article className={box} key={m.id}>
          <b>
            {m.title} · {m.kind === "share" ? "기록 공유" : "작품 비교"}
          </b>
          <p className="text-caption text-sub">
            {m.created.slice(0, 10)} · 친구 {m.ids.length}명{m.dropped > 0 ? ` (${m.dropped}명 빠짐)` : ""}
          </p>
          {m.closed ? (
            <p>{m.kind === "compare" && m.dropped > 0 ? "친구 관계가 바뀐 사람이 있어 종료됐어요" : "종료됨"}</p>
          ) : (
            <>
              <p>
                {m.kind === "share"
                  ? m.accepted + "명 수락"
                  : m.experienced === null
                    ? "전체 응답 대기 중"
                    : m.experienced === 0
                      ? "전원 미플레이 확인"
                      : m.total + "명 중 " + m.experienced + "명 경험 있음"}
              </p>
              <div className="flex flex-wrap gap-2">
                {m.experienced === 0 && <RoomButton ids={m.ids} game={m.title} />}
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setAskClose(m.id)}
                >
                  요청 종료
                </Button>
              </div>
            </>
          )}
        </article>
      ))}
      <Modal
        open={!!askClose}
        title="요청을 종료할까요?"
        description="수락한 기록은 그대로 남아요."
        actions={[{ label: "종료", danger: true, onClick: () => { const id = askClose; setAskClose(null); if (id) props.run(async () => { await respond(id, "close"); }, "요청을 종료했어요"); } }]}
        onClose={() => setAskClose(null)}
      />
    </>
  );
}
function Receive({ item: m, bundle, friends, run }: Data & { item: Inbox }) {
  const [collection, pick] = useState(""),
    [work, select] = useState("");
  const candidates = bundle.works.filter((w) => similar(w.title, m.title)),
    matches = candidates.filter((w) => w.collection_id === collection);
  const accept = () =>
    run(async () => {
      await respond(m.id, "accepted", collection, work);
      await loadRecords({ force: true, sync: false });
    }, "내 기록에 추가했어요");
  const act = (action: string) =>
    run(async () => {
      await respond(m.id, action);
    }, "요청을 처리했어요");
  const answered = m.answer === "new" || m.answer === "seen";
  return (
    <article className={box}>
      <p className="text-caption text-sub">
        {fullName(friends.find((f) => f.id === m.owner_id))} · {m.kind === "share" ? "기록 공유" : "작품 비교"}
      </p>
      <h3 className="font-bold">{m.title}</h3>
      {m.kind === "share" ? (
        <>
          <p>
            {playDateLabel(m)} {timeLabel(m)}
          </p>
          {m.answer === "accepted" ? (
            <p>수락한 기록이에요.</p>
          ) : (
            <>
              {candidates.length > 0 && <p className="text-navy">비슷한 작품이 {candidates.length}개 있어요. 같은 회차인지 확인해 주세요.</p>}
              <select
                aria-label="저장할 컬렉션"
                className={field}
                value={collection}
                onChange={(e) => {
                  pick(e.target.value);
                  select("");
                }}
              >
                <option value="">저장할 컬렉션 선택</option>
                {bundle.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {candidates.some((w) => w.collection_id === c.id) ? " · 비슷한 작품 있음" : ""}
                  </option>
                ))}
              </select>
              {matches.length > 0 && (
                <select aria-label="기존 작품" className={field} value={work} onChange={(e) => select(e.target.value)}>
                  <option value="">새 작품으로 저장</option>
                  {matches.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.title} · {bundle.plays.find((p) => p.work_id === w.id)?.date ?? "날짜 미상"}에 회차 추가
                    </option>
                  ))}
                </select>
              )}
              <Button disabled={!collection} block onClick={accept}>
                수락하고 저장
              </Button>
            </>
          )}
        </>
      ) : (
        <>
          <p>
            나 포함 {m.total}명 · 모두 답하면 요청자에게 경험자 수만 보여요. 소수 그룹에서는 내 답을 짐작할 수 있어요. GM과 스포일러 경험도
            포함해 주세요.
          </p>
          {answered ? (
            <div className="flex flex-wrap items-center gap-2">
              내 답 · {m.answer === "new" ? "미플레이" : "경험 있음"}
              <Button size="sm" variant="outline" onClick={() => act("withdrawn")}>
                동의 철회
              </Button>
            </div>
          ) : (
            <>
              {m.answer === "withdrawn" && <p>동의를 철회했어요.</p>}
              <div className="flex flex-wrap gap-2">
                <Button size="sm" onClick={() => act("new")}>
                  동의 · 미플레이
                </Button>
                <Button size="sm" variant="soft" onClick={() => act("seen")}>
                  동의 · 경험 있음
                </Button>
              </div>
            </>
          )}
        </>
      )}
      {!answered && m.answer !== "accepted" && (
        <Button size="sm" variant="ghost" onClick={() => act("declined")}>
          거절하고 숨기기
        </Button>
      )}
    </article>
  );
}
