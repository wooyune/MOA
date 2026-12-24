import { Suspense } from "react";
import Skeleton from "@/components/common/Skeleton";
import { ToastProvider } from "@/components/common/Toast";

// 서비스 운영자 화면 틀. 앱의 헤더·하단 탭을 쓰지 않음. 권한 확인은 화면마다 AdminPage가 함
export default function AdminLayout({ children }: LayoutProps<"/">) {
  return (
    <ToastProvider bottomClassName="bottom-[calc(16px+env(safe-area-inset-bottom))] md:bottom-6">
      <Suspense
        fallback={
          <div className="flex flex-col gap-3 p-4" aria-busy="true" aria-label="불러오는 중">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-64 w-full rounded-card" />
          </div>
        }
      >
        {children}
      </Suspense>
    </ToastProvider>
  );
}
