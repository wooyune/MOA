import CreateRoom from "@/components/room/CreateRoom";

// R-02 모임 개설
export default function Page() {
  return <CreateRoom />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
