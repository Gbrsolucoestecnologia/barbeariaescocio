import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Link, Navigate, NavLink, Route, Routes, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  BarChart3, Boxes, CalendarDays, Clock, ExternalLink, Film, Images, KeyRound, LayoutDashboard, LogOut, Menu, Package, Palette,
  Receipt, Scissors, Settings, ShoppingCart, Sparkles, Tags, UserRound, Users, Wallet, X,
} from 'lucide-react';
import { api } from '../lib/api';
import { useToast } from '../lib/toast';
import { AuthProvider, useAuth } from './auth';
import { Btn, ConfirmProvider, Field, Input, Spinner } from './ui';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const Agenda = lazy(() => import('./pages/Agenda'));
const Clients = lazy(() => import('./pages/Clients'));
const ServicesAdmin = lazy(() => import('./pages/ServicesAdmin'));
const Professionals = lazy(() => import('./pages/Professionals'));
const Schedule = lazy(() => import('./pages/Schedule'));
const SiteEditor = lazy(() => import('./pages/SiteEditor'));
const AnimationsAdmin = lazy(() => import('./pages/AnimationsAdmin'));
const GalleryAdmin = lazy(() => import('./pages/GalleryAdmin'));
const Products = lazy(() => import('./pages/Products'));
const Categories = lazy(() => import('./pages/Categories'));
const Stock = lazy(() => import('./pages/Stock'));
const Orders = lazy(() => import('./pages/Orders'));
const Finance = lazy(() => import('./pages/Finance'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const Account = lazy(() => import('./pages/Account'));

type NavItem = { to: string; label: string; icon: any; perms: string[] };
const NAV: { group: string; items: NavItem[] }[] = [
  { group: 'Operação', items: [
    { to: '/admin', label: 'Dashboard', icon: LayoutDashboard, perms: ['dashboard.view'] },
    { to: '/admin/agenda', label: 'Agenda', icon: CalendarDays, perms: ['appointments.view_all', 'appointments.view_own'] },
    { to: '/admin/clientes', label: 'Clientes', icon: Users, perms: ['clients.view'] },
    { to: '/admin/horarios', label: 'Horários e Funcionamento', icon: Clock, perms: ['schedule.manage'] },
  ] },
  { group: 'Catálogo', items: [
    { to: '/admin/servicos', label: 'Serviços e planos', icon: Scissors, perms: ['services.manage'] },
    { to: '/admin/profissionais', label: 'Profissionais', icon: UserRound, perms: ['professionals.manage'] },
  ] },
  { group: 'Site', items: [
    { to: '/admin/site', label: 'Editar Site', icon: Palette, perms: ['site.edit'] },
    { to: '/admin/galeria', label: 'Galeria', icon: Images, perms: ['gallery.manage'] },
    { to: '/admin/animacoes', label: 'Animações e Experiência', icon: Sparkles, perms: ['site.edit'] },
  ] },
  { group: 'Lojas', items: [
    { to: '/admin/barber-shop', label: 'Produtos Barber Shop', icon: Package, perms: ['products.manage'] },
    { to: '/admin/shop', label: 'Produtos Shop', icon: Film, perms: ['products.manage'] },
    { to: '/admin/categorias', label: 'Categorias', icon: Tags, perms: ['products.manage'] },
    { to: '/admin/estoque', label: 'Estoque', icon: Boxes, perms: ['stock.manage'] },
    { to: '/admin/pedidos', label: 'Pedidos', icon: ShoppingCart, perms: ['orders.manage'] },
  ] },
  { group: 'Gestão', items: [
    { to: '/admin/financeiro', label: 'Financeiro', icon: Wallet, perms: ['finance.view'] },
    { to: '/admin/relatorios', label: 'Relatórios', icon: BarChart3, perms: ['reports.view'] },
    { to: '/admin/configuracoes', label: 'Configurações', icon: Settings, perms: ['users.manage', 'settings.manage', 'audit.view'] },
  ] },
];

// ───────── Telas de acesso ─────────
function AuthShell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="grain flex min-h-screen items-center justify-center bg-ink px-4">
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: 'radial-gradient(50% 40% at 50% 0%, color-mix(in srgb, var(--color-glow) 14%, transparent), transparent 70%)' }} />
      <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} className="relative w-full max-w-sm rounded-xl border border-white/10 bg-coal/90 p-7 shadow-2xl backdrop-blur">
        <p className="text-[0.65rem] uppercase tracking-[0.3em] text-accent">Área administrativa</p>
        <h1 className="font-display mt-2 text-3xl font-black uppercase">{title}</h1>
        <div className="mt-6">{children}</div>
        <Link to="/" className="mt-6 block text-center text-xs text-smoke hover:text-bone">← Voltar ao site</Link>
      </motion.div>
    </div>
  );
}

function Login() {
  const { refresh } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post('/api/auth/login', { email, password });
      await refresh();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
      setPassword('');
    }
  };
  return (
    <AuthShell title="Entrar">
      <form onSubmit={submit} className="space-y-4">
        <Field label="E-mail"><Input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} autoFocus /></Field>
        <Field label="Senha"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        <Btn variant="primary" type="submit" loading={busy} className="w-full">Entrar</Btn>
        <Link to="/admin/esqueci-senha" className="block text-center text-xs text-ash hover:text-bone">Esqueci minha senha</Link>
      </form>
    </AuthShell>
  );
}

function Forgot() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  return (
    <AuthShell title="Recuperar senha">
      {msg ? <p className="text-sm text-ash">{msg}</p> : (
        <form className="space-y-4" onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          try { setMsg((await api.post<{ message: string }>('/api/auth/forgot', { email })).message); } catch (err: any) { toast('error', err.message); } finally { setBusy(false); }
        }}>
          <Field label="E-mail cadastrado"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
          <Btn variant="primary" type="submit" loading={busy} className="w-full">Enviar link</Btn>
        </form>
      )}
      <Link to="/admin/login" className="mt-4 block text-center text-xs text-ash hover:text-bone">Voltar ao login</Link>
    </AuthShell>
  );
}

function PasswordForm({ needsCurrent, onSubmit, submitLabel }: { needsCurrent: boolean; onSubmit: (cur: string, next: string) => Promise<void>; submitLabel: string }) {
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [conf, setConf] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="space-y-4" onSubmit={async (e) => {
      e.preventDefault();
      if (next !== conf) return setError('As senhas não conferem.');
      setBusy(true);
      setError('');
      try { await onSubmit(cur, next); } catch (err: any) { setError(err.message); } finally { setBusy(false); }
    }}>
      {needsCurrent && <Field label="Senha atual"><Input type="password" autoComplete="current-password" required value={cur} onChange={(e) => setCur(e.target.value)} /></Field>}
      <Field label="Nova senha" hint="Mínimo de 10 caracteres, com letras e números."><Input type="password" autoComplete="new-password" required minLength={10} value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="Confirmar nova senha"><Input type="password" autoComplete="new-password" required value={conf} onChange={(e) => setConf(e.target.value)} /></Field>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <Btn variant="primary" type="submit" loading={busy} className="w-full">{submitLabel}</Btn>
    </form>
  );
}

function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  return (
    <AuthShell title="Nova senha">
      <PasswordForm needsCurrent={false} submitLabel="Redefinir senha" onSubmit={async (_c, next) => {
        await api.post('/api/auth/reset', { token: params.get('token') ?? '', password: next });
        toast('ok', 'Senha redefinida. Faça login.');
        nav('/admin/login');
      }} />
    </AuthShell>
  );
}

function MustChange() {
  const { refresh, logout } = useAuth();
  const toast = useToast();
  return (
    <AuthShell title="Primeiro acesso">
      <p className="mb-5 text-sm text-ash">Por segurança, defina uma nova senha antes de continuar.</p>
      <PasswordForm needsCurrent submitLabel="Salvar e continuar" onSubmit={async (cur, next) => {
        await api.post('/api/auth/change-password', { current: cur, next });
        toast('ok', 'Senha alterada.');
        await refresh();
      }} />
      <button onClick={logout} className="mt-4 w-full text-center text-xs text-smoke hover:text-bone">Sair</button>
    </AuthShell>
  );
}

// ───────── Layout ─────────
function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { can } = useAuth();
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Painel">
      {NAV.map((g) => {
        const items = g.items.filter((i) => can(...i.perms));
        if (!items.length) return null;
        return (
          <div key={g.group}>
            <p className="px-2 pb-1.5 text-[0.62rem] font-semibold uppercase tracking-[0.2em] text-smoke">{g.group}</p>
            <ul className="space-y-0.5">
              {items.map((i) => (
                <li key={i.to}>
                  <NavLink to={i.to} end={i.to === '/admin'} onClick={onNavigate}
                    className={({ isActive }) => `flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition ${isActive ? 'bg-accent/15 text-bone shadow-[inset_2px_0_0_var(--color-accent)]' : 'text-ash hover:bg-white/5 hover:text-bone'}`}>
                    <i.icon className="size-4 shrink-0" /> {i.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function Shell() {
  const { me, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setOpen(false), [pathname]);
  const footer = (
    <div className="border-t border-white/[0.07] p-3">
      <Link to="/admin/conta" className="flex items-center gap-2 rounded-md px-2 py-2 hover:bg-white/5">
        <span className="flex size-8 items-center justify-center rounded-full bg-accent/20 text-xs font-bold text-accent">{me!.name.slice(0, 1).toUpperCase()}</span>
        <span className="min-w-0 flex-1"><span className="block truncate text-sm text-bone">{me!.name}</span><span className="block truncate text-[0.7rem] text-smoke">{me!.role_name}</span></span>
        <KeyRound className="size-4 text-smoke" />
      </Link>
      <div className="mt-1 flex gap-1">
        <a href="/" target="_blank" rel="noopener" className="flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs text-ash hover:bg-white/5 hover:text-bone"><ExternalLink className="size-3.5" /> Ver site</a>
        <button onClick={logout} className="flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-xs text-ash hover:bg-white/5 hover:text-danger"><LogOut className="size-3.5" /> Sair</button>
      </div>
    </div>
  );
  return (
    <div className="min-h-screen bg-[#0c0c0e] text-bone">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-white/[0.07] bg-ink lg:flex">
        <div className="flex h-16 items-center gap-2 border-b border-white/[0.07] px-5"><Receipt className="size-4 text-accent" /><span className="font-display text-xl font-black uppercase tracking-wider">Painel</span></div>
        <Sidebar />
        {footer}
      </aside>
      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-white/[0.07] bg-ink/90 px-4 backdrop-blur lg:hidden">
        <span className="font-display text-xl font-black uppercase tracking-wider">Painel</span>
        <button aria-label="Menu" onClick={() => setOpen(true)} className="p-2"><Menu className="size-5" /></button>
      </header>
      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-40 bg-black/60 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.aside initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }} transition={{ type: 'tween', duration: 0.25 }} className="flex h-full w-72 flex-col bg-ink" onClick={(e) => e.stopPropagation()}>
              <div className="flex h-14 items-center justify-between border-b border-white/[0.07] px-4"><span className="font-display text-xl font-black uppercase">Painel</span><button aria-label="Fechar" onClick={() => setOpen(false)}><X className="size-5" /></button></div>
              <Sidebar onNavigate={() => setOpen(false)} />
              {footer}
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
      <main className="lg:pl-64">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          <Suspense fallback={<Spinner />}>
            <Routes>
              <Route index element={<Guard perms={['dashboard.view']}><Dashboard /></Guard>} />
              <Route path="agenda" element={<Guard perms={['appointments.view_all', 'appointments.view_own']}><Agenda /></Guard>} />
              <Route path="clientes" element={<Guard perms={['clients.view']}><Clients /></Guard>} />
              <Route path="horarios" element={<Guard perms={['schedule.manage']}><Schedule /></Guard>} />
              <Route path="servicos" element={<Guard perms={['services.manage']}><ServicesAdmin /></Guard>} />
              <Route path="profissionais" element={<Guard perms={['professionals.manage']}><Professionals /></Guard>} />
              <Route path="site" element={<Guard perms={['site.edit']}><SiteEditor /></Guard>} />
              <Route path="galeria" element={<Guard perms={['gallery.manage']}><GalleryAdmin /></Guard>} />
              <Route path="animacoes" element={<Guard perms={['site.edit']}><AnimationsAdmin /></Guard>} />
              <Route path="barber-shop" element={<Guard perms={['products.manage']}><Products store="barber" /></Guard>} />
              <Route path="shop" element={<Guard perms={['products.manage']}><Products store="shop" /></Guard>} />
              <Route path="categorias" element={<Guard perms={['products.manage']}><Categories /></Guard>} />
              <Route path="estoque" element={<Guard perms={['stock.manage']}><Stock /></Guard>} />
              <Route path="pedidos" element={<Guard perms={['orders.manage']}><Orders /></Guard>} />
              <Route path="financeiro" element={<Guard perms={['finance.view']}><Finance /></Guard>} />
              <Route path="relatorios" element={<Guard perms={['reports.view', 'finance.view']}><Finance reportsOnly /></Guard>} />
              <Route path="configuracoes" element={<Guard perms={['users.manage', 'settings.manage', 'audit.view']}><SettingsPage /></Guard>} />
              <Route path="conta" element={<Account />} />
              <Route path="*" element={<p className="text-ash">Página não encontrada. <Link className="text-accent" to="/admin">Ir ao início</Link></p>} />
            </Routes>
          </Suspense>
        </div>
      </main>
    </div>
  );
}

function Guard({ perms, children }: { perms: string[]; children: ReactNode }) {
  const { can, me } = useAuth();
  if (can(...perms)) return <>{children}</>;
  // Primeiro item permitido do menu (ex.: barbeiro sem dashboard)
  const first = NAV.flatMap((g) => g.items).find((i) => can(...i.perms));
  if (first && first.to !== '/admin' && perms.includes('dashboard.view')) return <Navigate to={first.to} replace />;
  return (
    <div className="rounded-lg border border-white/10 p-8 text-center">
      <p className="font-medium">Acesso restrito</p>
      <p className="mt-1 text-sm text-ash">O perfil {me?.role_name} não tem permissão para esta área.</p>
    </div>
  );
}

function Gate() {
  const { me, loading } = useAuth();
  const { pathname } = useLocation();
  useEffect(() => {
    document.title = 'Painel administrativo';
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex, nofollow';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);
  if (loading) return <div className="min-h-screen bg-ink"><Spinner className="min-h-screen" /></div>;
  const publicPaths = ['/admin/login', '/admin/esqueci-senha', '/admin/redefinir-senha'];
  if (!me) {
    if (pathname === '/admin/esqueci-senha') return <Forgot />;
    if (pathname === '/admin/redefinir-senha') return <ResetPassword />;
    return <Login />;
  }
  if (me.must_change_password) return <MustChange />;
  if (publicPaths.includes(pathname)) return <Navigate to="/admin" replace />;
  return <Shell />;
}

export default function AdminApp() {
  return (
    <AuthProvider>
      <ConfirmProvider>
        <Gate />
      </ConfirmProvider>
    </AuthProvider>
  );
}
