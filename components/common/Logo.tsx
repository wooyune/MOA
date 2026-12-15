import { SCALLOP_PATH } from "@/lib/icons";

/** 임시 로고: 물결 원 + "moa" 글자. 정식 로고가 나오면 이 파일만 바꿉니다. */
export default function Logo({
  size = 22,
  inverse = false,
  markOnly = false,
}: {
  size?: number;
  inverse?: boolean;
  /** 물결 원만 보여줄 때 (앱 아이콘 자리 등) */
  markOnly?: boolean;
}) {
  return (
    <span className="inline-flex items-center gap-1.5" aria-label="MOA">
      <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden>
        <path d={SCALLOP_PATH} className={inverse ? "fill-lime" : "fill-navy"} />
        <circle cx="12" cy="12" r="3.2" className={inverse ? "fill-navy" : "fill-lime"} />
      </svg>
      {!markOnly && (
      <span
        className={`font-extrabold tracking-[-0.04em] ${inverse ? "text-cream" : "text-navy"}`}
        style={{ fontSize: size }}
        aria-hidden
      >
        moa
      </span>
      )}
    </span>
  );
}
