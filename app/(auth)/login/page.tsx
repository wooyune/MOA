import { Suspense } from "react";
import Logo from "@/components/common/Logo";
import LoginView from "@/components/auth/LoginView";
import LoginErrorToast from "@/components/auth/LoginErrorToast";
import InAppBrowserBanner from "@/components/auth/InAppBrowserBanner";
import KakaoLoginButton from "@/components/auth/KakaoLoginButton";

// A-01 로그인. 모바일은 버튼이 화면 아래, PC(md 이상)는 가운데 흰 카드 안.
// 초대 링크로 왔을 때(next=/invite/…)는 버튼 위에 초대 카드가 뜹니다.
export default function Page() {
  return (
    <div className="flex flex-1 flex-col md:flex-none md:rounded-card md:border md:border-line md:bg-surface md:px-9 md:pb-8 md:pt-12">
      <InAppBrowserBanner />
      <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center md:flex-none">
        <Logo size={88} markOnly />
        <p className="-mt-1.5 text-[44px] font-extrabold leading-none tracking-[-0.04em] text-navy [@media(max-height:739px)]:text-[34px]">moa</p>
        <p className="text-subtitle">
          친구들과 게임할 시간,
          <br />한 번에 맞춰요
        </p>
        <p className="text-sm text-sub">
          각자 되는 시간만 넣으면
          <br className="md:hidden" /> 모두 되는 날을 찾아드려요
        </p>
      </section>
      <div className="mt-8">
        <Suspense fallback={<KakaoLoginButton />}>
          <LoginView />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <LoginErrorToast />
      </Suspense>
    </div>
  );
}
