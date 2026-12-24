import FeedbackView from "@/components/feedback/FeedbackView";

// 의견 보내기. ?from=room 보던 화면, ?tab=mine 내가 보낸 의견
export default function Page() {
  return <FeedbackView />;
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
