import { useMemo, useState } from 'react';
import { exportPlaywright } from '@/shared/playwrightExport';
import type { TestScenario } from '@/shared/types';
import { downloadText } from '@/ui/files';
import { t } from '@/shared/i18n';

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9а-яёіїєґ]+/gi, '-').replace(/^-+|-+$/g, '') || 'test';

export function ExportPanel({ scenario, vars, onClose }: { scenario: TestScenario; vars: Record<string, string>; onClose: () => void }) {
  const [mode, setMode] = useState<'smart' | 'css'>('smart');
  const [copied, setCopied] = useState(false);
  const code = useMemo(() => exportPlaywright(scenario, { locators: mode, vars, rng: Math.random }), [scenario, mode, vars]);

  return (
    <div className="panel">
      <div className="toolbar">
        <strong className="grow">{t('Export to Playwright')}</strong>
        <button onClick={onClose}>{t('Close')}</button>
      </div>
      <label className="field inline">
        {t('Locators:')}
        <select value={mode} onChange={(e) => setMode(e.target.value as 'smart' | 'css')}>
          <option value="smart">{t('smart (getByTestId / getByLabel / getByRole)')}</option>
          <option value="css">{t('CSS selectors only')}</option>
        </select>
      </label>
      <textarea readOnly value={code} spellCheck={false} style={{ minHeight: 220, whiteSpace: 'pre' }} onFocus={(e) => e.currentTarget.select()} />
      <div className="toolbar" style={{ marginTop: 6 }}>
        <button className="primary" onClick={async () => { try { await navigator.clipboard.writeText(code); setCopied(true); setTimeout(() => setCopied(false), 1000); } catch { /* the clipboard is unavailable */ } }}>{copied ? t('✓ copied') : t('Copy')}</button>
        <button onClick={() => downloadText(`${slug(scenario.name)}.spec.ts`, code, 'text/plain')}>{t('Download .spec.ts')}</button>
      </div>
      <div className="muted">
        {t('Template values ({{email}}) are substituted at export time. "Smart" locators are used only where they were unique while recording;')}{' '}
        {t('if Playwright complains about ambiguity (strict mode), switch to CSS. Run:')} <code>npx playwright test</code>.
      </div>
    </div>
  );
}
