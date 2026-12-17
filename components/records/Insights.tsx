"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { useSession } from "@/lib/session";
import { loadCategories, type Category } from "@/lib/categories";
import { fullName } from "@/lib/friends";
import { rpc } from "@/lib/supabase/client";
import { loadRecords } from "@/lib/records/store";
import { type RecordsBundle, type Role, roles, type Play } from "@/lib/records/types";
import { counts, summary, eligible, minutes, partners, teams, matchesPeriod } from "@/lib/records/insights";
import { norm, playDateLabel } from "@/lib/records/search";
import { durationLabel, today, weekday, diffDays } from "@/lib/time";
import Button from "@/components/common/Button";
import Sheet from "@/components/common/Sheet";
import Modal from "@/components/common/Modal";
import TextField from "@/components/common/TextField";
import { useToast } from "@/components/common/Toast";
import { useFriends } from "./People";
import { field } from "./Journal";
import RoomButton from "./RoomButton";
import Recap from "./Recap";
import Social, { SOCIAL_SECTIONS } from "./Social";
import { OptionSheet } from "./parts";
import Avatar from "@/components/common/Avatar";
import Chip from "@/components/common/Chip";
import Icon from "@/components/common/Icon";
import MoreMenu from "@/components/common/MoreMenu";
import Checkbox from "@/components/common/Checkbox";
import EmptyState from "@/components/common/EmptyState";

type SortKey = "count" | "works" | "total" | "last" | "first";
const SORTS: { key: SortKey; label: string }[] = [
  { key: "count", label: "횟수순" },
  { key: "works", label: "작품순" },
  { key: "total", label: "시간순" },
  { key: "last", label: "최근순" },
  { key: "first", label: "처음 함께한 순" },
];

export const box = "min-w-0 break-words rounded-2xl border border-line bg-surface p-4 text-sm";
const label = (r?: Role | null) => (r ? roles[r] : "미지정");
const time = (m: number) => (m ? durationLabel(m) : "시간 미입력");
function Bars({ title, rows, percentage = false }: { title: string; rows: [string, number][]; percentage?: boolean }) {
  const total = rows.reduce((s, [, n]) => s + n, 0),
    max = percentage ? total : Math.max(1, ...rows.map((r) => r[1]));
  if (!total) return null;
  return (
    <section className={box}>
      <h3 className="mb-3 font-bold">{title}</h3>
      {rows.map(([key, n]) => (
        <div key={key} className="my-2 flex items-center gap-2 text-caption">
          <span className="w-1/3 break-all">{key}</span>
          <div className="h-2 flex-1 rounded-full bg-fill">
            <div style={{ width: (n / max) * 100 + "%" }} className="h-2 rounded-full bg-navy" />
          </div>
          <span>
            {n}회 {percentage && "· " + Math.round((100 * n) / total) + "%"}
          </span>
        </div>
      ))}
    </section>
  );
}

export default function Insights({ bundle, stats, initial, inbox }: { inbox?:boolean; bundle: RecordsBundle; stats: boolean; initial: string }) {
  const { user } = useSession(),
    { friends } = useFriends(),
    toast = useToast();
  const [year, period] = useState(""),
    [from, start] = useState(""),
    [to, end] = useState(""),
    [auto, include] = useState(true),
    [role, choose] = useState(""),
    [collection, filter] = useState("");
  const [person, focus] = useState(initial),
    [q, search] = useState(""),
    [sort, by] = useState<SortKey>("count"),
    [card, preview] = useState(false),
    [target, link] = useState("");
  const [contactSheet, openContact] = useState<"" | "rename" | "link">(""),
    [newName, rename] = useState(""),
    [busy, wait] = useState(false);
  const [cats, categories] = useState<Category[]>([]);
  const [panel, show] = useState<"" | "filter" | "sort">(""),
    [socialTab, openSocial] = useState(inbox ? 3 : -1);
  useEffect(() => {
    loadCategories().then(categories, () => {});
  }, []);
  const all = eligible(bundle, auto),
    now = today(),
    current = now.slice(0, 4);
  const years = Array.from(new Set([current, ...all.flatMap((p) => (p.date ? [p.date.slice(0, 4)] : []))]))
    .sort()
    .reverse();
  const works = new Map(bundle.works.map((w) => [w.id, w]));
  const base = all.filter((p) => (!role || role === p.role) && (!collection || works.get(p.work_id)?.collection_id === collection));
  const selected = base.filter((p) => matchesPeriod(p, year, from, to)),
    people = partners(selected, user?.id),
    known = partners(all, user?.id);
  const names = new Map(known.map((g) => [g.person.id, g.person.name]));
  for (const f of friends ?? []) names.set(f.id, fullName(f));
  const currentFriend = friends?.find((f) => f.id === person);
  const group = people.find((g) => g.person.id === person);
  const plays = person ? (group?.list ?? []) : selected;
  const s = summary(plays);
  const collections = counts(plays.map((p) => bundle.collections.find((c) => c.id === works.get(p.work_id)?.collection_id)?.name ?? "기타"));
  const top = counts(plays.map((p) => p.work_id))[0],
    gm = people.filter((g) => g.gm).sort((a, b) => b.gm - a.gm)[0];
  const ratings = Array.from(new Set(plays.map((p) => p.work_id))).flatMap((id) => works.get(id)?.rating ?? []);
  const title = (p: Play) => works.get(p.work_id)?.title ?? "";
  const nFilter = (year ? 1 : 0) + (collection ? 1 : 0) + (role ? 1 : 0) + (auto ? 0 : 1);
  const resetFilter = () => {
    period("");
    start("");
    end("");
    filter("");
    choose("");
    include(true);
  };
  const friendOf = (id: string) => friends?.find((f) => f.id === id);
  const face = (id: string, size: number) => <Avatar profile={friendOf(id) ?? { nickname: names.get(id) ?? "?" }} size={size} tone={id.startsWith("local:") ? "fill" : "sky"} />;
  const playedWorks = counts(plays.map((p) => p.work_id));
  const move = (id: string) => {
    focus(id);
    search("");
    link("");
  };
  const sorted = people
    .filter((g) => norm(names.get(g.person.id) ?? "").includes(norm(q)))
    .sort((a, b) => {
      if (sort === "first") return (a.first?.date ?? "z").localeCompare(b.first?.date ?? "z");
      if (sort === "last") return (b.last?.date ?? "").localeCompare(a.last?.date ?? "");
      return sort === "works" ? b.works - a.works : sort === "total" ? b.total - a.total : b.count - a.count;
    });
  const metric: [string, string][] = [
    ["작품", s.works + "개"],
    ["플레이", s.count + "회"],
    ["누적 시간", time(s.total)],
    ["함께한 사람", people.length + "명"],
  ];
  const dateLine = (p?: Play) => (p ? playDateLabel(p) + " · " + title(p) : "날짜 미상");
  const firstDay = plays.find((p) => p.date_precision === "day")?.date;
  const frequent = teams(plays)[0];
  const yearOnly = year && year !== "range";
  const months = counts(plays.flatMap((p) => (p.date && p.date_precision !== "year" ? [p.date.slice(0, 7)] : []))).sort(([a], [b]) =>
    a.localeCompare(b),
  );
  const calendar = new Map(months);
  // 지인(이름만 넣은 사람): 이름 바꾸기 · 가입한 친구(또는 다른 지인)로 한 번에 바꾸기. 모든 회차와 고정 멤버에 적용
  const localName = names.get(person) ?? "지인";
  const linkTargets = [...names].filter(([id]) => id !== person && (id.startsWith("local:") || friends?.some((f) => f.id === id)));
  const changeContact = async () => {
    wait(true);
    try {
      await rpc("records_link_contact", { p_id: person, p_target: target, p_name: names.get(target) });
      await loadRecords({ sync: false, force: true });
      openContact("");
      move(target);
      toast(`${localName}님 기록을 ${names.get(target)}님으로 바꿨어요`);
    } catch {
      toast("바꾸지 못했어요. 다시 시도해 주세요.");
    } finally {
      wait(false);
    }
  };
  const renameContact = async () => {
    wait(true);
    try {
      await rpc("records_rename_contact", { p_id: person, p_name: newName.trim() });
      await loadRecords({ sync: false, force: true });
      openContact("");
      toast("이름을 바꿨어요");
    } catch {
      toast("이름을 바꾸지 못했어요. 다시 시도해 주세요.");
    } finally {
      wait(false);
    }
  };
  const filterRow = (
    <div className="flex items-center gap-1.5">
      <Chip selected={nFilter > 0} onClick={() => show("filter")}>
        <Icon name="filter" size={14} /> {nFilter ? `필터 ${nFilter}` : "필터"}
      </Chip>
      {nFilter > 0 && (
        <button type="button" aria-label="필터 초기화" onClick={resetFilter} className="flex size-9 items-center justify-center text-sub">
          <Icon name="close" size={16} />
        </button>
      )}
      <span className="flex-1" />
      {!stats && !person && (
        <Chip dropdown onClick={() => show("sort")}>
          {SORTS.find((o) => o.key === sort)?.label}
        </Chip>
      )}
      {!stats && !person && <MoreMenu label="함께한 친구 메뉴" items={SOCIAL_SECTIONS.map((name, i) => ({ label: name, onSelect: () => openSocial(i) }))} />}
    </div>
  );
  const sheets = (
    <>
      <Sheet open={panel === "filter"} onClose={() => show("")} title="필터" footer={<Button block onClick={() => show("")}>적용</Button>}>
        <div className="flex flex-col gap-4 pb-2 text-sm">
          <label className="flex flex-col gap-1 font-semibold">
            기간
            <select className={field} value={year} onChange={(e) => period(e.target.value)}>
              <option value="">전체 기간</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}년
                </option>
              ))}
              <option value="range">직접 선택</option>
            </select>
          </label>
          {year === "range" && (
            <div className="flex gap-2">
              {[from, to].map((v, i) => (
                <input
                  className="min-h-11 min-w-0 flex-1 rounded-lg bg-fill px-3 text-sm"
                  key={i}
                  aria-label={i ? "종료일" : "시작일"}
                  type="date"
                  value={v}
                  onChange={(e) => (i ? end : start)(e.target.value)}
                />
              ))}
            </div>
          )}
          {bundle.collections.length > 1 && (
            <label className="flex flex-col gap-1 font-semibold">
              컬렉션
              <select className={field} value={collection} onChange={(e) => filter(e.target.value)}>
                <option value="">전체 컬렉션</option>
                {bundle.collections.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex flex-col gap-1 font-semibold">
            내 역할
            <select className={field} value={role} onChange={(e) => choose(e.target.value)}>
              <option value="">모든 역할</option>
              {Object.entries(roles).map(([r, l]) => (
                <option key={r} value={r}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <Checkbox checked={auto} onChange={() => include(!auto)}>
            확인 전 자동 기록도 포함
          </Checkbox>
        </div>
      </Sheet>
      <OptionSheet open={panel === "sort"} title="정렬" options={SORTS} value={sort} onPick={by} onClose={() => show("")} />
      {!stats && <Social bundle={bundle} tab={socialTab} select={openSocial} />}
    </>
  );
  const stat = (k: string, v: string) => (
    <div key={k} className="min-w-0 flex-1">
      <p className="text-caption text-sub">{k}</p>
      <p className="truncate text-subtitle text-ink">{v}</p>
    </div>
  );
  return (
    <div className="flex flex-col gap-3 pb-8">
      {sheets}
      {person ? (
        <>
          <button className="flex h-9 items-center gap-1 self-start text-sm font-semibold text-sub" onClick={() => move("")}>
            <Icon name="back" size={18} /> 함께한 사람
          </button>
          <div className="flex items-center gap-3">
            {face(person, 52)}
            <div className="min-w-0 flex-1">
              <h2 className="break-all text-title2">{names.get(person) ?? "친구"}</h2>
              <p className="text-caption text-sub">{person.startsWith("local:") ? "이름만 넣은 지인 · 가입하면 친구로 바꿀 수 있어요" : "친구"}</p>
            </div>
            {person.startsWith("local:") && (
              <MoreMenu
                label="지인 메뉴"
                items={[
                  {
                    label: "이름 바꾸기",
                    onSelect: () => {
                      rename(localName);
                      openContact("rename");
                    },
                  },
                  {
                    label: "가입한 친구로 바꾸기",
                    onSelect: () => {
                      link("");
                      openContact("link");
                    },
                  },
                ]}
              />
            )}
          </div>
          {currentFriend && (
            <div className="self-start">
              <RoomButton ids={[person]} />
            </div>
          )}
          <Sheet
            open={contactSheet === "rename"}
            onClose={() => !busy && openContact("")}
            title="지인 이름 바꾸기"
            footer={
              <Button block loading={busy} disabled={!newName.trim() || newName.trim() === localName} onClick={renameContact}>
                저장
              </Button>
            }
          >
            <TextField label="이름" value={newName} maxLength={40} showCount onChange={(e) => rename(e.target.value)} hint="이 사람이 들어간 모든 회차와 고정 멤버에서 바뀌어요" />
          </Sheet>
          <Sheet open={contactSheet === "link" && !target} onClose={() => openContact("")} title={`${localName}님을 누구로 바꿀까요?`}>
            {linkTargets.length ? (
              <ul className="flex flex-col pb-2">
                {linkTargets.map(([id, name]) => (
                  <li key={id}>
                    <button type="button" className="flex min-h-12 w-full items-center gap-2 border-b border-line text-left text-body last:border-0" onClick={() => link(id)}>
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <span className="text-caption text-sub">{id.startsWith("local:") ? "지인 · 합치기" : "친구"}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="pb-4 text-body text-sub">아직 친구가 없어요. {localName}님이 가입하면 먼저 친구 요청을 보내 친구를 맺어 주세요.</p>
            )}
          </Sheet>
          <Modal
            open={contactSheet === "link" && !!target}
            title={`${localName}님 기록을 ${names.get(target) ?? ""}님으로 바꿀까요?`}
            description={`함께한 회차 ${group?.count ?? known.find((g) => g.person.id === person)?.count ?? 0}개와 고정 멤버가 모두 바뀌어요. 제외한 기록에도 적용돼요.`}
            actions={[{ label: busy ? "바꾸는 중…" : "바꾸기", onClick: () => void changeContact() }]}
            onClose={() => !busy && link("")}
          />
          {filterRow}
          {!plays.length ? (
            <EmptyState title="조건에 맞는 기록이 없어요" description="필터를 바꿔 보세요" />
          ) : (
            <>
              <div className="flex gap-3 rounded-xl bg-surface p-4 shadow-[0_0_0_1px_var(--color-line)]">
                {stat("함께한 작품", s.works + "개")}
                {stat("플레이", s.count + "회")}
                {stat("누적 시간", time(s.total))}
              </div>
              <p className="text-caption text-sub">
                처음 {dateLine(s.first)}
                {s.last && s.last !== s.first ? ` · 최근 ${playDateLabel(s.last)}` : ""}
                {firstDay ? ` · 함께한 지 ${diffDays(firstDay, now) + 1}일` : ""}
              </p>
              <section>
                <h3 className="pb-1.5 text-caption font-bold text-sub">함께한 작품</h3>
                <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
                  {playedWorks.map(([id, n]) => {
                    const last = plays.filter((p) => p.work_id === id).sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))[0];
                    const theirRole = last?.people?.find((x) => x.id === person)?.role;
                    return (
                      <li key={id} className="border-b border-line last:border-0">
                        <Link href={"/records/w/" + id} className="flex min-h-14 items-center gap-3 px-3.5 py-2">
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-body font-semibold">{works.get(id)?.title}</span>
                            <span className="block truncate text-caption text-sub">
                              {[last ? playDateLabel(last) : null, n > 1 ? n + "회" : null, theirRole ? "상대 " + roles[theirRole] : null].filter(Boolean).join(" · ")}
                            </span>
                          </span>
                          <Icon name="forward" size={18} className="text-faint" />
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
              {collections.length > 1 && <Bars title="컬렉션" rows={collections} percentage />}
            </>
          )}
        </>
      ) : stats ? (
        <>
          {filterRow}
          {!plays.length ? (
            <EmptyState title="조건에 맞는 기록이 없어요" description="필터를 바꾸거나 기록을 더 쌓아 보세요" />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-2 rounded-2xl bg-navy p-4 text-white sm:grid-cols-4">
                {metric.map(([k, v]) => (
                  <div key={k} className="p-1">
                    <p className="text-caption">{k}</p>
                    <b className="text-lg text-lime">{v}</b>
                  </div>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-sub">
                <p>입력한 시간만 합산해요. 월별 그래프에는 월을 아는 기록만 표시해요.</p>
                <Button
                  size="sm"
                  variant="soft"
                  onClick={() => {
                    if (!yearOnly) period(current);
                    preview(true);
                  }}
                >
                  {yearOnly ? year : current}년 결산 카드
                </Button>
              </div>
              <div className="grid items-start gap-3 md:grid-cols-2">
                <Bars
                  title="월별 플레이"
                  rows={
                    yearOnly
                      ? Array.from({ length: 12 }, (_, i) => [i + 1 + "월", calendar.get(year + "-" + String(i + 1).padStart(2, "0")) ?? 0])
                      : months
                  }
                />
                <section className={box}>
                  <h3 className="mb-3 font-bold">플레이 습관</h3>
                  {[
                    [
                      "올해 · 이번 달",
                      base.filter((p) => p.date?.startsWith(current)).length +
                        "회 · " +
                        base.filter((p) => p.date_precision !== "year" && p.date?.startsWith(now.slice(0, 7))).length +
                        "회",
                    ],
                    ["평균 시간", time(s.average)],
                    [
                      "자주 한 요일",
                      counts(
                        plays.flatMap((p) => (p.date && p.date_precision === "day" ? ["일월화수목금토"[weekday(p.date)] + "요일"] : [])),
                      )[0]?.[0],
                    ],
                    ["시작 시간대", counts(plays.flatMap((p) => (p.start_min != null ? [Math.floor(p.start_min / 60) + "시대"] : [])))[0]?.[0]],
                    ["가장 긴 회차", s.longest && title(s.longest) + " · " + time(minutes(s.longest))],
                    ["최다 플레이", top && works.get(top[0])?.title + " · " + top[1] + "회"],
                    ["첫 기록", dateLine(s.first)],
                    ["평균 별점", ratings.length ? "★ " + (ratings.reduce((a, b) => a + b, 0) / ratings.length).toFixed(1) : null],
                  ].map(([k, v]) => (
                    <p key={k} className="my-2 flex gap-3">
                      <span className="shrink-0 text-sub">{k}</span>
                      <strong className="ml-auto break-all text-right">{v ?? "—"}</strong>
                    </p>
                  ))}
                </section>
                <Bars title="컬렉션" rows={collections} percentage />
                <Bars title="내 역할" rows={counts(plays.map((p) => label(p.role)))} />
                <Bars
                  title="카테고리"
                  rows={counts(
                    plays.map((p) =>
                      p.source_type === "event" || p.source_type === "meeting"
                        ? (cats.find((c) => c.id === p.src_category)?.name ?? (p.src_category ? "삭제됨" : "기본"))
                        : "직접 추가 · 공유",
                    ),
                  )}
                  percentage
                />
                <section className={box}>
                  <h3 className="mb-2 font-bold">자주 함께한 사람</h3>
                  {people.slice(0, 3).map((g) => (
                    <p className="mb-2 break-all" key={g.person.id}>
                      {names.get(g.person.id)} · {g.count}회
                    </p>
                  ))}
                  {gm && (
                    <p>
                      최다 GM · {names.get(gm.person.id)} ({gm.gm}회)
                    </p>
                  )}
                  <p className="mt-2">올해 처음 기록한 사람 · {partners(base).filter((g) => g.first?.date?.startsWith(current)).length}명</p>
                  {frequent && (
                    <p className="mt-2 break-all">
                      자주 만난 조합 ·{" "}
                      {frequent[0]
                        .split(",")
                        .map((id) => names.get(id))
                        .join(", ")}{" "}
                      ({frequent[1]}회)
                    </p>
                  )}
                </section>
              </div>
              {card && yearOnly && (
                <Recap
                  year={year}
                  items={[...metric, ["대표 컬렉션", collections[0]?.[0] ?? "—"], ["최다 동행", (people[0]?.count ?? 0) + "회"]]}
                  mate={
                    people[0]
                      ? (() => {
                          const f = friends?.find((x) => x.id === people[0].person.id);
                          // 친구는 닉네임(태그 없이)·프로필 사진, 지인은 이름만
                          return { name: f?.nickname ?? people[0].person.name.split("#")[0], avatar: f?.avatar_url ?? null };
                        })()
                      : undefined
                  }
                  close={() => preview(false)}
                />
              )}
            </>
          )}
        </>
      ) : (
        <>
          <label className="flex h-11 items-center gap-2 rounded-full bg-fill px-3.5 text-sub">
            <Icon name="search" size={18} />
            <input className="min-w-0 flex-1 bg-transparent text-body text-ink outline-none placeholder:text-faint" aria-label="이름 검색" placeholder="이름 검색" value={q} onChange={(e) => search(e.target.value)} />
          </label>
          {filterRow}
          {!people.length ? (
            <EmptyState title="아직 함께한 사람이 없어요" description="기록의 회차에서 함께한 친구나 지인을 넣으면 여기에 모여요" />
          ) : (
            <section>
              <h3 className="pb-1.5 text-caption font-bold text-sub">함께한 사람 {people.length}명 · 나만 볼 수 있어요</h3>
              {!sorted.length ? (
                <p className="py-6 text-center text-sm text-sub">“{q}”에 맞는 사람이 없어요</p>
              ) : (
                <ul className="overflow-hidden rounded-xl bg-surface shadow-[0_0_0_1px_var(--color-line)]">
                  {sorted.map((g) => (
                    <li key={g.person.id} className="border-b border-line last:border-0">
                      <button type="button" onClick={() => move(g.person.id)} className="flex min-h-16 w-full items-center gap-3 px-3.5 py-2 text-left">
                        {face(g.person.id, 40)}
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="truncate text-body font-semibold">{names.get(g.person.id)}</span>
                            {g.person.id.startsWith("local:") && <span className="shrink-0 rounded-xs bg-fill px-1.5 text-caption text-gray-text">지인</span>}
                          </span>
                          <span className="block truncate text-caption text-sub">
                            {[g.count + "회", g.works + "개 작품", g.total ? durationLabel(g.total) : null, g.last ? "최근 " + playDateLabel(g.last) : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                        <Icon name="forward" size={18} className="text-faint" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}
