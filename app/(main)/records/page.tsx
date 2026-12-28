import RecordsView from "@/components/records/RecordsView";

// L-02 나의 기록
export default function Page() {
  return <RecordsView />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
