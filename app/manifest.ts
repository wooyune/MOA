import type { MetadataRoute } from "next";

// 폰에 앱처럼 설치(홈 화면에 추가)할 때 쓰는 정보
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MOA",
    short_name: "MOA",
    description: "같이 게임할 시간을 맞추는 일정 협의 서비스",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fdfdf5",
    theme_color: "#fdfdf5",
    lang: "ko",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
