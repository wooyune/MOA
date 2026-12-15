/** C-01 로딩 자리 표시 (회색 칸이 은은하게 깜빡임) */
export default function Skeleton({ className = "" }: { className?: string }) {
  return <span aria-hidden className={`block rounded-sm bg-fill animate-[moa-shimmer_1.4s_ease-in-out_infinite] ${className}`} />;
}

/** 목록 한 줄 로딩 */
export function SkeletonRow() {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface p-3.5 shadow-[0_0_0_1px_var(--color-line)]" aria-busy="true">
      <Skeleton className="size-10 rounded-lg" />
      <div className="flex flex-1 flex-col gap-2">
        <Skeleton className="h-2.5 w-3/5" />
        <Skeleton className="h-2.5 w-2/5" />
      </div>
    </div>
  );
}
