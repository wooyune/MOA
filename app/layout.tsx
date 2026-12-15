import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MOA",
  description: "같이 게임할 시간을 맞추는 일정 협의 서비스",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// 루트 레이아웃: html/body만 둡니다.
// 헤더·하단 탭은 (main)/layout.tsx, 로그인·가입 화면은 (auth)/layout.tsx에서 감쌉니다.
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
