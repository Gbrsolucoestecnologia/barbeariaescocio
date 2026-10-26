import { useEffect, useState } from 'react';
import { CheckCircle2, Copy, KeyRound, LogOut, Pencil, Plus, Search, XCircle } from 'lucide-react';
import { api, qs } from '../../lib/api';
import { fmtDateTime } from '../../lib/format';
import { useToast } from '../../lib/toast';
import { useAuth } from '../auth';
import { Badge, Btn, Card, Field, Input, Modal, MoneyInput, PageHeader, Pagination, Select, Spinner, Table, Tabs, Textarea, Toggle, useAction, useApi, useConfirm } from '../ui';

type Tab = 'gerais' | 'loja' | 'usuarios' | 'perfis' | 'integracoes' | 'auditoria';

export default function SettingsPage() {
  const { can } = useAuth();
  const tabs = [
    ...(can('settings.manage') ? [{ key: 'gerais' as Tab, label: 'Gerais' }, { key: 'loja' as Tab, label: 'Loja e entrega' }, { key: 'integracoes' as Tab, label: 'Integrações' }] : []),
    ...(can('users.manage') ? [{ key: 'usuarios' as Tab, label: 'Usuários' }, { key: 'perfis' as Tab, label: 'Perfis e permissões' }] : []),
    ...(can('audit.view') ? [{ key: 'auditoria' as Tab, label: 'Auditoria' }] : []),
  ];
  const [tab, setTab] = useState<Tab>(tabs[0]?.key ?? 'gerais');
  return (
    <>
      <PageHeader title="Configurações" />
      <Tabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'gerais' && <General />}
      {tab === 'loja' && <StoreSettings />}
      {tab === 'integracoes' && <Integrations />}
      {tab === 'usuarios' && <Users />}
      {tab === 'perfis' && <Roles />}
      {tab === 'auditoria' && <Audit />}
    </>
  );
}

function General() {
  const { data, reload } = useApi<any>('/api/admin/settings');
  const tz = useApi<string[]>('/api/admin/settings/timezones');
  const [b, setB] = useState<any>(null);
  const { run, busy } = useAction();
  useEffect(() => { if (data) setB(data.business); }, [data]);
  if (!b) return <Spinner />;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title="Operação" actions={<Btn size="sm" variant="primary" loading={busy} onClick={async () => { if (await run(() => api.put('/api/admin/settings/business', b), 'Configurações salvas.')) reload(); }}>Salvar</Btn>}>
        <div className="space-y-4">
          <Field label="Fuso horário da barbearia" hint="Define o 'hoje' do agendamento e todos os horários."><Select value={b.timezone} onChange={(e) => setB({ ...b, timezone: e.target.value })}>{(tz.data ?? [b.timezone]).map((t) => <option key={t}>{t}</option>)}</Select></Field>
          <Field label="Moeda"><Select value={b.currency} disabled><option value="BRL">Real (BRL)</option></Select></Field>
          <Field label="Regras de cancelamento"><Textarea value={b.cancellationPolicy} onChange={(e) => setB({ ...b, cancellationPolicy: e.target.value })} /></Field>
          <Field label="Políticas de atendimento"><Textarea value={b.servicePolicy} onChange={(e) => setB({ ...b, servicePolicy: e.target.value })} /></Field>
        </div>
      </Card>
      <div className="space-y-6">
        <Card title="Preferências de notificação">
          <div className="space-y-3">
            <Field label="E-mail para avisos" hint="Requer SMTP configurado no servidor (ver Integrações)."><Input type="email" value={b.notifyEmail} onChange={(e) => setB({ ...b, notifyEmail: e.target.value })} /></Field>
            <Toggle checked={b.notifyOnBooking} onChange={(v) => setB({ ...b, notifyOnBooking: v })} label="Avisar a cada novo agendamento online" />
            <Toggle checked={b.notifyOnOrder} onChange={(v) => setB({ ...b, notifyOnOrder: v })} label="Avisar a cada novo pedido" />
          </div>
        </Card>
        <Card title="Identidade, endereço e contatos">
          <p className="text-sm text-ash">Nome, logotipo, cores, endereço, telefone, Instagram e WhatsApp ficam em <a href="/admin/site" className="text-accent">Editar Site</a>, com pré-visualização antes de publicar. Horários e intervalos de agendamento em <a href="/admin/horarios" className="text-accent">Horários e Funcionamento</a>.</p>
        </Card>
      </div>
    </div>
  );
}

function StoreSettings() {
  const { data, reload } = useApi<any>('/api/admin/settings');
  const [s, setS] = useState<any>(null);
  const { run, busy } = useAction();
  useEffect(() => { if (data) setS(data.store); }, [data]);
  if (!s) return <Spinner />;
  return (
    <Card title="Vendas, entrega e formas de finalização" actions={<Btn size="sm" variant="primary" loading={busy} onClick={async () => { if (await run(() => api.put('/api/admin/settings/store', s), 'Configurações da loja salvas.')) reload(); }}>Salvar</Btn>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Toggle checked={s.pickupEnabled} onChange={(v) => setS({ ...s, pickupEnabled: v })} label="Retirada na barbearia" />
        <Toggle checked={s.deliveryEnabled} onChange={(v) => setS({ ...s, deliveryEnabled: v })} label="Entrega" />
        {s.deliveryEnabled && <>
          <Field label="Taxa de entrega"><MoneyInput value={s.deliveryFeeCents} onChange={(v) => setS({ ...s, deliveryFeeCents: v ?? 0 })} /></Field>
          <Field label="Frete grátis acima de" hint="0 = sem frete grátis"><MoneyInput value={s.freeShippingAboveCents} onChange={(v) => setS({ ...s, freeShippingAboveCents: v ?? 0 })} /></Field>
          <Field label="Observação sobre a entrega" className="sm:col-span-2"><Input value={s.deliveryNote} onChange={(e) => setS({ ...s, deliveryNote: e.target.value })} /></Field>
        </>}
        <Toggle checked={s.onlinePaymentEnabled} onChange={(v) => setS({ ...s, onlinePaymentEnabled: v })} label="Pagamento online (Pix/cartão) — exige Mercado Pago configurado" />
        <Toggle checked={s.whatsappSalesEnabled} onChange={(v) => setS({ ...s, whatsappSalesEnabled: v })} label="Venda pelo WhatsApp" />
        <Toggle checked={s.payInStoreEnabled} onChange={(v) => setS({ ...s, payInStoreEnabled: v })} label="Pagar na barbearia (reserva)" />
      </div>
    </Card>
  );
}

function Integrations() {
  const { data } = useApi<any>('/api/admin/settings');
  const toast = useToast();
  if (!data) return <Spinner />;
  const i = data.integrations;
  const Status = ({ ok }: { ok: boolean }) => ok ? <Badge tone="ok"><CheckCircle2 className="mr-1 size-3" />Configurado</Badge> : <Badge tone="warn"><XCircle className="mr-1 size-3" />Pendente</Badge>;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <Card title={<span className="flex items-center gap-2">Pagamentos — {i.payments.provider} <Status ok={i.payments.configured} /></span>}>
        <p className="text-sm text-ash">Pix e cartão via Checkout Pro (ambiente seguro do provedor). O sistema não armazena dados de cartão e só marca pedidos como pagos após confirmar o pagamento diretamente na API do Mercado Pago.</p>
        <ul className="mt-4 space-y-2 text-sm">
          <li>Credencial <code className="text-accent">MP_ACCESS_TOKEN</code>: {i.payments.configured ? 'definida no servidor' : 'não definida'}</li>
          <li>Assinatura de webhook <code className="text-accent">MP_WEBHOOK_SECRET</code>: {i.payments.webhookSecret ? 'definida' : 'não definida (recomendado)'}</li>
          <li className="flex flex-wrap items-center gap-2">URL de notificação: <code className="break-all text-xs text-bone">{i.payments.webhookUrl}</code> <Btn size="sm" variant="subtle" onClick={() => { void navigator.clipboard.writeText(i.payments.webhookUrl); toast('ok', 'Copiado.'); }}><Copy className="size-3.5" /></Btn></li>
        </ul>
        <p className="mt-4 text-xs text-smoke">Por segurança, credenciais ficam apenas nas variáveis de ambiente do servidor (arquivo .env) — nunca no banco ou no navegador. Veja o README.</p>
      </Card>
      <Card title={<span className="flex items-center gap-2">E-mail (SMTP) <Status ok={i.email.configured} /></span>}>
        <p className="text-sm text-ash">Usado para recuperação de senha e avisos. Sem SMTP, nenhum e-mail é enviado (e o sistema não simula envios): a senha é redefinida por um administrador em Usuários.</p>
        <p className="mt-3 text-sm">Servidor: {i.email.host ?? '—'} · Remetente: {i.email.from}</p>
      </Card>
      <Card title="Endereço público do site">
        <p className="text-sm">APP_URL: <code className="text-accent">{i.appUrl}</code></p>
        <p className="mt-2 text-xs text-smoke">Usado em links de e-mail, retorno do pagamento, sitemap e metadados de compartilhamento.</p>
      </Card>
    </div>
  );
}

function Users() {
  const { me } = useAuth();
  const { data, reload } = useApi<any[]>('/api/admin/users');
  const roles = useApi<any>('/api/admin/roles');
  const pros = useApi<any[]>('/api/admin/professionals');
  const [edit, setEdit] = useState<any>(null);
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const [sessions, setSessions] = useState<any>(null);
  const { run, busy } = useAction();
  const confirm = useConfirm();
  if (!data || !roles.data) return <Spinner />;
  const perms = roles.data.permissions as { key: string; label: string }[];
  const rolePerms = (key: string) => roles.data.roles.find((r: any) => r.key === key)?.permissions ?? [];
  const effective = (u: any) => {
    const set = new Set<string>(rolePerms(u.role_key));
    for (const o of u.overrides) o.granted ? set.add(o.permission) : set.delete(o.permission);
    return set;
  };
  const togglePerm = (k: string) => {
    const base = rolePerms(edit.role_key).includes(k);
    const now = effective(edit).has(k);
    const others = edit.overrides.filter((o: any) => o.permission !== k);
    setEdit({ ...edit, overrides: now === base ? [...others, { permission: k, granted: !now }] : others });
  };

  return (
    <>
      <div className="mb-4 flex justify-end"><Btn variant="primary" icon={<Plus className="size-4" />} onClick={() => setEdit({ name: '', email: '', role_key: 'barbeiro', professional_id: '', active: true, overrides: [] })}>Novo usuário</Btn></div>
      <Table head={['Nome', 'E-mail', 'Perfil', 'Último acesso', 'Sessões', 'Status', '']}>
        {data.map((u) => (
          <tr key={u.id}>
            <td>{u.name}{u.id === me?.id && <span className="ml-1 text-xs text-smoke">(você)</span>}{u.professional_name && <p className="text-xs text-smoke">Profissional: {u.professional_name}</p>}</td>
            <td className="text-ash">{u.email}</td>
            <td>{u.role_name}{u.overrides.length > 0 && <span className="ml-1"><Badge tone="info">+{u.overrides.length} exceção</Badge></span>}</td>
            <td className="text-xs">{fmtDateTime(u.last_login_at)}</td>
            <td className="tabular-nums">{u.active_sessions}</td>
            <td>{u.active ? <Badge tone="ok">Ativo</Badge> : <Badge>Inativo</Badge>}{!!u.must_change_password && <span className="ml-1"><Badge tone="warn">Troca de senha pendente</Badge></span>}</td>
            <td className="whitespace-nowrap text-right">
              <Btn size="sm" variant="subtle" aria-label="Editar" onClick={() => setEdit({ ...u, active: !!u.active, professional_id: u.professional_id ?? '', overrides: u.overrides.map((o: any) => ({ permission: o.permission, granted: !!o.granted })) })}><Pencil className="size-3.5" /></Btn>
              <Btn size="sm" variant="subtle" aria-label="Redefinir senha" onClick={async () => {
                if (await confirm({ title: `Redefinir a senha de ${u.name}?`, text: 'Uma senha temporária será gerada, as sessões serão encerradas e a troca será exigida no próximo acesso.', confirm: 'Redefinir' }) === false) return;
                const r: any = await run(() => api.post(`/api/admin/users/${u.id}/reset-password`));
                if (r) { setTemp({ email: u.email, password: r.temporaryPassword }); reload(); }
              }}><KeyRound className="size-3.5" /></Btn>
              <Btn size="sm" variant="subtle" aria-label="Sessões" onClick={async () => setSessions({ user: u, list: await api.get(`/api/admin/users/${u.id}/sessions`) })}><LogOut className="size-3.5" /></Btn>
            </td>
          </tr>
        ))}
      </Table>

      {edit && (
        <Modal open onClose={() => setEdit(null)} wide title={edit.id ? 'Editar usuário' : 'Novo usuário'} footer={<><Btn onClick={() => setEdit(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => {
          const body = { name: edit.name, email: edit.email, role_key: edit.role_key, professional_id: edit.professional_id ? Number(edit.professional_id) : null, active: edit.active, overrides: edit.overrides };
          const r: any = await run(() => (edit.id ? api.put(`/api/admin/users/${edit.id}`, body) : api.post('/api/admin/users', body)), 'Usuário salvo.');
          if (r) { if (r.temporaryPassword) setTemp({ email: edit.email, password: r.temporaryPassword }); setEdit(null); reload(); }
        }}>Salvar</Btn></>}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Nome"><Input value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></Field>
            <Field label="E-mail"><Input type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="Perfil de acesso"><Select value={edit.role_key} onChange={(e) => setEdit({ ...edit, role_key: e.target.value, overrides: [] })}>{roles.data.roles.map((r: any) => <option key={r.key} value={r.key}>{r.name}</option>)}</Select></Field>
            <Field label="Vincular a profissional" hint="Necessário para o perfil Barbeiro ver a própria agenda."><Select value={edit.professional_id} onChange={(e) => setEdit({ ...edit, professional_id: e.target.value })}><option value="">Nenhum</option>{pros.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></Field>
            <div className="sm:col-span-2"><Toggle checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} label="Usuário ativo (desativar encerra as sessões)" /></div>
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs font-medium text-ash">Permissões efetivas (marque/desmarque para criar exceções a este usuário)</p>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {perms.map((p) => {
                  const has = effective(edit).has(p.key);
                  const override = edit.overrides.some((o: any) => o.permission === p.key);
                  return (
                    <label key={p.key} className="flex items-center gap-2 text-sm">
                      <input type="checkbox" className="accent-[var(--color-accent)]" checked={has} disabled={edit.role_key === 'admin'} onChange={() => togglePerm(p.key)} />
                      <span className={override ? 'text-accent' : ''}>{p.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {temp && (
        <Modal open onClose={() => setTemp(null)} title="Senha temporária gerada">
          <p className="text-sm text-ash">Entregue esta senha ao usuário por um canal seguro. Ela é exibida <strong>somente agora</strong> e a troca será exigida no primeiro acesso.</p>
          <p className="mt-4 text-sm">{temp.email}</p>
          <p className="mt-1 select-all rounded-md bg-black/40 px-3 py-2 font-mono text-lg tracking-wider text-accent">{temp.password}</p>
        </Modal>
      )}

      {sessions && (
        <Modal open onClose={() => setSessions(null)} wide title={`Sessões — ${sessions.user.name}`} footer={<Btn variant="danger" loading={busy} onClick={async () => { if (await run(() => api.post(`/api/admin/users/${sessions.user.id}/revoke-sessions`), 'Sessões encerradas.')) { setSessions(null); reload(); } }}>Encerrar todas as sessões</Btn>}>
          {sessions.list.length === 0 ? <p className="text-sm text-smoke">Nenhuma sessão.</p> : (
            <ul className="space-y-1.5 text-xs">{sessions.list.map((s: any, i: number) => <li key={i} className="flex flex-wrap justify-between gap-2"><span>{fmtDateTime(s.created_at)} · {s.ip} · <span className="text-smoke">{s.user_agent?.slice(0, 60)}</span></span><span>{s.revoked_at ? <Badge>Encerrada</Badge> : new Date(s.expires_at) < new Date() ? <Badge>Expirada</Badge> : <Badge tone="ok">Ativa · visto {fmtDateTime(s.last_seen_at)}</Badge>}</span></li>)}</ul>
          )}
        </Modal>
      )}
    </>
  );
}

function Roles() {
  const { data, reload } = useApi<any>('/api/admin/roles');
  const [edit, setEdit] = useState<any>(null);
  const { run, busy } = useAction();
  if (!data) return <Spinner />;
  return (
    <>
      <p className="mb-4 text-sm text-ash">As permissões são verificadas no servidor em cada requisição — esconder botões é apenas conveniência.</p>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.roles.map((r: any) => (
          <Card key={r.key} title={<span>{r.name} <span className="text-xs font-normal text-smoke">· {r.users} usuário(s)</span></span>} actions={r.key !== 'admin' && <Btn size="sm" onClick={() => setEdit({ ...r })}>Editar</Btn>}>
            <p className="mb-2 text-xs text-ash">{r.description}</p>
            <ul className="space-y-0.5 text-xs">{data.permissions.filter((p: any) => r.permissions.includes(p.key)).map((p: any) => <li key={p.key}>✓ {p.label}</li>)}</ul>
          </Card>
        ))}
      </div>
      {edit && (
        <Modal open onClose={() => setEdit(null)} title={`Permissões — ${edit.name}`} footer={<><Btn onClick={() => setEdit(null)}>Cancelar</Btn><Btn variant="primary" loading={busy} onClick={async () => { if (await run(() => api.put(`/api/admin/roles/${edit.key}`, { permissions: edit.permissions }), 'Perfil atualizado.')) { setEdit(null); reload(); } }}>Salvar</Btn></>}>
          <div className="space-y-1.5">
            {data.permissions.map((p: any) => (
              <label key={p.key} className="flex items-center gap-2 text-sm">
                <input type="checkbox" className="accent-[var(--color-accent)]" checked={edit.permissions.includes(p.key)} onChange={(e) => setEdit({ ...edit, permissions: e.target.checked ? [...edit.permissions, p.key] : edit.permissions.filter((x: string) => x !== p.key) })} />
                {p.label} <code className="text-[0.65rem] text-smoke">{p.key}</code>
              </label>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

function Audit() {
  const [q, setQ] = useState('');
  const [p, setP] = useState({ q: '', page: 1 });
  const { data } = useApi<any>(`/api/admin/audit${qs(p)}`);
  return (
    <>
      <form className="relative mb-4 w-72" onSubmit={(e) => { e.preventDefault(); setP({ q, page: 1 }); }}>
        <Search className="absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-smoke" />
        <Input className="!pl-8" placeholder="Ação, usuário, entidade…" value={q} onChange={(e) => setQ(e.target.value)} />
      </form>
      {!data ? <Spinner /> : (
        <>
          <Table head={['Data', 'Usuário', 'Ação', 'Entidade', 'Detalhes', 'IP']}>
            {data.items.map((a: any) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap text-xs">{fmtDateTime(a.at)}</td>
                <td className="text-xs">{a.user_email ?? 'sistema'}</td>
                <td><Badge tone={a.action.includes('falhou') || a.action.includes('exclu') || a.action.includes('cancel') ? 'danger' : a.action.includes('preco') || a.action.includes('permiss') ? 'warn' : 'muted'}>{a.action}</Badge></td>
                <td className="text-xs text-ash">{a.entity}{a.entity_id ? ` #${a.entity_id}` : ''}</td>
                <td className="max-w-md truncate font-mono text-[0.68rem] text-smoke" title={a.details ?? ''}>{a.details}</td>
                <td className="text-xs text-smoke">{a.ip}</td>
              </tr>
            ))}
          </Table>
          <Pagination page={data.page} pages={data.pages} total={data.total} onChange={(page) => setP({ ...p, page })} />
        </>
      )}
    </>
  );
}
