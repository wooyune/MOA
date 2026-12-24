import assert from "node:assert/strict";
import { test } from "node:test";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "@/components/common/Markdown";

(globalThis as { React?: unknown }).React = React; // jiti는 JSX를 React.createElement로 바꿈
const html = (source: string) => renderToStaticMarkup(React.createElement(Markdown, { source }));

test("쓰는 중인 글에도 멈추거나 글자가 사라지지 않음", () => {
  for (const s of ["|", "|---|", "||", "| a |\n|---|", "#", "-", "- ", "**", "****", "1. "]) assert.doesNotThrow(() => html(s), s);
  assert.match(html("**닫지 않은 굵게"), /\*\*닫지 않은 굵게/);
  assert.match(html("앞 **굵게** 뒤"), /앞 <strong>굵게<\/strong> 뒤/);
});

test("HTML은 글자로만 보임", () => {
  const out = html('<script>alert(1)</script>\n- <img src=x onerror=alert(1)>\n# <b>제목</b>\n| <i>칸</i> |');
  assert.doesNotMatch(out, /<(script|img|b|i)[ >]/);
  assert.match(out, /&lt;script&gt;/);
});
