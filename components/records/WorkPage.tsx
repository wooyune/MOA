"use client";

import { useSession } from "@/lib/session";
import RecordsView from "./RecordsView";
import WorkDetail from "./WorkDetail";

/** /records/w/[id]: 기록을 끈 사람이 링크로 오면 L-00 안내 */
export default function WorkPage({ id }: { id: string }) {
  const { settings } = useSession();
  if (!settings?.records_enabled) return <RecordsView />;
  return <WorkDetail id={id} />;
}
