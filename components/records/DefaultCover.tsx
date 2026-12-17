import Icon from "@/components/common/Icon";
import { SCALLOP_PATH, type IconName } from "@/lib/icons";

/** 컬렉션 아이콘 (작은 고정 세트). "flower"는 아이콘 없이 꽃만 */
export const COLLECTION_ICONS: { key: string; label: string; icon: IconName | null }[] = [
  { key: "flower", label: "꽃", icon: null },
  { key: "record", label: "책", icon: "record" },
  { key: "room", label: "게임 패드", icon: "room" },
  { key: "dice", label: "주사위", icon: "dice" },
  { key: "star", label: "별", icon: "star" },
  { key: "heart", label: "하트", icon: "heart" },
];
export const collectionIcon = (key: string | null | undefined) => COLLECTION_ICONS.find((i) => i.key === key)?.icon ?? null;

// Tailwind가 찾을 수 있게 그대로 적어 둠
const BG: Record<string, string> = {
  red: "bg-ev-red-light",
  orange: "bg-ev-orange-light",
  yellow: "bg-ev-yellow-light",
  green: "bg-ev-green-light",
  blue: "bg-ev-blue-light",
  purple: "bg-ev-purple-light",
  pink: "bg-ev-pink-light",
};
const FG: Record<string, string> = {
  red: "fill-ev-red",
  orange: "fill-ev-orange",
  yellow: "fill-ev-yellow",
  green: "fill-ev-green",
  blue: "fill-ev-blue",
  purple: "fill-ev-purple",
  pink: "fill-ev-pink",
};

/**
 * 기본 표지 (4:3 가로): 컬렉션 연한 색 바탕 + 가운데 꽃(진한 색) + 컬렉션 아이콘. 글자는 넣지 않음(카드 아래에 제목)
 */
export default function DefaultCover({ color, icon, className = "" }: { color: string | null | undefined; icon?: string | null; className?: string }) {
  const name = collectionIcon(icon);
  return (
    <div aria-hidden className={`relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-md ${color ? BG[color] : "bg-fill"} ${className}`}>
      <svg viewBox="0 0 24 24" className={`h-[62%] ${color ? FG[color] : "fill-gray-strong"}`}>
        <path d={SCALLOP_PATH} />
        {!name && <circle cx="12" cy="12" r="3.4" className="fill-cream" />}
      </svg>
      {name && (
        <span className="absolute inset-0 flex items-center justify-center text-cream">
          <Icon name={name} size={26} />
        </span>
      )}
    </div>
  );
}
