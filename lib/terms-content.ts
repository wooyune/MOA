import { readFileSync } from "node:fs";
import { join } from "node:path";

// 약관 본문 (docs/약관). 빌드할 때 읽어서 화면에 넣습니다.
export type TermsDoc = "terms" | "privacy";

export const TERMS_TITLE: Record<TermsDoc, string> = { terms: "이용약관", privacy: "개인정보 처리방침" };

export function termsSource(doc: TermsDoc): string {
  const file = doc === "terms" ? "이용약관.md" : "개인정보처리방침.md";
  return readFileSync(join(process.cwd(), "docs", "약관", file), "utf8");
}
