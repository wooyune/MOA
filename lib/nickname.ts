// A-03 닉네임 규칙: 2~10자, 한글·영문·숫자만. 욕설·운영자 사칭 금지.
const FORBIDDEN = ["운영자", "관리자", "moa", "모아운영", "admin", "시발", "씨발", "병신", "개새", "좆", "지랄", "fuck", "shit", "bitch", "애미", "니미", "미친놈", "느금"];

export function nicknameError(s: string): string | null {
  if (s.includes("#") || /[^\p{L}\p{N}\s]/u.test(s)) return "# 같은 기호는 쓸 수 없어요";
  if (/\s/.test(s)) return "띄어쓰기는 쓸 수 없어요";
  if (/[^가-힣A-Za-z0-9]/.test(s)) return "한글, 영문, 숫자만 쓸 수 있어요";
  if (s.length < 2) return "2자 이상 써 주세요";
  const low = s.toLowerCase();
  if (FORBIDDEN.some((w) => low.includes(w))) return "쓸 수 없는 말이 들어 있어요";
  return null;
}

export function validNickname(s: string | null | undefined): s is string {
  return !!s && s.length <= 10 && nicknameError(s) === null;
}

export const TAG_ERROR = "태그는 숫자 4자리를 모두 채워주세요";
export const TAG_TAKEN = "이미 쓰고 있는 태그예요. 다른 숫자를 골라주세요.";
export const NICK_TAKEN = "이미 쓰는 닉네임이에요. 다른 이름을 골라주세요.";
