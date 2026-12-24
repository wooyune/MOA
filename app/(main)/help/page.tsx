import HelpView from "@/components/help/HelpView";

// 도움말. /help#days처럼 열면 그 항목이 펼쳐짐
export default function Page() {
  return <HelpView />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
