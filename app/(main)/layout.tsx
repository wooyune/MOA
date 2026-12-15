import { Suspense } from "react";
import Header from "@/components/layout/Header";
import BottomTab from "@/components/layout/BottomTab";
import InstallGuide from "@/components/layout/InstallGuide";
import { ToastProvider } from "@/components/common/Toast";

// 로그인 후 화면 공통 틀: 헤더 + 콘텐츠 + 하단 탭(모바일)
// 토스트는 어느 화면에서든 useToast()로 띄웁니다.
export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <Header />
      <main className="flex-1 pb-[calc(64px+env(safe-area-inset-bottom))] md:pb-0">{children}</main>
      <Suspense fallback={null}>
        <BottomTab />
      </Suspense>
      <InstallGuide />
    </ToastProvider>
  );
}
