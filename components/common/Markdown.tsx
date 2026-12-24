import type { ReactNode } from "react";

/** 약관 본문용 · 새 소식 본문용 아주 작은 마크다운 보기 (제목, 문단, 목록, 표, 굵게) */
export default function Markdown({ source }: { source: string }) {
  const lines = source.replace(/\r/g, "").split("\n");
  const out: ReactNode[] = [];
  let i = 0;
  const inline = (s: string) =>
    s.split(/(\*\*[^*]+\*\*)/g).map((part, k) => (/^\*\*[^*]+\*\*$/.test(part) ? <strong key={k}>{part.slice(2, -2)}</strong> : part));
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    if (line.startsWith("#")) {
      const level = line.match(/^#+/)![0].length;
      const text = line.replace(/^#+\s*/, "");
      out.push(
        level === 1 ? (
          <h1 key={i} className="text-title2">{text}</h1>
        ) : level === 2 ? (
          <h2 key={i} className="mt-5 text-subtitle font-bold">{text}</h2>
        ) : (
          <h3 key={i} className="mt-3 text-body font-bold">{text}</h3>
        ),
      );
      i++;
      continue;
    }
    if (line.startsWith("|")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        const cells = lines[i].split("|").slice(1, -1).map((c) => c.trim());
        if (!cells.every((c) => /^-+$/.test(c))) rows.push(cells);
        i++;
      }
      if (!rows.length) continue; // 선만 있는 표
      out.push(
        <div key={i} className="mt-2 overflow-x-auto">
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr>{rows[0].map((c, k) => <th key={k} className="border border-line bg-fill px-2 py-1.5 text-left font-bold">{inline(c)}</th>)}</tr>
            </thead>
            <tbody>
              {rows.slice(1).map((r, k) => (
                <tr key={k}>{r.map((c, j) => <td key={j} className="border border-line px-2 py-1.5 align-top">{inline(c)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>,
      );
      continue;
    }
    if (/^\s*([-*]|\d+\.)\s/.test(line)) {
      const items: { text: string; nested: boolean }[] = [];
      const ordered = /^\d+\./.test(line.trim());
      while (i < lines.length && /^\s*([-*]|\d+\.)\s/.test(lines[i])) {
        items.push({ text: lines[i].replace(/^\s*([-*]|\d+\.)\s/, ""), nested: /^\s{2,}/.test(lines[i]) });
        i++;
      }
      const Tag = ordered ? "ol" : "ul";
      out.push(
        <Tag key={i} className={`mt-2 flex flex-col gap-1 pl-5 text-sm leading-relaxed ${ordered ? "list-decimal" : "list-disc"}`}>
          {items.map((it, k) => (
            <li key={k} className={it.nested ? "ml-4 list-[circle]" : ""}>{inline(it.text)}</li>
          ))}
        </Tag>,
      );
      continue;
    }
    out.push(<p key={i} className="mt-2 text-sm leading-relaxed">{inline(line)}</p>);
    i++;
  }
  return <div className="text-ink [overflow-wrap:anywhere]">{out}</div>;
}
