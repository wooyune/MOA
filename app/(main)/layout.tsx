import { Suspense } from "react";
import Header from "@/components/layout/Header";
import BottomTab from "@/components/layout/BottomTab";

// 로그인 후 화면 공통 틀: 헤더 + 콘텐츠 + 하단 탭(모바일)
export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <Header />
      <main className="flex-1 pb-16 md:pb-0">{children}</main>
      <Suspense fallback={null}>
        <BottomTab />
      </Suspense>
    </>
  );
}
