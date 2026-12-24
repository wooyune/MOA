/** 새 소식. 값은 DB(0045)와 같아야 함 */
export const NEWS_LABEL = { update: "업데이트", notice: "공지" } as const;
export const NEWS_TONE = { update: "sky", notice: "lime" } as const;
export type NewsKind = keyof typeof NEWS_LABEL;
export const NEWS_KINDS = Object.keys(NEWS_LABEL) as NewsKind[];
export const TITLE_MAX = 40;
export const NEWS_MAX = 2000;

/** help: 연결한 도움말 id. 지금 없는 이름일 수 있어 helpOf로 확인하고 씀 */
export type NewsText = { kind: NewsKind; title: string; body: string; help: string | null };
export type News = NewsText & { id: number; published_at: string; is_new: boolean };
export type AdminNews = NewsText & { id: number; status: "draft" | "published"; published_at: string | null; updated_at: string };

/** 본 목록에서 가장 늦게 게시된 때. DB가 준 글자를 그대로 써서 소수점 아래가 잘리지 않게(잘리면 새 글이 남음) */
export const seenUntil = (list: readonly Pick<News, "published_at">[]): string | null => list[0]?.published_at ?? null;
