import { useState } from 'react';
import { api } from '../../lib/api';
import { useAuth } from '../auth';
import { Badge, Btn, Card, Field, Input, PageHeader, useAction } from '../ui';

export default function Account() {
  const { me, refresh } = useAuth();
  const [name, setName] = useState(me?.name ?? '');
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [err, setErr] = useState('');
  const { run, busy } = useAction();
  return (
    <>
      <PageHeader title="Minha conta" subtitle={`${me?.email} · ${me?.role_name}`} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Dados">
          <div className="flex items-end gap-2">
            <Field label="Nome" className="flex-1"><Input value={name} onChange={(e) => setName(e.target.value)} /></Field>
            <Btn variant="primary" loading={busy} onClick={async () => { if (await run(() => api.put('/api/admin/me', { name }), 'Nome atualizado.')) refresh(); }}>Salvar</Btn>
          </div>
          <p className="mb-1 mt-5 text-xs text-smoke">Suas permissões</p>
          <div className="flex flex-wrap gap-1">{me?.permissions.map((p) => <Badge key={p}>{p}</Badge>)}</div>
        </Card>
        <Card title="Alterar senha">
          <form className="space-y-3" onSubmit={async (e) => {
            e.preventDefault();
            if (pw.next !== pw.confirm) return setErr('As senhas não conferem.');
            setErr('');
            if (await run(() => api.post('/api/auth/change-password', { current: pw.current, next: pw.next }), 'Senha alterada. Outras sessões foram encerradas.')) setPw({ current: '', next: '', confirm: '' });
          }}>
            <Field label="Senha atual"><Input type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>
            <Field label="Nova senha" hint="Mínimo de 10 caracteres, com letras e números."><Input type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
            <Field label="Confirmar"><Input type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} /></Field>
            {err && <p className="text-sm text-danger">{err}</p>}
            <Btn variant="primary" type="submit" loading={busy}>Alterar senha</Btn>
          </form>
        </Card>
      </div>
    </>
  );
}
