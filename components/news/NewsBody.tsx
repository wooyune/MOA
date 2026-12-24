import HelpButton from "@/components/help/HelpButton";
import Markdown from "@/components/common/Markdown";
import { helpOf } from "@/lib/guide";
import type { NewsText } from "@/lib/news";

/** 소식 본문 + 관련 도움말. 회원 화면과 운영자 미리보기가 같이 씀 */
export default function NewsBody({ body, help }: Pick<NewsText, "body" | "help">) {
  const item = help ? helpOf(help) : null;
  return (
    <div className="flex flex-col items-start gap-2">
      <Markdown source={body} />
      {item && <HelpButton id={item.id} label="관련 도움말 보기" />}
    </div>
  );
}
