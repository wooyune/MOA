import type { Metadata, Viewport } from "next";
import InstallCapture from "@/components/layout/InstallCapture";
import { SessionProvider } from "@/lib/session";
import "./globals.css";

export const metadata: Metadata = {
  title: "MOA",
  description: "같이 게임할 시간을 맞추는 일정 협의 서비스",
  appleWebApp: { capable: true, title: "MOA", statusBarStyle: "default" },
  icons: { apple: "/icons/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#fdfdf5",
  // 다크 모드 화면은 없어요. 폰의 "자동 어둡게"(삼성·크롬)가 색을 뒤집지 않게 밝은 화면만 쓴다고 알림
  colorScheme: "only light",
};

// 루트 레이아웃: html/body + 로그인 정보
// 헤더·하단 탭은 (main)/layout.tsx, 로그인·가입 화면은 (auth)/layout.tsx에서 감쌉니다.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <InstallCapture />
        <SessionProvider>{children}</SessionProvider>
      </body>
    </html>
  );
}
