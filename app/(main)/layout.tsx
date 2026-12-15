import { Suspense } from "react";
import Header from "@/components/layout/Header";
import BottomTab from "@/components/layout/BottomTab";
import InstallGuide from "@/components/layout/InstallGuide";
import SessionGate from "@/components/layout/SessionGate";
import WelcomeToast from "@/components/layout/WelcomeToast";
import { ToastProvider } from "@/components/common/Toast";

// 로그인 후 화면 공통 틀: 헤더 + 콘텐츠 + 하단 탭(모바일)
// 토스트는 어느 화면에서든 useToast()로 띄웁니다.
export default function MainLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider>
      <Suspense fallback={<div className="h-14" />}>
        <Header />
      </Suspense>
      <main className="flex flex-1 flex-col">
        <Suspense fallback={null}>
          <SessionGate>{children}</SessionGate>
        </Suspense>
      </main>
      <Suspense fallback={null}>
        <BottomTab />
      </Suspense>
      <InstallGuide />
      <WelcomeToast />
    </ToastProvider>
  );
}
