import { useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { brl, fmtDateTime } from '../../lib/format';
import { Badge, Btn, Empty, Field, Input, Modal, MoneyInput, MultiImageField, PageHeader, Pagination, Select, Spinner, Table, Tabs, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

const EMPTY = (store: string) => ({
  store, category_id: null as number | null, name: '', sku: '', description: '', additional_info: '', brand: '', material: '', size: '', color: '',
  price_cents: 0, promo_price_cents: null as number | null, cost_cents: 0, stock: 0, low_stock_threshold: 3, featured: false, active: true,
  images: [] as string[], main_image: 0, variants: [] as any[],
});

export default function Products({ store }: { store: 'barber' | 'shop' }) {
  const [q, setQ] = useState('');
  const [params, setParams] = useState({ q: '', category_id: '', status: '', page: 1 });
  const { data, reload } = useApi<any>(`/api/admin/products${qs({ store, ...params })}`);
  const cats = useApi<any[]>(`/api/admin/categories?store=${store}`);
  const [editing, setEditing] = useState<any>(null);
  const { run } = useAction();
  const confirm = useConfirm();
  const label = store === 'barber' ? 'Barber Shop' : 'Shop';

  const open = async (id?: number, duplicate = false) => {
    if (!id) return setEditing(EMPTY(store));
    const p = await run(() => api.get(`/api/admin/products/${id}`));
    if (!p) return;
    const v = { ...EMPTY(store), ...p, featured: !!p.featured, active: !!p.active, variants: p.variants.map((x: any) => ({ ...x, active: !!x.active })) };
    setEditing(duplicate ? { ...v, id: undefined, name: v.name + ' (cópia)', sku: v.sku + '-C', stock: 0, variants: v.variants.map((x: any) => ({ ...x, id: undefined, stock: 0 })), movements: [] } : v);
  };

  return (
    <>
      <PageHeader title={`Produtos — ${label}`} subtitle={store === 'barber' ? 'Máquinas, tesouras, navalhas e produtos profissionais.' : 'Roupas, cordões, relógios e acessórios.'} actions={<Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => open()}>Novo produto</Btn>} />
      <div className="mb-4 flex flex-wrap gap-2">
        <form className="relative" onSubmit={(e) => { e.preventDefault(); setParams({ ...params, q, page: 1 }); }}>
          <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
          <Input className="!w-64 !pl-8" placeholder="Nome, SKU ou marca" value={q} onChange={(e) => setQ(e.target.value)} />
        </form>
        <Select className="!w-auto" value={params.category_id} onChange={(e) => setParams({ ...params, category_id: e.target.value, page: 1 })}>
          <option value="">Todas as categorias</option>{cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </Select>
        <Select className="!w-auto" value={params.status} onChange={(e) => setParams({ ...params, status: e.target.value, page: 1 })}>
          <option value="">Todos</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option><option value="baixo">Estoque baixo</option><option value="promocao">Em promoção</option>
        </Select>
      </div>
      {!data ? <Spinner /> : data.items.length === 0 ? <Empty title="Nenhum produto" text="Cadastre produtos com várias fotos, variações e estoque." action={<Btn variant="primary" onClick={() => open()}>Cadastrar produto</Btn>} /> : (
        <>
          <Table head={['', 'Produto', 'Categoria', 'Preço', 'Estoque', 'Status', 'Ordem', '']}>
            {data.items.map((p: any, i: number) => (
              <tr key={p.id} className="hover:bg-white/[0.02]">
                <td className="w-14"><div className="size-11 overflow-hidden rounded bg-graphite">{p.image && <img src={p.image} alt="" className="h-full w-full object-cover" />}</div></td>
                <td><p className="font-medium">{p.name}</p><p className="text-xs text-smoke">SKU {p.sku} · {p.images_count} foto(s){p.variants_count ? ` · ${p.variants_count} variações` : ''}</p></td>
                <td className="text-ash">{p.category_name ?? '—'}</td>
                <td className="tabular-nums">{p.promo_price_cents != null ? <><span className="text-xs text-smoke line-through">{brl(p.price_cents)}</span><br />{brl(p.promo_price_cents)}</> : brl(p.price_cents)}</td>
                <td><Badge tone={p.stock === 0 ? 'danger' : p.stock <= p.low_stock_threshold ? 'warn' : 'muted'}>{p.stock} un</Badge></td>
                <td>
                  <Toggle checked={!!p.active} onChange={async (v) => { await run(() => api.patch(`/api/admin/products/${p.id}/active`, { active: v }), v ? 'Produto ativado.' : 'Produto desativado.'); reload(); }} />
                  {!!p.featured && <Badge tone="info">Destaque</Badge>}
                </td>
                <td>
                  <div className="flex">
                    <Btn size="sm" variant="subtle" aria-label="Subir" disabled={i === 0} onClick={async () => { const ids = data.items.map((x: any) => x.id); [ids[i], ids[i - 1]] = [ids[i - 1], ids[i]]; await run(() => api.post('/api/admin/products/reorder', { ids })); reload(); }}><ArrowUp className="size-3.5" /></Btn>
                    <Btn size="sm" variant="subtle" aria-label="Descer" disabled={i === data.items.length - 1} onClick={async () => { const ids = data.items.map((x: any) => x.id); [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]]; await run(() => api.post('/api/admin/products/reorder', { ids })); reload(); }}><ArrowDown className="size-3.5" /></Btn>
                  </div>
                </td>
                <td className="whitespace-nowrap text-right">
                  <Btn size="sm" variant="subtle" aria-label="Editar" onClick={() => open(p.id)}><Pencil className="size-3.5" /></Btn>
                  <Btn size="sm" variant="subtle" aria-label="Duplicar" onClick={() => open(p.id, true)}><Copy className="size-3.5" /></Btn>
                  <Btn size="sm" variant="subtle" aria-label="Excluir" onClick={async () => {
                    if (await confirm({ title: `Excluir "${p.name}"?`, text: 'Produtos já vendidos não podem ser excluídos — desative-os para preservar o histórico.', danger: true, confirm: 'Excluir' }) === false) return;
                    if (await run(() => api.del(`/api/admin/products/${p.id}`), 'Produto excluído.')) reload();
                  }}><Trash2 className="size-3.5 text-danger" /></Btn>
                </td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(page) => setParams({ ...params, page })} />
        </>
      )}
      {editing && <ProductForm value={editing} cats={cats.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    </>
  );
}

function ProductForm({ value, cats, onClose, onSaved }: { value: any; cats: any[]; onClose: () => void; onSaved: () => void }) {
  const [p, setP] = useState(value);
  const [tab, setTab] = useState<'dados' | 'fotos' | 'estoque' | 'historico'>('dados');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { run, busy } = useAction();
  const set = (k: string, v: any) => setP((o: any) => ({ ...o, [k]: v }));
  const hasVariants = p.variants.length > 0;

  const save = async () => {
    const e: Record<string, string> = {};
    if (p.name.trim().length < 2) e.name = 'Informe o nome.';
    if (!p.sku.trim()) e.sku = 'Informe o SKU.';
    if (p.price_cents <= 0) e.price = 'Informe o preço.';
    if (p.promo_price_cents != null && p.promo_price_cents >= p.price_cents) e.promo = 'Deve ser menor que o preço.';
    if (p.variants.some((v: any) => !v.name.trim())) e.variants = 'Toda variação precisa de um nome.';
    setErrors(e);
    if (Object.keys(e).length) return setTab(e.variants ? 'estoque' : 'dados');
    const body = {
      store: p.store, category_id: p.category_id ? Number(p.category_id) : null, name: p.name, sku: p.sku, description: p.description, additional_info: p.additional_info,
      brand: p.brand, material: p.material, size: p.size, color: p.color, price_cents: p.price_cents, promo_price_cents: p.promo_price_cents, cost_cents: p.cost_cents,
      stock: Number(p.stock), low_stock_threshold: Number(p.low_stock_threshold), featured: p.featured, active: p.active, images: p.images, main_image: p.main_image,
      variants: p.variants.map((v: any) => ({ id: v.id, name: v.name, size: v.size ?? '', color: v.color ?? '', sku: v.sku || null, price_cents: v.price_cents ?? null, stock: Number(v.stock), active: v.active })),
    };
    const r = await run(() => (p.id ? api.put(`/api/admin/products/${p.id}`, body) : api.post('/api/admin/products', body)), 'Produto salvo.');
    if (r) onSaved();
  };

  return (
    <Modal open onClose={onClose} wide="xl" title={p.id ? `Editar: ${value.name}` : 'Novo produto'} footer={<><Btn onClick={onClose}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={save}>Salvar produto</Btn></>}>
      <Tabs tabs={[{ key: 'dados', label: 'Dados e preço' }, { key: 'fotos', label: `Fotos (${p.images.length})` }, { key: 'estoque', label: 'Estoque e variações' }, ...(p.id ? [{ key: 'historico' as const, label: 'Movimentações' }] : [])]} value={tab} onChange={setTab} />
      {tab === 'dados' && (
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Nome *" error={errors.name} className="sm:col-span-2"><Input value={p.name} onChange={(e) => set('name', e.target.value)} aria-invalid={!!errors.name} /></Field>
          <Field label="SKU / código interno *" error={errors.sku}><Input value={p.sku} onChange={(e) => set('sku', e.target.value.toUpperCase())} aria-invalid={!!errors.sku} /></Field>
          <Field label="Categoria"><Select value={p.category_id ?? ''} onChange={(e) => set('category_id', e.target.value || null)}><option value="">Sem categoria</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select></Field>
          <Field label="Marca"><Input value={p.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
          <Field label="Material"><Input value={p.material} onChange={(e) => set('material', e.target.value)} /></Field>
          <Field label="Preço de venda *" error={errors.price}><MoneyInput value={p.price_cents} onChange={(v) => set('price_cents', v ?? 0)} /></Field>
          <Field label="Preço promocional" error={errors.promo} hint="Vazio = sem promoção"><MoneyInput allowEmpty value={p.promo_price_cents} onChange={(v) => set('promo_price_cents', v)} /></Field>
          <Field label="Custo unitário" hint="Para margem e relatórios"><MoneyInput value={p.cost_cents} onChange={(v) => set('cost_cents', v ?? 0)} /></Field>
          <Field label="Tamanho"><Input value={p.size} onChange={(e) => set('size', e.target.value)} /></Field>
          <Field label="Cor"><Input value={p.color} onChange={(e) => set('color', e.target.value)} /></Field>
          <div className="flex flex-col justify-end gap-2">
            <Toggle checked={p.active} onChange={(v) => set('active', v)} label="Publicado (ativo)" />
            <Toggle checked={p.featured} onChange={(v) => set('featured', v)} label="Destaque na página inicial" />
          </div>
          <Field label="Descrição completa" className="sm:col-span-3"><Textarea rows={5} value={p.description} onChange={(e) => set('description', e.target.value)} /></Field>
          <Field label="Informações adicionais" className="sm:col-span-3"><Textarea rows={2} value={p.additional_info} onChange={(e) => set('additional_info', e.target.value)} placeholder="Garantia, cuidados, voltagem..." /></Field>
        </div>
      )}
      {tab === 'fotos' && <MultiImageField value={p.images} onChange={(v) => set('images', v)} main={p.main_image} onMain={(i) => set('main_image', i)} />}
      {tab === 'estoque' && (
        <div className="space-y-4">
          {!hasVariants ? (
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="Estoque disponível" hint={p.id ? 'Alterações geram movimentação de ajuste. Para compras, use Estoque → Entrada.' : 'Estoque inicial.'}><Input type="number" min={0} value={p.stock} onChange={(e) => set('stock', e.target.value)} /></Field>
              <Field label="Alerta de estoque baixo (≤)"><Input type="number" min={0} value={p.low_stock_threshold} onChange={(e) => set('low_stock_threshold', e.target.value)} /></Field>
            </div>
          ) : <Field label="Alerta de estoque baixo (≤)" className="max-w-xs"><Input type="number" min={0} value={p.low_stock_threshold} onChange={(e) => set('low_stock_threshold', e.target.value)} /></Field>}
          <div>
            <p className="mb-2 text-sm font-medium">Variações {hasVariants && <span className="text-xs text-smoke">(o estoque do produto passa a ser a soma das variações)</span>}</p>
            {errors.variants && <p className="mb-2 text-xs text-danger">{errors.variants}</p>}
            {hasVariants && (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="text-left text-[0.68rem] uppercase text-smoke"><tr><th className="pb-1">Nome *</th><th>Tamanho</th><th>Cor</th><th>SKU</th><th>Preço próprio</th><th>Estoque</th><th>Ativa</th><th /></tr></thead>
                  <tbody>
                    {p.variants.map((v: any, i: number) => {
                      const up = (k: string, val: any) => set('variants', p.variants.map((x: any, j: number) => (j === i ? { ...x, [k]: val } : x)));
                      return (
                        <tr key={i} className="[&_td]:py-1 [&_td]:pr-2">
                          <td><Input value={v.name} placeholder="Ex.: M / Preto" onChange={(e) => up('name', e.target.value)} /></td>
                          <td><Input className="!w-20" value={v.size ?? ''} onChange={(e) => up('size', e.target.value)} /></td>
                          <td><Input className="!w-24" value={v.color ?? ''} onChange={(e) => up('color', e.target.value)} /></td>
                          <td><Input className="!w-28" value={v.sku ?? ''} onChange={(e) => up('sku', e.target.value)} /></td>
                          <td className="w-32"><MoneyInput allowEmpty value={v.price_cents ?? null} onChange={(c) => up('price_cents', c)} /></td>
                          <td><Input className="!w-20" type="number" min={0} value={v.stock} onChange={(e) => up('stock', e.target.value)} /></td>
                          <td><Toggle checked={v.active} onChange={(x) => up('active', x)} /></td>
                          <td><Btn size="sm" variant="subtle" aria-label="Remover variação" onClick={() => set('variants', p.variants.filter((_: any, j: number) => j !== i))}><Trash2 className="size-3.5" /></Btn></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <Btn size="sm" className="mt-2" icon={<Plus className="size-3.5" />} onClick={() => set('variants', [...p.variants, { name: '', size: '', color: '', sku: '', price_cents: null, stock: 0, active: true }])}>Adicionar variação</Btn>
          </div>
        </div>
      )}
      {tab === 'historico' && (
        p.movements?.length ? (
          <ul className="divide-y divide-white/[0.05] text-sm">
            {p.movements.map((m: any) => <li key={m.id} className="flex justify-between gap-3 py-1.5"><span>{fmtDateTime(m.at)} · {m.reason}{m.variant_name ? ` · ${m.variant_name}` : ''} {m.ref_type === 'pedido' && `(pedido #${m.ref_id})`} <span className="text-smoke">{m.user_name ?? ''} {m.notes}</span></span><span className={`tabular-nums ${m.delta > 0 ? 'text-ok' : 'text-danger'}`}>{m.delta > 0 ? '+' : ''}{m.delta}</span></li>)}
          </ul>
        ) : <p className="text-sm text-smoke">Sem movimentações.</p>
      )}
    </Modal>
  );
}
