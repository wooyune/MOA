"use client";

import Button from "@/components/common/Button";
import EmptyState from "@/components/common/EmptyState";
import { useSession } from "@/lib/session";

/** 로그인 확인이나 내 정보를 불러오지 못했을 때. 비회원 화면이나 가입 화면 대신 보여 줌 */
export default function SessionFailed() {
  const { refresh } = useSession();
  return (
    <EmptyState
      title="내 정보를 불러오지 못했어요"
      description="인터넷 연결을 확인하고 다시 시도해 주세요"
      action={
        <Button variant="soft" onClick={() => void refresh()}>
          다시 시도
        </Button>
      }
    />
  );
}
