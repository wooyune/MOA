/* eslint-disable @next/next/no-img-element */
import type { Profile } from "@/lib/room";

/** 프로필 사진. 없으면 이름 첫 글자 또는 기본 얼굴 */
export default function Avatar({ profile, size = 40, tone = "sky" }: { profile?: Partial<Profile> | null; size?: number; tone?: "sky" | "fill" }) {
  const name = profile?.nickname ?? profile?.kakao_nickname ?? "";
  if (profile?.avatar_url) {
    return <img src={profile.avatar_url} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />;
  }
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-end justify-center overflow-hidden rounded-full ${tone === "sky" ? "bg-sky text-navy" : "bg-fill text-gray-strong"}`}
      style={{ width: size, height: size }}
    >
      {name ? (
        <span className="self-center font-bold" style={{ fontSize: size * 0.4 }}>
          {name.slice(0, 1)}
        </span>
      ) : (
        <svg width={size * 0.78} height={size * 0.78} viewBox="0 0 24 24">
          <path d="M12 5a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM3.5 23a8.5 8.5 0 0 1 17 0z" fill="currentColor" />
        </svg>
      )}
    </span>
  );
}
