export const PERMISSIONS = {
  'dashboard.view': 'Ver dashboard',
  'appointments.view_all': 'Ver agenda de todos os profissionais',
  'appointments.view_own': 'Ver a própria agenda',
  'appointments.manage': 'Criar, confirmar, cancelar e reagendar atendimentos',
  'schedule.manage': 'Horários de funcionamento e bloqueios',
  'clients.view': 'Ver dados pessoais de clientes',
  'clients.manage': 'Editar e anonimizar clientes',
  'services.manage': 'Serviços e preços',
  'professionals.manage': 'Profissionais',
  'site.edit': 'Editar site, animações e SEO',
  'gallery.manage': 'Galeria de fotos e vídeos',
  'products.manage': 'Produtos e categorias das lojas',
  'stock.manage': 'Movimentar estoque',
  'orders.manage': 'Pedidos',
  'finance.view': 'Ver financeiro',
  'finance.manage': 'Lançar receitas, despesas e pagamentos',
  'reports.view': 'Relatórios e exportações',
  'users.manage': 'Usuários e perfis de acesso',
  'settings.manage': 'Configurações gerais e integrações',
  'audit.view': 'Registros de auditoria',
} as const;

export type Permission = keyof typeof PERMISSIONS;
export const ALL_PERMISSIONS = Object.keys(PERMISSIONS) as Permission[];

export const DEFAULT_ROLES: { key: string; name: string; description: string; permissions: Permission[] }[] = [
  { key: 'admin', name: 'Administrador geral', description: 'Acesso completo ao sistema.', permissions: ALL_PERMISSIONS },
  {
    key: 'gerente',
    name: 'Gerente',
    description: 'Agendamentos, clientes, serviços e relatórios.',
    permissions: [
      'dashboard.view', 'appointments.view_all', 'appointments.view_own', 'appointments.manage', 'schedule.manage',
      'clients.view', 'clients.manage', 'services.manage', 'professionals.manage', 'reports.view',
    ],
  },
  {
    key: 'barbeiro',
    name: 'Barbeiro',
    description: 'Própria agenda e atendimentos autorizados.',
    permissions: ['dashboard.view', 'appointments.view_own', 'appointments.manage'],
  },
  {
    key: 'financeiro',
    name: 'Financeiro',
    description: 'Receitas, despesas, contas e relatórios financeiros.',
    permissions: ['dashboard.view', 'finance.view', 'finance.manage', 'reports.view'],
  },
  {
    key: 'estoquista',
    name: 'Estoquista',
    description: 'Produtos, pedidos e estoque.',
    permissions: ['dashboard.view', 'products.manage', 'stock.manage', 'orders.manage'],
  },
];
