import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { brl } from '../../lib/format';
import { Badge, Btn, Empty, Field, ImageField, Input, Modal, MoneyInput, MultiImageField, PageHeader, Select, Spinner, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

const EMPTY = { name: '', kind: 'servico', finance_category: 'Cortes', description: '', includes: [] as string[], price_cents: 0, promo_price_cents: null as number | null, duration_min: 30, cover_url: '', images: [] as string[], professional_ids: [] as number[], availability_note: '', featured: false, active: true };

export default function ServicesAdmin() {
  const { data, reload } = useApi<any[]>('/api/admin/services');
  const pros = useApi<any[]>('/api/admin/professionals');
  const meta = useApi<any>('/api/admin/finance/meta');
  const [editing, setEditing] = useState<any>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();

  const move = async (i: number, d: number) => {
    if (!data) return;
    const ids = data.map((s) => s.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    await run(() => api.post('/api/admin/services/reorder', { ids }));
    reload();
  };

  const save = async () => {
    const { id, includesText: _t, appointments: _a, professionals: _p, slug: _s, ...body } = editing;
    const r = await run(() => (id ? api.put(`/api/admin/services/${id}`, body) : api.post('/api/admin/services', body)), 'Serviço salvo. O site já mostra os novos dados.');
    if (r) { setEditing(null); reload(); }
  };

  return (
    <>
      <PageHeader title="Serviços e planos" subtitle="Preços, durações e imagens publicados automaticamente na landing page." actions={<Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setEditing({ ...EMPTY })}>Novo serviço</Btn>} />
      {!data ? <Spinner /> : data.length === 0 ? <Empty title="Nenhum serviço" /> : (
        <ul className="space-y-2">
          {data.map((s, i) => (
            <li key={s.id} className="flex items-center gap-3 rounded-lg border border-white/[0.07] bg-coal p-3">
              <div className="flex flex-col">
                <button aria-label="Subir" disabled={i === 0} onClick={() => move(i, -1)} className="text-smoke hover:text-bone disabled:opacity-20"><ArrowUp className="size-4" /></button>
                <button aria-label="Descer" disabled={i === data.length - 1} onClick={() => move(i, 1)} className="text-smoke hover:text-bone disabled:opacity-20"><ArrowDown className="size-4" /></button>
              </div>
              <div className="size-14 shrink-0 overflow-hidden rounded bg-graphite">{s.cover_url && <img src={s.cover_url} alt="" className="h-full w-full object-cover" />}</div>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">{s.name} {s.kind === 'plano' && <Badge tone="accent">Plano</Badge>} {!!s.featured && <Badge tone="info">Destaque</Badge>} {!s.active && <Badge>Inativo</Badge>}</p>
                <p className="text-xs text-ash">{s.duration_min} min · {s.professionals.map((p: any) => p.name).join(', ') || 'Todos os profissionais'} · {s.appointments} agendamento(s)</p>
              </div>
              <div className="text-right">
                {s.promo_price_cents != null && <p className="text-xs text-smoke line-through">{brl(s.price_cents)}</p>}
                <p className="font-semibold tabular-nums">{brl(s.promo_price_cents ?? s.price_cents)}</p>
              </div>
              <Btn size="sm" icon={<Pencil className="size-3.5" />} onClick={() => setEditing({ ...EMPTY, ...s, featured: !!s.featured, active: !!s.active, cover_url: s.cover_url ?? '', professional_ids: s.professionals.map((p: any) => p.id) })}>Editar</Btn>
              <Btn size="sm" variant="danger" aria-label="Excluir" onClick={async () => {
                if (await confirm({ title: `Excluir "${s.name}"?`, text: 'Serviços com histórico não podem ser excluídos — desative-os.', danger: true, confirm: 'Excluir' }) === false) return;
                if (await run(() => api.del(`/api/admin/services/${s.id}`), 'Serviço excluído.')) reload();
              }}><Trash2 className="size-3.5" /></Btn>
            </li>
          ))}
        </ul>
      )}

      {editing && (
        <Modal open onClose={() => setEditing(null)} wide title={editing.id ? 'Editar serviço' : 'Novo serviço'} footer={<><Btn onClick={() => setEditing(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={save}>Salvar</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome *"><Input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></Field>
            <Field label="Tipo"><Select value={editing.kind} onChange={(e) => setEditing({ ...editing, kind: e.target.value })}><option value="servico">Serviço</option><option value="plano">Plano / combo</option></Select></Field>
            <Field label="Preço *"><MoneyInput value={editing.price_cents} onChange={(v) => setEditing({ ...editing, price_cents: v ?? 0 })} /></Field>
            <Field label="Preço promocional (opcional)" hint="Deixe vazio para não usar promoção."><MoneyInput allowEmpty value={editing.promo_price_cents} onChange={(v) => setEditing({ ...editing, promo_price_cents: v })} /></Field>
            <Field label="Duração (minutos) *"><Input type="number" min={5} max={480} step={5} value={editing.duration_min} onChange={(e) => setEditing({ ...editing, duration_min: Number(e.target.value) })} /></Field>
            <Field label="Categoria financeira" hint="Usada ao gerar a receita do atendimento.">
              <Select value={editing.finance_category} onChange={(e) => setEditing({ ...editing, finance_category: e.target.value })}>
                {meta.data?.categories.filter((c: any) => c.type === 'receita').map((c: any) => <option key={c.id}>{c.name}</option>)}
              </Select>
            </Field>
            <Field label="Descrição" className="sm:col-span-2"><Textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></Field>
            <Field label="Itens inclusos (um por linha)" className="sm:col-span-2"><Textarea value={editing.includesText ?? editing.includes.join('\n')} onChange={(e) => setEditing({ ...editing, includesText: e.target.value, includes: e.target.value.split('\n').map((x) => x.trim()).filter(Boolean) })} /></Field>
            <Field label="Disponibilidade (texto opcional)" className="sm:col-span-2"><Input placeholder="Ex.: somente de terça a sábado" value={editing.availability_note} onChange={(e) => setEditing({ ...editing, availability_note: e.target.value })} /></Field>
            <div className="sm:col-span-2">
              <p className="mb-1 text-xs font-medium text-ash">Profissionais que realizam (nenhum marcado = todos)</p>
              <div className="flex flex-wrap gap-3">
                {pros.data?.map((p) => (
                  <label key={p.id} className="flex items-center gap-2 text-sm">
                    <input type="checkbox" className="accent-[var(--color-accent)]" checked={editing.professional_ids.includes(p.id)} onChange={(e) => setEditing({ ...editing, professional_ids: e.target.checked ? [...editing.professional_ids, p.id] : editing.professional_ids.filter((x: number) => x !== p.id) })} />
                    {p.name}{!p.active && ' (inativo)'}
                  </label>
                ))}
              </div>
            </div>
            <div><ImageField label="Imagem de capa" value={editing.cover_url} onChange={(url) => setEditing({ ...editing, cover_url: url })} /></div>
            <div><p className="mb-1 text-xs font-medium text-ash">Galeria do serviço</p><MultiImageField value={editing.images} onChange={(images) => setEditing({ ...editing, images })} /></div>
            <div className="flex flex-wrap gap-6 sm:col-span-2">
              <Toggle checked={editing.active} onChange={(v) => setEditing({ ...editing, active: v })} label="Ativo (aparece no site e no agendamento)" />
              <Toggle checked={editing.featured} onChange={(v) => setEditing({ ...editing, featured: v })} label="Destacar no site" />
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
