import { useState } from 'react';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api';
import { Badge, Btn, Card, Field, Input, Modal, PageHeader, Spinner, Toggle, useAction, useApi, useConfirm } from '../ui';

export default function Categories() {
  const { data, reload } = useApi<any[]>('/api/admin/categories');
  const [edit, setEdit] = useState<any>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();
  if (!data) return <Spinner />;
  return (
    <>
      <PageHeader title="Categorias" subtitle="Barber Shop e Shop possuem categorias independentes." />
      <div className="grid gap-6 lg:grid-cols-2">
        {(['barber', 'shop'] as const).map((store) => {
          const list = data.filter((c) => c.store === store);
          return (
            <Card key={store} title={store === 'barber' ? 'Barber Shop' : 'Shop'} actions={<Btn size="sm" variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setEdit({ store, name: '', description: '', active: true })}>Nova</Btn>}>
              <ul className="divide-y divide-white/[0.05]">
                {list.map((c, i) => (
                  <li key={c.id} className="flex items-center gap-2 py-2 text-sm">
                    <div className="flex flex-col">
                      <button aria-label="Subir" disabled={i === 0} className="text-smoke disabled:opacity-20" onClick={async () => { const ids = list.map((x) => x.id); [ids[i], ids[i - 1]] = [ids[i - 1], ids[i]]; await run(() => api.post('/api/admin/categories/reorder', { ids })); reload(); }}><ArrowUp className="size-3.5" /></button>
                      <button aria-label="Descer" disabled={i === list.length - 1} className="text-smoke disabled:opacity-20" onClick={async () => { const ids = list.map((x) => x.id); [ids[i], ids[i + 1]] = [ids[i + 1], ids[i]]; await run(() => api.post('/api/admin/categories/reorder', { ids })); reload(); }}><ArrowDown className="size-3.5" /></button>
                    </div>
                    <span className="flex-1">{c.name} {!c.active && <Badge>Inativa</Badge>}</span>
                    <span className="text-xs text-smoke">{c.products} produto(s)</span>
                    <Btn size="sm" variant="subtle" aria-label="Editar" onClick={() => setEdit({ ...c, active: !!c.active })}><Pencil className="size-3.5" /></Btn>
                    <Btn size="sm" variant="subtle" aria-label="Excluir" onClick={async () => {
                      if (await confirm({ title: `Excluir a categoria "${c.name}"?`, danger: true, confirm: 'Excluir' }) === false) return;
                      if (await run(() => api.del(`/api/admin/categories/${c.id}`), 'Categoria excluída.')) reload();
                    }}><Trash2 className="size-3.5 text-danger" /></Btn>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={edit.id ? 'Editar categoria' : 'Nova categoria'} footer={<><Btn onClick={() => setEdit(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          const body = { store: edit.store, name: edit.name, description: edit.description ?? '', active: edit.active };
          if (await run(() => (edit.id ? api.put(`/api/admin/categories/${edit.id}`, body) : api.post('/api/admin/categories', body)), 'Categoria salva.')) { setEdit(null); reload(); }
        }}>Salvar</Btn></>}>
          <div className="space-y-3">
            <Field label="Nome"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="Descrição"><Input value={edit.description ?? ''} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Ativa" />
          </div>
        </Modal>
      )}
    </>
  );
}
