"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Button from "@/components/common/Button";
import Chip from "@/components/common/Chip";
import EmptyState from "@/components/common/EmptyState";
import Icon from "@/components/common/Icon";
import HelpButton from "@/components/help/HelpButton";
import Modal from "@/components/common/Modal";
import MoreMenu from "@/components/common/MoreMenu";
import Skeleton from "@/components/common/Skeleton";
import { useToast } from "@/components/common/Toast";
import { deleteAllRecords } from "@/lib/records/api";
import { removeAllCovers } from "@/lib/records/cover";
import { EMPTY_FILTER, SORTS, buildViews, filterCount, searchViews, type RecordFilter, type RecordSort } from "@/lib/records/search";
import { clearRecords, loadRecords, useRecords } from "@/lib/records/store";
import { useIsPC } from "@/lib/useMedia";
import { useSession } from "@/lib/session";
import Insights from "./Insights";
import CollectionSheet from "./CollectionSheet";
import ExcludedList from "./ExcludedList";
import FilterSheet from "./FilterSheet";
import ManualRecordSheet from "./ManualRecordSheet";
import RecordsOnboarding, { syncMessage } from "./RecordsOnboarding";
import UpcomingList from "./UpcomingList";
import { WorkCard, WorkRows } from "./WorkCard";
import WorkDetail from "./WorkDetail";
import { OptionSheet } from "./parts";

type Status = "done" | "upcoming" | "ongoing";
type Prefs = { view: "card" | "list"; sort: RecordSort; status: Status };
const PREFS_KEY = "moa:records:view";
const DEFAULT_PREFS: Prefs = { view: "card", sort: "recent", status: "done" };

function readPrefs(): Prefs {
  try {
    return { ...DEFAULT_PREFS, ...(JSON.parse(localStorage.getItem(PREFS_KEY) ?? "{}") as Partial<Prefs>) };
  } catch {
    return DEFAULT_PREFS;
  }
}

/** L-02 나의 기록 (컬렉션). 기록을 안 켠 사람에게는 L-00 안내 */
export default function RecordsView() {
  const { settings } = useSession();
  const [onboard, setOnboard] = useState(false);
  if (!settings?.records_enabled)
    return (
      <div className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 md:px-6">
        <div className="flex items-center justify-between pt-2 md:pt-6">
          <h1 className="text-title1">나의 기록</h1>
          <HelpButton id="record" />
        </div>
        <EmptyState
          title="나만의 기록을 모아보세요"
          description="카테고리를 연결하면 끝난 일정이 작품별로 모여요"
          action={<Button onClick={() => setOnboard(true)}>{settings?.records_paused_at ? "기록 다시 켜기" : "기록 시작하기"}</Button>}
        />
        {onboard && <RecordsOnboarding onClose={() => setOnboard(false)} />}
      </div>
    );
  return <Records />;
}

function Records() {
  const router = useRouter();
  const toast = useToast();
  const pc = useIsPC();
  const { refresh, profile } = useSession();
  const { bundle, status: loadState } = useRecords();
  const [prefs, setPrefs] = useState<Prefs>(DEFAULT_PREFS);
  const [filter, setFilter] = useState<RecordFilter>(EMPTY_FILTER);
  const [q, setQ] = useState("");
  const [searching, setSearching] = useState(false);
  const [sheet, setSheet] = useState<"sort" | "status" | "filter" | "collections" | "add" | "excluded" | null>(null);
  const [askDelete, setAskDelete] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setPrefs(readPrefs()), 0);
    // 기록 탭을 열 때마다 수집 (서버가 1분 안이면 건너뜀)
    loadRecords().then(
      (r) => {
        const m = syncMessage(r);
        if (m) toast(m);
      },
      () => {},
    );
    return () => clearTimeout(t);
  }, [toast]);

  const savePrefs = (p: Partial<Prefs>) =>
    setPrefs((cur) => {
      const next = { ...cur, ...p };
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
      return next;
    });

  const views = useMemo(() => (bundle ? buildViews(bundle) : []), [bundle]);
  const hits = useMemo(() => searchViews(views, searching ? q : "", filter, prefs.sort), [views, q, searching, filter, prefs.sort]);
  const collections = bundle?.collections ?? [];
  const linked = (bundle?.links.length ?? 0) > 0 || collections.some((c) => c.link_default);
  const nFilter = filterCount(filter);
  const open = (id: string) => (pc ? setSelected(id) : router.push(`/records/w/${id}`));

  const statusLabel = prefs.status === "done" ? `플레이 완료 ${hits.length}개` : prefs.status === "upcoming" ? "예정" : "진행 중";

  const [tab, setTab] = useState("컬렉션");
  const [inbox, setInbox] = useState(false);
  const [friend, setFriend] = useState("");
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const id = params.get("friend");
    const mail = params.get("inbox")==="1";
    if (!id && !mail) return;
    const timer = setTimeout(() => { setTab("함께한 친구"); setFriend(id ?? ""); setInbox(mail); }, 0);
    return () => clearTimeout(timer);
  }, []);
  const tabs = (
    <nav className="flex border-b border-line" aria-label="기록 보기">
      {["컬렉션", "함께한 친구", "통계"].map(name => (
        <button key={name} aria-pressed={name === tab}
          className={"h-11 flex-1 text-sm font-semibold " + (tab === name ? "border-b-2 border-navy text-navy" : "text-sub")}
          onClick={() => { setInbox(false); setFriend(""); setSelected(null); setTab(name); }}>
          {name}
        </button>
      ))}
    </nav>
  );
  if (bundle && tab !== "컬렉션") return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-3 px-4 md:px-6">
      <h1 className="pt-2 text-title1 md:pt-6">나의 기록</h1>
      {tabs}
      <Insights key={tab} bundle={bundle} stats={tab==="통계"} initial={friend} inbox={inbox}/>
    </div>
  );

  const header = (
    <div className="flex items-center gap-1 pt-1 md:pt-5">
      <h1 className="min-w-0 flex-1 text-title1">나의 기록</h1>
      <button type="button" aria-label="검색" onClick={() => setSearching((v) => !v)} className={`flex size-11 items-center justify-center rounded-lg ${searching ? "bg-navy text-white" : "text-navy"}`}>
        <Icon name="search" size={22} />
      </button>
      <button type="button" aria-label="기록 직접 추가" onClick={() => setSheet("add")} className="flex size-11 items-center justify-center text-navy">
        <Icon name="plus" size={24} />
      </button>
      <MoreMenu
        plain
        label="기록 메뉴"
        items={[
          { label: "컬렉션 관리", onSelect: () => setSheet("collections") },
          { label: "제외한 기록", onSelect: () => setSheet("excluded") },
          { label: "기록 도움말", onSelect: () => router.push("/help#record") },
          { label: "기록 전체 삭제", danger: true, onSelect: () => setAskDelete(true) },
        ]}
      />
    </div>
  );

  let body: React.ReactNode;
  if (loadState !== "ok" && !bundle) {
    body =
      loadState === "error" ? (
        <EmptyState
          title="기록을 불러오지 못했어요"
          description="연결을 확인하고 다시 시도해 주세요"
          action={<Button onClick={() => void loadRecords({ force: true }).catch(() => toast("다시 불러오지 못했어요"))}>다시 시도</Button>}
        />
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-busy="true">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-xl bg-surface p-2">
              <Skeleton className="aspect-[4/3] w-full rounded-md" />
              <Skeleton className="h-3 w-4/5" />
              <Skeleton className="h-2.5 w-2/5" />
            </div>
          ))}
        </div>
      );
  } else if (prefs.status !== "done") {
    body = bundle && <UpcomingList bundle={bundle} ongoing={prefs.status === "ongoing"} collection={filter.collection} />;
  } else if (!views.length) {
    body = linked ? (
      <EmptyState
        title="첫 번째 기록을 모아보세요"
        description="연결한 카테고리의 일정이 끝나면 여기에 쌓여요"
        action={<Button onClick={() => setSheet("add")}>직접 추가</Button>}
      />
    ) : (
      <EmptyState title="연결된 카테고리가 없어요" description="카테고리를 연결하면 지난 일정이 기록으로 모여요" action={<Button onClick={() => setSheet("collections")}>카테고리 연결하기</Button>} />
    );
  } else if (!hits.length) {
    body = (
      <EmptyState
        title="조건에 맞는 기록이 없어요"
        action={
          <Button
            variant="soft"
            onClick={() => {
              setFilter(EMPTY_FILTER);
              setQ("");
            }}
          >
            필터 초기화
          </Button>
        }
      />
    );
  } else if (prefs.view === "list") {
    body = <WorkRows items={hits} onOpen={open} />;
  } else {
    body = (
      <div className={`grid grid-cols-2 gap-3 sm:grid-cols-3 ${selected ? "lg:grid-cols-3 xl:grid-cols-4" : "lg:grid-cols-5 xl:grid-cols-6"}`}>
        {hits.map((h) => (
          <WorkCard key={h.view.work.id} v={h.view} via={h.via} onOpen={() => open(h.view.work.id)} />
        ))}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 pb-8 md:px-6">
      <div className="flex min-w-0 flex-1 flex-col gap-3">
        {header}
        {bundle && tabs}
        {searching && pc && (
          <div className="flex items-center gap-2">
            <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg bg-surface px-3 shadow-[inset_0_0_0_1.5px_var(--color-border)] focus-within:shadow-[inset_0_0_0_2px_var(--color-navy)]">
              <Icon name="search" size={18} className="text-sub" />
              <input
                autoFocus
                aria-label="기록 검색"
                placeholder="작품, 원본 일정 제목, 컬렉션"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint"
              />
              {q && (
                <button type="button" aria-label="검색어 지우기" onClick={() => setQ("")} className="flex size-8 items-center justify-center text-sub">
                  <Icon name="close" size={16} />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => {
                setSearching(false);
                setQ("");
              }}
              className="h-11 px-1 text-body font-semibold text-sub"
            >
              닫기
            </button>
          </div>
        )}
        {collections.length > 1 && (
          <div className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none] md:mx-0 md:px-0">
            <Chip selected={filter.collection === "all"} onClick={() => setFilter((f) => ({ ...f, collection: "all" }))} className="shrink-0">
              전체
            </Chip>
            {collections.map((c) => (
              <Chip key={c.id} selected={filter.collection === c.id} onClick={() => setFilter((f) => ({ ...f, collection: c.id }))} className="shrink-0">
                {c.name}
              </Chip>
            ))}
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1.5">
          <Chip dropdown onClick={() => setSheet("status")}>
            {statusLabel}
          </Chip>
          {prefs.status === "done" && (
            <>
              <button aria-label={nFilter ? `필터 ${nFilter}개 적용 중` : "필터"} onClick={()=>setSheet("filter")}
                className={`flex size-9 items-center justify-center gap-1 rounded-full text-caption font-bold ${nFilter ? "bg-navy text-white" : "bg-fill"}`}>
                <Icon name="filter" size={15}/>{nFilter || null}
              </button>
              {nFilter > 0 && <button aria-label="필터 초기화" onClick={() => setFilter((f) => ({ ...EMPTY_FILTER, collection: f.collection }))} className="flex size-8 items-center justify-center">
                <Icon name="close" size={14}/>
              </button>}
              <button className="ml-auto flex h-9 min-w-9 items-center justify-center gap-1 rounded-full bg-fill px-2 text-[13px] font-bold"
                aria-label={`정렬 · ${SORTS.find(s=>s.key===prefs.sort)?.label}`} onClick={()=>setSheet("sort")}>
                <Icon name="sort" size={16}/><span className="hidden min-[420px]:inline">{SORTS.find(s=>s.key===prefs.sort)?.label}</span>
              </button>
              <button className="flex size-9 items-center justify-center rounded-full bg-fill text-navy" aria-label={prefs.view==="card"?"목록으로 보기":"카드로 보기"}
                onClick={()=>savePrefs({view:prefs.view==="card"?"list":"card"})}>
                <Icon name={prefs.view==="card"?"list":"grid"} size={16}/>
              </button>
            </>
          )}
        </div>
        {body}
      </div>

      {searching && !pc && (
        <MobileSearch
          q={q}
          onQ={setQ}
          hits={q.trim() ? searchViews(views, q, EMPTY_FILTER, prefs.sort) : []}
          // 검색 칸(history 한 칸) 자리를 작품 화면으로 바꿔서, 뒤로 가기가 목록으로 돌아오게
          onOpen={(id) => router.replace(`/records/w/${id}`)}
          onClose={() => {
            setSearching(false);
            setQ("");
          }}
        />
      )}

      {pc && selected && (
        <aside className="sticky top-[72px] my-5 flex max-h-[calc(100dvh-96px)] w-[440px] shrink-0 flex-col overflow-y-auto rounded-card bg-surface shadow-[0_0_0_1px_var(--color-line)]">
          <WorkDetail id={selected} panel onClose={() => setSelected(null)} />
        </aside>
      )}

      <OptionSheet open={sheet === "sort"} title="정렬" options={SORTS} value={prefs.sort} onPick={(sort) => savePrefs({ sort })} onClose={() => setSheet(null)} />
      <OptionSheet
        open={sheet === "status"}
        title="보기"
        options={[
          { key: "done", label: "플레이 완료", desc: "끝난 일정과 직접 넣은 기록" },
          { key: "upcoming", label: "예정", desc: "앞으로 90일 안의 연결된 일정" },
          { key: "ongoing", label: "진행 중", desc: "지금 하고 있는 일정" },
        ]}
        value={prefs.status}
        onPick={(status) => savePrefs({ status: status as Status })}
        onClose={() => setSheet(null)}
      />
      {sheet === "filter" && <FilterSheet value={filter} collections={collections} onApply={setFilter} onClose={() => setSheet(null)} />}
      {sheet === "collections" && <CollectionSheet onClose={() => setSheet(null)} />}
      {sheet === "add" && <ManualRecordSheet onClose={() => setSheet(null)} onSaved={(id) => open(id)} />}
      {sheet === "excluded" && <ExcludedList onClose={() => setSheet(null)} />}

      <Modal
        open={askDelete}
        title="기록을 모두 지울까요?"
        description="모든 컬렉션·작품·회차·감상과 고정 멤버, 보내고 받은 기록·작품 비교 요청이 지워지고 기록 메뉴가 숨겨져요. 친구가 이미 받아 저장한 기록은 친구에게 남아요. 원본 일정은 그대로예요. 되돌릴 수 없어요."
        actions={[
          {
            label: "삭제",
            danger: true,
            onClick: async () => {
              setAskDelete(false);
              try {
                await deleteAllRecords();
                if (profile) void removeAllCovers(profile.id).catch(() => {});
                clearRecords();
                await refresh();
                toast("기록을 모두 지웠어요");
                router.push("/");
              } catch {
                toast("지우지 못했어요. 다시 시도해주세요.");
              }
            },
          },
        ]}
        onClose={() => setAskDelete(false)}
      />
    </div>
  );
}

/**
 * L-03 모바일 검색: 전체 화면(하단 탭 숨김), 입력칸 자동 포커스. history 한 칸을 쌓아 뒤로 가기로 닫힘.
 * 결과는 목록 줄로 보여 주고, 원본 일정 제목으로 찾았으면 그 제목을 함께 보여 줌. 필터는 적용하지 않음.
 */
function MobileSearch({
  q,
  onQ,
  hits,
  onOpen,
  onClose,
}: {
  q: string;
  onQ: (v: string) => void;
  hits: ReturnType<typeof searchViews>;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    // 한 칸만 쌓음(개발 모드에서 effect가 두 번 돌아도). 닫기는 늘 뒤로 가기 → popstate로
    if (!(history.state as { moaPanel?: boolean } | null)?.moaPanel) history.pushState({ moaPanel: true }, "");
    const onPop = () => closeRef.current();
    window.addEventListener("popstate", onPop);
    document.body.dataset.sheet = "full";
    return () => {
      window.removeEventListener("popstate", onPop);
      delete document.body.dataset.sheet;
    };
  }, []);
  const close = () => ((history.state as { moaPanel?: boolean } | null)?.moaPanel ? history.back() : onClose());
  return (
    <div role="dialog" aria-modal="true" aria-label="기록 검색" className="fixed inset-0 z-[45] flex flex-col bg-cream pt-[env(safe-area-inset-top)] md:hidden">
      <div className="flex items-center gap-1 px-2 py-2">
        <button type="button" aria-label="검색 닫기" onClick={close} className="flex size-11 shrink-0 items-center justify-center text-ink">
          <Icon name="back" size={24} />
        </button>
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-lg bg-surface px-3 shadow-[inset_0_0_0_1.5px_var(--color-border)] focus-within:shadow-[inset_0_0_0_2px_var(--color-navy)]">
          <Icon name="search" size={18} className="text-sub" />
          <input
            autoFocus
            type="search"
            enterKeyHint="search"
            aria-label="기록 검색"
            placeholder="작품, 원본 일정 제목, 컬렉션"
            value={q}
            onChange={(e) => onQ(e.target.value)}
            className="h-full min-w-0 flex-1 bg-transparent text-body outline-none placeholder:text-faint [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" aria-label="검색어 지우기" onClick={() => onQ("")} className="flex size-8 items-center justify-center text-sub">
              <Icon name="close" size={16} />
            </button>
          )}
        </label>
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-[calc(16px+env(safe-area-inset-bottom))] pt-2">
        {!q.trim() ? (
          <p className="pt-10 text-center text-body text-sub">작품 이름, 원본 일정 제목, 컬렉션 이름으로 찾아요</p>
        ) : hits.length ? (
          <>
            <p className="pb-2 text-caption text-sub">{hits.length}개 찾았어요</p>
            <WorkRows items={hits} onOpen={onOpen} />
          </>
        ) : (
          <p className="pt-10 text-center text-body text-sub">&lsquo;{q.trim()}&rsquo;에 맞는 기록이 없어요</p>
        )}
      </div>
    </div>
  );
}
