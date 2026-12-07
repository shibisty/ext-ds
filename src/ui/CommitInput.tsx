import { useEffect, useState } from 'react';

/** Text field: edits stay local and are committed on Enter/blur (Esc reverts). */
export function CommitInput({ value, onCommit, placeholder, list, mono, className, title }: {
  value: string; onCommit: (v: string) => void; placeholder?: string; list?: string; mono?: boolean; className?: string; title?: string;
}) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      className={className}
      style={mono ? { fontFamily: 'ui-monospace, monospace', fontSize: 12 } : undefined}
      value={v}
      placeholder={placeholder}
      list={list}
      title={title}
      spellCheck={false}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onCommit(v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') { setV(value); e.currentTarget.blur(); }
      }}
    />
  );
}
