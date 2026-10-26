import { useEffect, useState, type ReactNode } from 'react';
import { Eye, Plus, Rocket, Save, Trash2, Undo2 } from 'lucide-react';
import { api } from '../lib/api';
import { Badge, Btn, Card, Field, ImageField, Input, MultiImageField, Select, Spinner, Textarea, Toggle, useAction, useApi, useConfirm } from './ui';

export type FieldSpec =
  | { key: string; label: string; type: 'text' | 'textarea' | 'url'; hint?: string; placeholder?: string; wide?: boolean }
  | { key: string; label: string; type: 'image' | 'video'; hint?: string }
  | { key: string; label: string; type: 'images'; hint?: string }
  | { key: string; label: string; type: 'color'; hint?: string }
  | { key: string; label: string; type: 'toggle'; hint?: string }
  | { key: string; label: string; type: 'select'; options: [string, string][]; hint?: string }
  | { key: string; label: string; type: 'range'; min: number; max: number; step: number; unit?: string; hint?: string }
  | { key: string; label: string; type: 'pairs'; hint?: string };

export interface SectionSpec { key: string; title: string; description?: string; fields: FieldSpec[] }

interface Sections { [k: string]: { draft: any; published: any; changed: boolean; published_at: string } }

/** Editor de conteúdo com rascunho → pré-visualização → publicação. */
export function useSiteContent() {
  const api_ = useApi<{ sections: Sections; pending: boolean }>('/api/admin/site/content');
  return api_;
}

export function PublishBar({ pending, onDone, previewQuery = '' }: { pending: boolean; onDone: () => void; previewQuery?: string }) {
  const { run, busy } = useAction();
  const confirm = useConfirm();
  return (
    <div className={`sticky top-14 z-10 mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-4 py-3 backdrop-blur lg:top-2 ${pending ? 'border-warn/40 bg-warn/10' : 'border-white/[0.07] bg-coal/90'}`}>
      <p className="text-sm">{pending ? <><Badge tone="warn">Rascunho</Badge> <span className="ml-1 text-ash">Há alterações salvas que ainda não estão no site público.</span></> : <span className="text-ash">Tudo publicado. O site público está atualizado.</span>}</p>
      <div className="flex flex-wrap gap-2">
        <Btn size="sm" icon={<Eye className="size-3.5" />} onClick={() => window.open(`/?preview=1${previewQuery}`, '_blank', 'noopener')}>Pré-visualizar rascunho</Btn>
        {pending && <Btn size="sm" icon={<Undo2 className="size-3.5" />} onClick={async () => {
          if (await confirm({ title: 'Descartar rascunho?', text: 'As alterações não publicadas serão perdidas.', danger: true, confirm: 'Descartar' }) === false) return;
          if (await run(() => api.post('/api/admin/site/discard'), 'Rascunho descartado.')) onDone();
        }}>Descartar</Btn>}
        <Btn size="sm" variant="primary" disabled={!pending} loading={busy} icon={<Rocket className="size-3.5" />} onClick={async () => {
          if (await run(() => api.post('/api/admin/site/publish'), 'Publicado! O site já exibe as alterações.')) onDone();
        }}>Publicar</Btn>
      </div>
    </div>
  );
}

export function SectionForm({ spec, section, onSaved, extra }: { spec: SectionSpec; section: Sections[string]; onSaved: () => void; extra?: ReactNode }) {
  const [v, setV] = useState<any>(section.draft);
  const [dirty, setDirty] = useState(false);
  const { run, busy } = useAction();
  useEffect(() => { setV(section.draft); setDirty(false); }, [section.draft]);
  const set = (k: string, val: any) => { setV((o: any) => ({ ...o, [k]: val })); setDirty(true); };
  const pub = section.published;

  return (
    <Card title={<span className="flex items-center gap-2">{spec.title} {section.changed && <Badge tone="warn">Rascunho</Badge>} {dirty && <Badge tone="info">Não salvo</Badge>}</span>}
      actions={<Btn size="sm" variant="primary" disabled={!dirty} loading={busy} icon={<Save className="size-3.5" />} onClick={async () => {
        if (await run(() => api.put(`/api/admin/site/content/${spec.key}`, { value: v }), 'Rascunho salvo. Use "Pré-visualizar" ou "Publicar".')) { setDirty(false); onSaved(); }
      }}>Salvar rascunho</Btn>}>
      {spec.description && <p className="mb-4 text-xs text-smoke">{spec.description}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {spec.fields.map((f) => {
          const val = v?.[f.key];
          switch (f.type) {
            case 'text': case 'url':
              return <Field key={f.key} label={f.label} hint={f.hint} className={f.wide ? 'md:col-span-2' : ''}><Input value={val ?? ''} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} /></Field>;
            case 'textarea':
              return <Field key={f.key} label={f.label} hint={f.hint} className="md:col-span-2"><Textarea rows={4} value={val ?? ''} onChange={(e) => set(f.key, e.target.value)} /></Field>;
            case 'image': case 'video':
              return <div key={f.key}><ImageField label={f.label} accept={f.type === 'video' ? 'video/mp4,video/webm' : 'image/*'} value={val ?? ''} published={pub?.[f.key] ?? ''} onChange={(u) => set(f.key, u)} />{f.hint && <p className="mt-1 text-[0.7rem] text-smoke">{f.hint}</p>}</div>;
            case 'images':
              return <div key={f.key} className="md:col-span-2"><p className="mb-1 text-xs font-medium text-ash">{f.label}</p><MultiImageField value={val ?? []} onChange={(x) => set(f.key, x)} max={8} />{f.hint && <p className="mt-1 text-[0.7rem] text-smoke">{f.hint}</p>}</div>;
            case 'color':
              return (
                <Field key={f.key} label={f.label} hint={f.hint}>
                  <div className="flex gap-2"><input type="color" aria-label={f.label} value={val} onChange={(e) => set(f.key, e.target.value)} className="h-9 w-12 cursor-pointer rounded border border-white/10 bg-transparent" /><Input value={val} onChange={(e) => set(f.key, e.target.value)} className="font-mono" /></div>
                </Field>
              );
            case 'toggle':
              return <div key={f.key}><Toggle checked={!!val} onChange={(x) => set(f.key, x)} label={f.label} />{f.hint && <p className="mt-1 pl-11 text-[0.7rem] text-smoke">{f.hint}</p>}</div>;
            case 'select':
              return <Field key={f.key} label={f.label} hint={f.hint}><Select value={val} onChange={(e) => set(f.key, e.target.value)}>{f.options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></Field>;
            case 'range':
              return (
                <Field key={f.key} label={`${f.label}: ${f.unit === 's' ? (val / 1000).toFixed(1) + ' s' : val}`} hint={f.hint}>
                  <input type="range" min={f.min} max={f.max} step={f.step} value={val} onChange={(e) => set(f.key, Number(e.target.value))} className="w-full accent-[var(--color-accent)]" />
                </Field>
              );
            case 'pairs':
              return (
                <div key={f.key} className="md:col-span-2">
                  <p className="mb-2 text-xs font-medium text-ash">{f.label}</p>
                  <ul className="space-y-2">
                    {(val ?? []).map((p: any, i: number) => (
                      <li key={i} className="flex gap-2">
                        <Input className="!w-1/3" placeholder="Título" value={p.title} onChange={(e) => set(f.key, val.map((x: any, k: number) => (k === i ? { ...x, title: e.target.value } : x)))} />
                        <Input placeholder="Texto" value={p.text} onChange={(e) => set(f.key, val.map((x: any, k: number) => (k === i ? { ...x, text: e.target.value } : x)))} />
                        <Btn size="sm" variant="subtle" aria-label="Remover" onClick={() => set(f.key, val.filter((_: any, k: number) => k !== i))}><Trash2 className="size-3.5" /></Btn>
                      </li>
                    ))}
                  </ul>
                  {(val?.length ?? 0) < 6 && <Btn size="sm" className="mt-2" icon={<Plus className="size-3.5" />} onClick={() => set(f.key, [...(val ?? []), { title: '', text: '' }])}>Adicionar</Btn>}
                </div>
              );
          }
        })}
      </div>
      {extra}
    </Card>
  );
}

export function SectionsPage({ specs, previewQuery }: { specs: SectionSpec[]; previewQuery?: string }) {
  const { data, reload } = useSiteContent();
  if (!data) return <Spinner />;
  return (
    <>
      <PublishBar pending={data.pending} onDone={reload} previewQuery={previewQuery} />
      <div className="space-y-6">
        {specs.map((s) => data.sections[s.key] && <SectionForm key={s.key} spec={s} section={data.sections[s.key]} onSaved={reload} />)}
      </div>
    </>
  );
}
