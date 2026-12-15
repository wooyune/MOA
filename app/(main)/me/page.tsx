import PagePlaceholder from "@/components/common/PagePlaceholder";

export default function Page() {
  return (
    <PagePlaceholder
      screenId="M-01"
      title="내 정보"
      notes={[]}
    />
  );
}

// 로그인 확인(SessionGate)이 끝나야 그려지는 화면이라 즉시 이동 검사를 끕니다
export const instant = false;
