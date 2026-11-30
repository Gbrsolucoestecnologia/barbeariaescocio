# Arquitetura — Esc Barber

## 1. Visão geral

Sistema único (monólito modular) com **um banco de dados central**. A landing page, as lojas,
o agendamento e o painel administrativo leem e gravam no mesmo banco; por isso qualquer alteração
feita no painel aparece imediatamente nas áreas públicas.

```
┌─────────────────────────── Navegador ───────────────────────────┐
│  React 19 + TypeScript + Tailwind 4 + Motion (SPA, Vite)        │
│  ├── Área pública: landing, agendamento, Barber Shop, Shop      │
│  └── /admin: painel (somente após login no servidor)            │
└───────────────▲─────────────────────────────────────────────────┘
                │ HTTPS · JSON · cookie de sessão httpOnly
┌───────────────┴──────────── Servidor Node.js ───────────────────┐
│  Express 5 + TypeScript (tsx)                                   │
│  ├── /api/public/*  conteúdo publicado, disponibilidade,        │
│  │                  reservas, carrinho, checkout, webhooks      │
│  ├── /api/auth/*    login, logout, troca/recuperação de senha   │
│  ├── /api/admin/*   tudo que é administrativo — cada rota exige │
│  │                  sessão válida + permissão específica        │
│  ├── SEO: injeta <title>, meta, Open Graph e JSON-LD no HTML,   │
│  │        gera sitemap.xml e robots.txt a partir do banco       │
│  └── /uploads       arquivos enviados (imagens/vídeos)          │
└───────────────▲─────────────────────────────────────────────────┘
                │ SQL (transações, triggers, índices, FKs)
┌───────────────┴─────────────────────────────────────────────────┐
│  PostgreSQL (Supabase; PGlite local) — server/db/schema.sql     │
└─────────────────────────────────────────────────────────────────┘
```

### Por que não Supabase neste momento
O enunciado prefere Supabase "ou infraestrutura equivalente". Não há conta/credenciais Supabase
nem PostgreSQL nesta máquina, e um sistema que dependa delas não poderia ser executado nem testado
aqui. Optou-se por um **backend próprio** que cumpre os mesmos papéis:

| Papel do Supabase            | Equivalente implementado                                              |
|------------------------------|-----------------------------------------------------------------------|
| PostgreSQL                   | PostgreSQL do Supabase com FKs, CHECKs, índices únicos parciais e triggers |
| Auth                         | Sessões no servidor (token aleatório, só o hash fica no banco), scrypt |
| RLS                          | Toda leitura administrativa passa pelo servidor, que verifica permissão; o navegador nunca acessa o banco |
| Storage                      | Pasta `uploads/` servida com cabeçalhos seguros                       |
| Edge Functions               | Rotas Express (regras de negócio, webhooks, pagamentos)               |

O SQL foi escrito de forma portável (tipos simples, sem recursos exóticos), de modo que uma migração
futura para PostgreSQL/Supabase seja direta — ver `README.md`, seção "Migrar para PostgreSQL".

## 2. Estrutura de navegação

### Pública
| Rota                      | Conteúdo                                                        |
|---------------------------|-----------------------------------------------------------------|
| `/`                       | Intro cinematográfica → Banner · Sobre · Equipe · Serviços e planos · Agendamento · Galeria · Barber Shop · Shop · Localização · Contato · Rodapé |
| `/agendar`                | Fluxo de agendamento em etapas (aceita `?servico=<id>`)        |
| `/agendamento/:codigo`    | Comprovante do agendamento (+ .ics para calendário)            |
| `/barber-shop`            | Loja para barbeiros (filtro por categoria)                     |
| `/barber-shop/:slug`      | Página do produto com galeria                                  |
| `/shop`, `/shop/:slug`    | Loja de roupas e acessórios                                    |
| `/carrinho`, `/checkout`  | Carrinho persistido no servidor e finalização                  |
| `/pedido/:codigo`         | Acompanhamento do pedido                                       |
| `/privacidade`            | Política de privacidade (LGPD)                                 |
| `/admin/login`            | Acesso pelo ícone discreto do rodapé                           |

### Painel (`/admin`)
Dashboard · Agenda · Clientes · Serviços · Profissionais · Horários e Funcionamento ·
Editar Site · Galeria · Animações e Experiência Visual · Barber Shop · Shop · Categorias ·
Estoque · Pedidos · Financeiro (Visão geral, Lançamentos, Contas, Fluxo de caixa, Formas de
pagamento, Relatórios) · Configurações (Gerais, Usuários, Perfis, Integrações, Auditoria) · Minha conta.

O menu mostra apenas o que o perfil pode usar; **o servidor recusa (403)** qualquer rota sem permissão.

## 3. Modelo de dados

```
users ─┬─< sessions                 roles ─< role_permissions
       ├─< user_permissions (exceções por usuário)
       ├─< password_resets
       └── professional_id → professionals
login_attempts                      audit_logs (user_id, ação, entidade, detalhes, ip)

settings (chave → valor JSON)       site_content (chave, draft, published)  ← Editar Site/Animações
media (arquivos enviados)           gallery_items (ordem, legenda, categoria, tipo)

professionals ─< professional_hours           services ─< service_images
     └──────────< service_professionals >──────┘
weekday_settings ─< business_hours (vários intervalos/dia; pausas = lacunas)
schedule_blocks (dia, período, horário; feriado/férias/folga; global ou por profissional)

clients ─< appointments ─< appointment_events
                └── service_id, professional_id   (trigger impede sobreposição)

product_categories (store = barber|shop) ─< products ─┬─< product_images
                                                     ├─< product_variants
                                                     └─< stock_movements
carts ─< cart_items
orders ─< order_items         payments (pedido/agendamento, provedor, status)

payment_methods (taxa % e fixa)    finance_categories (receita|despesa)
finance_entries ─┬─< finance_payments   (pagamentos parciais; status calculado)
                 ├─< finance_entry_events (histórico)
                 └── origin_type/origin_id → agendamento | pedido | compra | manual
                     reversal_of_id → estorno sem apagar o original
```

Regras garantidas pelo banco:
- **Conflito de agenda**: triggers `BEFORE INSERT/UPDATE` em `appointments` abortam se houver
  sobreposição para o mesmo profissional/dia com status ativo. Junto com `BEGIN IMMEDIATE`, isso
  impede reservas duplicadas mesmo com requisições simultâneas.
- **Receita duplicada**: índice único parcial em `finance_entries(origin_type, origin_id)` para
  receitas automáticas.
- **Estoque**: `CHECK (stock >= 0)`; toda alteração gera `stock_movements`.
- Valores monetários em **centavos inteiros**.
- Datas de agenda em data local + minutos, no fuso configurado da barbearia.

## 4. Permissões

| Permissão              | Admin | Gerente | Barbeiro | Financeiro | Estoquista |
|------------------------|:-----:|:-------:|:--------:|:----------:|:----------:|
| dashboard.view         | ✔ | ✔ | ✔ (próprio) | ✔ | ✔ |
| appointments.view_all  | ✔ | ✔ |   |   |   |
| appointments.view_own  | ✔ | ✔ | ✔ |   |   |
| appointments.manage    | ✔ | ✔ | ✔ (próprios) | | |
| schedule.manage        | ✔ | ✔ |   |   |   |
| clients.view / manage  | ✔ | ✔ |   |   |   |
| services.manage        | ✔ | ✔ |   |   |   |
| professionals.manage   | ✔ | ✔ |   |   |   |
| site.edit, gallery.manage | ✔ |  |   |   |   |
| products.manage, stock.manage, orders.manage | ✔ | | | | ✔ |
| finance.view / manage  | ✔ |   |   | ✔ |   |
| reports.view           | ✔ | ✔ |   | ✔ |   |
| users.manage, settings.manage, audit.view | ✔ | | | | |

As permissões de cada perfil são editáveis em Configurações → Perfis, e cada usuário pode
receber concessões/revogações individuais.
