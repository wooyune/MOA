import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";

export default function LoadFailed({ onRetry }: { onRetry: () => void }) {
  return (
    <EmptyState
      title="불러오지 못했어요"
      description="인터넷 연결을 확인하고 다시 시도해 주세요"
      action={
        <Button variant="soft" onClick={onRetry}>
          다시 시도
        </Button>
      }
    />
  );
}
