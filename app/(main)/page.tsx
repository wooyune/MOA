import PagePlaceholder from "@/components/common/PagePlaceholder";

export default function Page() {
  return (
    <PagePlaceholder
      screenId="H-01"
      title="홈 (내 캘린더)"
      notes={["모바일: 캘린더 + 바텀시트(H-02)", "PC(768px 이상): 캘린더와 타임테이블 나란히"]}
    />
  );
}
