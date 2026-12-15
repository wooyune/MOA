type Props = {
  screenId: string;
  title: string;
  notes?: string[];
};

/** 화면 개발 전 자리표시. 기능 정의서의 화면 ID와 이름을 보여준다. */
export default function PagePlaceholder({ screenId, title, notes = [] }: Props) {
  return (
    <section className="mx-auto w-full max-w-5xl px-4 py-6">
      <p className="text-xs font-semibold text-accent">{screenId}</p>
      <h1 className="mt-1 text-xl font-bold">{title}</h1>
      {notes.length > 0 && (
        <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-muted">
          {notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </section>
  );
}
