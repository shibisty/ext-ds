import { useMemo, useState } from 'react';
import { createResolver, seededRng } from '@/shared/template';
import type { FormProfile } from '@/shared/types';
import { CommitInput } from '@/ui/CommitInput';
import { downloadJson, pickJson } from '@/ui/files';
import type { FormsCtl } from './FormsSection';
import { t } from '@/shared/i18n';

const newId = () => crypto.randomUUID();

export function ProfilesPanel({ forms }: { forms: FormsCtl }) {
  const { state, update } = forms;
  const [editId, setEditId] = useState(state.activeProfileId);
  const [seed, setSeed] = useState(1);
  const [msg, setMsg] = useState<{ type: 'error' | 'info'; text: string } | null>(null);
  const profile = state.profiles.find((p) => p.id === editId) ?? state.profiles[0];

  const patchProfile = (fn: (p: FormProfile) => FormProfile) =>
    update((s) => ({ ...s, profiles: s.profiles.map((p) => (p.id === profile.id ? fn(p) : p)) }));

  // One resolver for all rows: variables are evaluated once, as in a real fill.
  const preview = useMemo(() => {
    const vars = Object.fromEntries(profile.variables.filter((v) => v.name.trim()).map((v) => [v.name.trim(), v.value]));
    const r = createResolver({ vars, rng: seededRng(seed) });
    return (name: string) => r.render(`{{${name}}}`);
  }, [profile, seed]);

  const add = () => {
    const a = window.prompt(t('Name of the new profile'), t('New profile'));
    if (!a?.trim()) return;
    const p: FormProfile = { id: newId(), name: a.trim(), variables: [{ name: 'email', value: '{{random.email}}' }] };
    update((s) => ({ ...s, profiles: [...s.profiles, p] }));
    setEditId(p.id);
  };
  const duplicate = () => {
    const p: FormProfile = { ...profile, id: newId(), name: `${profile.name} ${t('(copy)')}`, variables: profile.variables.map((v) => ({ ...v })) };
    update((s) => ({ ...s, profiles: [...s.profiles, p] }));
    setEditId(p.id);
  };
  const remove = () => {
    if (state.profiles.length < 2 || !confirm(t('Delete the profile "{name}"?', { name: profile.name }))) return;
    const rest = state.profiles.filter((p) => p.id !== profile.id);
    update((s) => ({ ...s, profiles: rest, activeProfileId: s.activeProfileId === profile.id ? rest[0].id : s.activeProfileId }));
    setEditId(rest[0].id);
  };

  const importProfiles = async () => {
    try {
      const json = await pickJson();
      if (json === null) return;
      const list = (Array.isArray(json) ? json : [json]) as FormProfile[];
      const ok = list.filter((p) => p && typeof p.name === 'string' && Array.isArray(p.variables));
      if (!ok.length) throw new Error(t('The file has no profiles'));
      const added = ok.map((p) => ({
        id: newId(), name: p.name,
        variables: p.variables.filter((v) => v && typeof v.name === 'string').map((v) => ({ name: v.name, value: String(v.value ?? '') })),
      }));
      update((s) => ({ ...s, profiles: [...s.profiles, ...added] }));
      setMsg({ type: 'info', text: t('Profiles imported: {n}', { n: added.length }) });
    } catch (e: any) { setMsg({ type: 'error', text: e.message }); }
  };

  return (
    <div>
      <div className="toolbar">
        <select className="grow" value={profile.id} onChange={(e) => setEditId(e.target.value)}>
          {state.profiles.map((p) => <option key={p.id} value={p.id}>{p.name}{p.id === state.activeProfileId ? ' ✓' : ''}</option>)}
        </select>
        <button onClick={add}>{t('+ New')}</button>
        <button onClick={duplicate}>{t('Duplicate')}</button>
        <button className="danger" disabled={state.profiles.length < 2} onClick={remove}>{t('Delete')}</button>
      </div>
      <div className="toolbar">
        <CommitInput className="grow" value={profile.name} placeholder={t('Profile name')} onCommit={(v) => v.trim() && patchProfile((p) => ({ ...p, name: v.trim() }))} />
        <button disabled={profile.id === state.activeProfileId} onClick={() => update((s) => ({ ...s, activeProfileId: profile.id }))}>
          {profile.id === state.activeProfileId ? t('Active') : t('Make active')}
        </button>
      </div>
      {msg && <div className={msg.type}>{msg.text}</div>}

      <div className="toolbar" style={{ marginTop: 10 }}>
        <strong className="grow">{t('Variables')}</strong>
        <button onClick={() => setSeed((n) => n + 1)} title={t('New sample values')} aria-label={t('New sample values')}>↻</button>
      </div>
      <table className="props"><tbody>
        {profile.variables.map((v, i) => (
          <tr key={i}>
            <td style={{ width: '30%' }}>
              <CommitInput mono value={v.name} placeholder={t('name')} onCommit={(n) => patchProfile((p) => ({ ...p, variables: p.variables.map((x, j) => (j === i ? { ...x, name: n.trim() } : x)) }))} />
            </td>
            <td>
              <CommitInput mono value={v.value} placeholder={t('value or template')} onCommit={(n) => patchProfile((p) => ({ ...p, variables: p.variables.map((x, j) => (j === i ? { ...x, value: n } : x)) }))} />
              {v.name.trim() && v.value.includes('{{') && <div className="muted" style={{ wordBreak: 'break-all' }}>→ {preview(v.name.trim())}</div>}
            </td>
            <td className="pact"><button aria-label={t('Delete')} className="danger" onClick={() => patchProfile((p) => ({ ...p, variables: p.variables.filter((_, j) => j !== i) }))}>✕</button></td>
          </tr>
        ))}
      </tbody></table>
      <button style={{ marginTop: 6 }} onClick={() => patchProfile((p) => ({ ...p, variables: [...p.variables, { name: '', value: '' }] }))}>{t('+ Variable')}</button>

      <div className="toolbar" style={{ marginTop: 10 }}>
        <button onClick={() => downloadJson(`${profile.name}.profile.json`, profile)}>{t('Export profile')}</button>
        <button onClick={() => downloadJson('form-profiles.json', state.profiles)}>{t('Export all')}</button>
        <button onClick={importProfiles}>{t('Import')}</button>
      </div>
      <div className="muted">
        {t('Variables may refer to each other:')} <code>{'{{firstName|lower}}.{{lastName|lower}}@example.com'}</code>.{' '}
        {t('A variable is evaluated once per fill, so')} <code>{'{{email}}'}</code> {t('is the same in every field.')}{' '}
        {t('Filters:')} <code>lower upper capitalize trim digits slug</code>.
      </div>
    </div>
  );
}
