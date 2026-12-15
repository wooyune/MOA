import MeView from "@/components/me/MeView";
import { termsSource } from "@/lib/terms-content";

// M-01 내 정보 · 루틴 설정
export default function Page() {
  return <MeView terms={termsSource("terms")} privacy={termsSource("privacy")} />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
