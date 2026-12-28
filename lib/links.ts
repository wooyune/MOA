import type { IconName } from "./icons";

/** 모임 안내의 관련 링크 하나. name은 직접 정한 이름(없으면 서비스 기본 이름). 어느 서비스인지는 저장하지 않고 주소에서 알아냄 */
export type RoomLink = { url: string; name: string | null };
export const LINK_LIMIT = { count: 5, url: 500, name: 20 } as const;

type Service = { service: string; label: string; icon: IconName; hosts: string[] };
/**
 * 호스트 이름이 정확히 같거나 그 아래 주소일 때만 알아봄 (discord.com.evil.test는 아님).
 * naver.me · kko.to · kko.kakao.com처럼 여러 서비스가 함께 쓰는 짧은 주소는 무엇인지 알 수 없어 일반 링크로 둠
 */
const SERVICES: Service[] = [
  { service: "디스코드", label: "디스코드 입장", icon: "headset", hosts: ["discord.gg", "discord.com", "discordapp.com"] },
  { service: "카카오톡 오픈채팅", label: "오픈채팅 참여", icon: "chat", hosts: ["open.kakao.com"] },
  { service: "코코포리아", label: "코코포리아 입장", icon: "dice", hosts: ["ccfolia.com"] },
  { service: "Roll20", label: "Roll20 입장", icon: "dice", hosts: ["roll20.net"] },
  { service: "구글 드라이브", label: "자료 열기", icon: "folder", hosts: ["drive.google.com"] },
  { service: "구글 문서", label: "문서 열기", icon: "doc", hosts: ["docs.google.com"] },
  { service: "네이버 지도", label: "네이버 지도 열기", icon: "pin", hosts: ["map.naver.com", "place.naver.com"] },
  { service: "카카오맵", label: "카카오맵 열기", icon: "pin", hosts: ["map.kakao.com"] },
];
const OTHER = { service: null, label: "링크 열기", icon: "link" as IconName };

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return "";
  }
};
export function serviceOf(url: string) {
  const host = hostOf(url);
  return SERVICES.find((s) => s.hosts.some((h) => host === h || host.endsWith(`.${h}`))) ?? OTHER;
}
/** 화면에 보일 이름과 실제 도메인 */
export const linkLabel = (l: RoomLink) => l.name || serviceOf(l.url).label;
export const linkHost = (l: Pick<RoomLink, "url">) => hostOf(l.url).replace(/^www\./, "");

/** 같은 주소인지 볼 때 쓰는 값: http · https와 끝의 / 는 따지지 않음 */
const same = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/+$/, "");
/** 가진 사람이 글을 쓰거나 계정에 들어갈 수 있는 비밀 주소 (디스코드 · 슬랙 웹훅, 봇 주소, 인증 키) */
const secret = (url: string) =>
  /^https?:\/\/([^/?#]*\.)?discord(app)?\.com(:\d+)?\/+(api([/?#]|$)|[^?#]*%)/i.test(url) || /^https?:\/\/(hooks\.slack\.com|api\.telegram\.org)([:/?#]|$)/i.test(url) || /[?&#](access_token|refresh_token|client_secret|api_?key)=/i.test(url);

/** 붙여 넣은 글 → 저장할 주소. https://가 없으면 붙임. 서버(0048 _clean_links)와 같은 규칙 */
export function readLink(text: string, others: RoomLink[] = []): { url: string; error?: undefined } | { url?: undefined; error: string } {
  const s = text.trim();
  const bad = { error: "웹 주소를 확인해 주세요. 예: https://discord.gg/abc" };
  if (!s || /\s/.test(s)) return bad;
  let u: URL;
  try {
    u = new URL(/^[a-z][a-z\d+.-]*:/i.test(s) && !/^[^/:]+\.[^/:]+:\d/.test(s) ? s : `https://${s}`);
  } catch {
    return bad;
  }
  if (!/^https?:$/.test(u.protocol) || u.username || u.password || !/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(u.hostname)) return bad;
  if (serviceOf(u.href).service) u.protocol = "https:";
  const url = u.href.replace(/[\\`]/g, encodeURIComponent);
  if (secret(url)) return { error: "웹훅이나 인증 키가 든 비밀 주소는 넣을 수 없어요. 초대 링크를 넣어 주세요" };
  if (url.length > LINK_LIMIT.url) return { error: "주소가 너무 길어요. 짧은 공유 주소를 넣어 주세요" };
  if (others.some((o) => same(o.url) === same(url))) return { error: "이미 넣은 링크예요" };
  return { url };
}
/**
 * 글 속의 다른 사이트 주소. 우리 주소(own = 호스트, 포트 포함)는 뺌. 보내기 전에 알려 주는 데만 쓰고 글은 바꾸지 않음.
 * https:// 없이 쓴 주소는 자주 쓰는 끝 이름(.com, .gg …)일 때만 봄 (파일 이름 "시트.pdf"나 "12.31"은 아님)
 */
const URLS = /(?:[a-z][a-z\d+.-]*:\/\/|www\.)[^\s<>"'`]+|(?<![\w@.\-/])(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+(?:com|net|org|gg|kr|me|io|co|to|app|dev|tv|be|ly|gl|link|site|xyz|page|shop|info|jp)(?![\w.-]*@)(?![a-z\d-])(?::\d+)?(?:[/?#][^\s<>"'`]*)?/gi;
export function externalLinks(text: string, own: string): string[] {
  const mine = (url: string) => {
    const rest = url.toLowerCase().replace(/^https?:\/\//, "");
    // 우리 주소처럼 시작해도 바로 뒤가 이어지면(moa.app.evil.test, moa.app@evil.test) 다른 곳
    return rest.startsWith(own.toLowerCase()) && !/^[a-z\d.\-@:%_]/.test(rest.slice(own.length));
  };
  return [...new Set((text.match(URLS) ?? []).map((u) => u.replace(/[.,!?)\]}'"~…]+$/, "")).filter((u) => !mine(u)))];
}

/** 이름 칸: 보이지 않는 글자를 빼고, 비었거나 기본 이름과 같으면 저장하지 않음 */
export const linkNameOf = (text: string, url: string) => {
  const n = text.replace(/[\p{Cc}\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu, "").trim().slice(0, LINK_LIMIT.name);
  return !n || n === serviceOf(url).label ? null : n;
};
/** from 자리의 것을 to 자리로 */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}
