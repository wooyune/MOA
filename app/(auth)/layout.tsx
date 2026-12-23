import { ToastProvider } from "@/components/common/Toast";

// 로그인·가입 화면 틀: 헤더와 하단 탭 없이 가운데 정렬
// 모바일은 화면 전체, PC(md 이상)는 크림 바탕 가운데 400px 카드
export default function AuthLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider bottomClassName="bottom-[calc(132px+env(safe-area-inset-bottom))] md:bottom-6">
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-1 flex-col px-5 pb-[calc(34px+env(safe-area-inset-bottom))] pt-[calc(24px+env(safe-area-inset-top))] md:max-w-[400px] md:justify-center md:px-0 md:py-10 has-[[data-guest-room]]:max-w-6xl has-[[data-guest-room]]:px-0 has-[[data-guest-room]]:pt-[env(safe-area-inset-top)] md:has-[[data-guest-room]]:max-w-6xl md:has-[[data-guest-room]]:justify-start md:has-[[data-guest-room]]:py-4">
        {children}
      </main>
    </ToastProvider>
  );
}
