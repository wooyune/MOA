import Link from "next/link";
import EmptyState from "@/components/common/EmptyState";

/** 없는 주소. 운영자가 아닌 사람이 /admin을 열어도 같은 화면 */
export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col justify-center">
      <EmptyState
        title="페이지를 찾을 수 없어요"
        description="주소가 바뀌었거나 없는 페이지예요"
        action={
          <Link href="/" className="inline-flex h-11 items-center rounded-lg bg-sky-light px-[18px] text-body font-bold">
            홈으로 가기
          </Link>
        }
      />
    </main>
  );
}
