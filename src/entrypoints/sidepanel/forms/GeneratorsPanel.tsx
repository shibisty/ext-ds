import { useState } from 'react';
import { GENERATORS, runGenerator } from '@/shared/generators';
import { t } from '@/shared/i18n';

function Sample({ example }: { example: string }) {
  const m = /^\{\{([\w.]+)(?:\(([^)]*)\))?\}\}$/.exec(example);
  return <>{m ? runGenerator(m[1], m[2], Math.random) : ''}</>;
}

export function GeneratorsPanel() {
  const [n, setN] = useState(0);
  const [copied, setCopied] = useState<string | null>(null);
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(text); setTimeout(() => setCopied(null), 900); } catch { /* the clipboard is unavailable */ }
  };

  return (
    <div>
      <div className="toolbar">
        <span className="muted grow">{t('Click a row to copy the template. Arguments go in parentheses:')} <code>{'{{random.int(1,10)}}'}</code>, {t('the language:')} <code>(ru)</code>.</span>
        <button onClick={() => setN(n + 1)} title={t('New samples')} aria-label={t('New samples')}>↻</button>
      </div>
      <table className="grid" key={n} style={{ tableLayout: 'auto' }}>
        <thead><tr><th>{t('Template')}</th><th>{t('Sample')}</th></tr></thead>
        <tbody>
          {Object.entries(GENERATORS).map(([name, g]) => (
            <tr key={name} onClick={() => copy(g.example)} title={t(g.doc)}>
              <td style={{ whiteSpace: 'normal' }}>
                <code>{copied === g.example ? t('✓ copied') : g.example}</code>
                <div className="muted">{t(g.doc)}</div>
              </td>
              <td className="muted" style={{ whiteSpace: 'normal', wordBreak: 'break-all' }}><Sample example={g.example} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="muted" style={{ marginTop: 8 }}>
        {t('Filters:')} <code>{'{{firstName|lower}}'}</code> — <code>lower upper capitalize trim digits slug</code>.<br />
        {t('Special field values:')} <code>@random</code> ({t('a random option of a list / radio group')}), <code>true</code> / <code>false</code> ({t('checkbox')}).
      </div>
    </div>
  );
}
