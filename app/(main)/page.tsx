import HomeView from "@/components/home/HomeView";

// H-01 홈 (H-02 일정 편집 시트는 HomeView 안에서 열림)
export default function Page() {
  return <HomeView />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
