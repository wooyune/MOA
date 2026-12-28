"use client";

import { useState } from "react";
import Button from "@/components/common/Button";
import Icon from "@/components/common/Icon";
import MoreMenu from "@/components/common/MoreMenu";
import TextField from "@/components/common/TextField";
import { LINK_LIMIT, linkHost, linkLabel, linkNameOf, moveItem, readLink, serviceOf, type RoomLink } from "@/lib/links";

/** 모바일에서 먼저 보이는 수. PC는 모두 보임 */
const FIRST = 3;

/** 모임 바로가기: 이름 · 실제 도메인 · 밖으로 나가는 화살표. 앱이 있으면 폰이 알아서 앱으로 엶 */
export default function RoomLinks({ links }: { links: RoomLink[] }) {
  const [all, setAll] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <ul className="flex flex-col gap-2">
        {links.map((l, i) => (
          <li key={l.url} className={i >= FIRST && !all ? "hidden md:block" : ""}>
            <a href={l.url} target="_blank" rel="noopener noreferrer nofollow" className="flex min-h-[52px] items-center gap-3 rounded-lg bg-sky-light px-3.5 py-1.5">
              <Icon name={serviceOf(l.url).icon} size={20} className="shrink-0 text-navy" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-bold">{linkLabel(l)}</span>
                <span className="block truncate text-caption font-normal text-sub">{linkHost(l)}</span>
              </span>
              <Icon name="external" size={18} label="다른 사이트로 열기" className="shrink-0 text-sub" />
            </a>
          </li>
        ))}
      </ul>
      {links.length > FIRST && !all && (
        <button type="button" onClick={() => setAll(true)} className="h-11 text-sm font-bold text-navy md:hidden">
          {links.length - FIRST}개 더 보기
        </button>
      )}
    </div>
  );
}

/** 쓰고 있는 링크. at = 고치는 줄, null이면 새로 넣는 중 */
export type LinkForm = { at: number | null; url: string; name: string; error?: string };
/** 쓰던 것을 목록에 넣음. 주소가 이상하면 그 까닭을 돌려줌 */
export function putLink(links: RoomLink[], f: LinkForm): { links: RoomLink[]; error?: undefined } | { links?: undefined; error: string } {
  const r = readLink(f.url, links.filter((_, i) => i !== f.at));
  if (r.error !== undefined) return { error: r.error };
  const next = { url: r.url, name: linkNameOf(f.name, r.url) };
  return { links: f.at === null ? [...links, next] : links.map((l, i) => (i === f.at ? next : l)) };
}

/** 관련 링크 넣기 · 고치기 · 순서 바꾸기 (방장). 입력칸은 [링크 추가]를 눌러야 나옴 */
export function LinkEditor({ links, form, onLinks, onForm }: { links: RoomLink[]; form: LinkForm | null; onLinks: (l: RoomLink[]) => void; onForm: (f: LinkForm | null) => void }) {
  const read = form?.url.trim() ? readLink(form.url) : null;
  const known = read?.url ? serviceOf(read.url) : null;
  const put = () => {
    if (!form) return;
    const r = putLink(links, form);
    if (r.error !== undefined) return onForm({ ...form, error: r.error });
    onLinks(r.links);
    onForm(null);
  };
  const fields = form && (
    <div className="flex flex-col gap-3 rounded-xl bg-routine p-3.5" onKeyDown={(e) => e.key === "Enter" && !e.nativeEvent.isComposing && (e.preventDefault(), put())}>
      <TextField
        label="링크 주소"
        type="text"
        inputMode="url"
        autoCapitalize="none"
        autoComplete="off"
        autoFocus
        placeholder="주소를 붙여 넣어 주세요"
        value={form.url}
        onChange={(e) => onForm({ ...form, url: e.target.value, error: undefined })}
        error={form.error}
        hint={known ? (known.service ? `${known.service} 링크예요` : `${linkHost({ url: read!.url! })} 링크예요`) : "디스코드, 오픈채팅, 코코포리아, 지도 등 무엇이든 돼요"}
      />
      {known && <TextField label="보이는 이름 (선택)" placeholder={known.label} value={form.name} maxLength={LINK_LIMIT.name} onChange={(e) => onForm({ ...form, name: e.target.value })} />}
      <div className="flex gap-2">
        <Button variant="ghost" block onClick={() => onForm(null)}>
          취소
        </Button>
        <Button variant="soft" block disabled={!form.url.trim()} onClick={put}>
          {form.at === null ? "추가" : "바꾸기"}
        </Button>
      </div>
    </div>
  );
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-semibold">
        관련 링크 {links.length > 0 && <span className="font-normal text-sub">{links.length}/{LINK_LIMIT.count}</span>}
      </span>
      {links.length > 0 && (
        <ul className="rounded-xl px-3.5 shadow-[inset_0_0_0_1.5px_var(--color-border)]">
          {links.map((l, i) => (
            <li key={l.url} className="border-t border-line py-1 first:border-0">
              {form?.at === i ? (
                <div className="-mx-2 py-1.5">{fields}</div>
              ) : (
                <div className="flex items-center gap-3">
                  <Icon name={serviceOf(l.url).icon} size={20} className="shrink-0 text-navy" />
                  <span className="min-w-0 flex-1 py-1.5">
                    <span className="block truncate text-body font-bold">{linkLabel(l)}</span>
                    <span className="block truncate text-caption font-normal text-sub">{linkHost(l)}</span>
                  </span>
                  <div className="-mr-2.5">
                    <MoreMenu
                      plain
                      label={`${linkLabel(l)} 더보기`}
                      items={[
                        { label: "수정", onSelect: () => onForm({ at: i, url: l.url, name: l.name ?? "" }) },
                        ...(i > 0 ? [{ label: "위로 옮기기", onSelect: () => move(i, i - 1) }] : []),
                        ...(i < links.length - 1 ? [{ label: "아래로 옮기기", onSelect: () => move(i, i + 1) }] : []),
                        {
                          label: "삭제",
                          danger: true,
                          onSelect: () => {
                            onForm(null);
                            onLinks(links.filter((_, x) => x !== i));
                          },
                        },
                      ]}
                    />
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {form?.at === null
        ? fields
        : links.length < LINK_LIMIT.count && (
            <Button variant="soft" block onClick={() => onForm({ at: null, url: "", name: "" })}>
              <Icon name="plus" size={18} /> 링크 추가
            </Button>
          )}
    </div>
  );
  function move(from: number, to: number) {
    onForm(null);
    onLinks(moveItem(links, from, to));
  }
}
