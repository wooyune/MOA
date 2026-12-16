import Icon from "./Icon";

export type Member = { id: string; name: string; done: boolean; host?: boolean };

/** C-01 멤버 아바타 묶음. 하늘 = 내 캘린더로 등록함, 회색 = 등록 전, 방장은 왕관 배지 */
export default function AvatarStack({ members, max = 4 }: { members: Member[]; max?: number }) {
  const shown = members.slice(0, max);
  const rest = members.length - shown.length;
  return (
    <div className="flex" role="list" aria-label={`멤버 ${members.length}명`}>
      {shown.map((m, i) => (
        <span
          key={m.id}
          role="listitem"
          aria-label={`${m.name}${m.host ? " (방장)" : ""}${m.done ? "" : ", 등록 전"}`}
          className={`relative flex size-9 items-center justify-center rounded-full text-[13px] font-bold shadow-[0_0_0_2px_var(--color-cream)] ${
            i > 0 ? "-ml-2" : ""
          } ${m.done ? "bg-sky text-ink" : "bg-fill text-gray-text"}`}
        >
          {m.name.slice(0, 1)}
          {m.host && (
            <span className="absolute -right-1 -top-1.5 flex size-[18px] items-center justify-center rounded-full bg-lime text-navy shadow-[0_0_0_2px_var(--color-cream)]">
              <Icon name="crown" size={12} />
            </span>
          )}
        </span>
      ))}
      {rest > 0 && (
        <span className="-ml-2 flex size-9 items-center justify-center rounded-full bg-fill text-caption font-bold shadow-[0_0_0_2px_var(--color-cream)]">
          +{rest}
        </span>
      )}
    </div>
  );
}
