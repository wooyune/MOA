import type { HelpItem } from "@/lib/guide";

export default function HelpSteps({ item }: { item: HelpItem }) {
  return (
    <ol className="flex list-decimal flex-col gap-1.5 pl-5 text-body">
      {item.steps.map((s) => (
        <li key={s}>{s}</li>
      ))}
    </ol>
  );
}
