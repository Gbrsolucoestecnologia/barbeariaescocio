# Escossio — Barbearia, agendamento, lojas e gestão

Plataforma única com landing page cinematográfica, agendamento online, **Barber Shop** (produtos para barbeiros),
**Shop** (roupas e acessórios), carrinho/pedidos, painel administrativo, financeiro completo, permissões e auditoria.
Tudo usa o mesmo banco de dados: o que é alterado no painel aparece imediatamente no site.

Arquitetura, navegação e modelo de dados: [`docs/ARQUITETURA.md`](docs/ARQUITETURA.md).

## Stack

| Camada | Tecnologia |
|---|---|
| Frontend | React 19 + TypeScript, Vite, Tailwind CSS 4, Motion (animações), Recharts (gráficos) |
| Backend | Node.js 22.13+ (testado no 24), Express 5, Zod (validação) |
| Banco | PostgreSQL (Supabase em produção; PGlite embutido no desenvolvimento e nos testes), triggers e índices de integridade |
| Arquivos | Supabase Storage (ou pasta `uploads/` localmente); imagens comprimidas no navegador, tipo validado pela assinatura binária |
| Pagamentos | Mercado Pago Checkout Pro (Pix/cartão), confirmação por webhook + consulta à API |

## Vitrine online (GitHub Pages)

**https://gbrsolucoestecnologia.github.io/barbeariaescocio/** — versão de demonstração estática: mostra o site com os dados
congelados na data da publicação; agendar, comprar e o painel só funcionam no site completo.
Atualizar: com `npm run dev` rodando, `npm run build:pages` e publicar a pasta `dist-pages/` no branch `gh-pages`.

## Ver rodando no navegador (GitHub Codespaces)

[![Abrir no GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/Gbrsolucoestecnologia/barbeariaescocio)

Clique no botão, aguarde a instalação (alguns minutos na primeira vez) e o site abre sozinho numa aba nova.
O banco é local e começa vazio (só com os dados iniciais). Para entrar no painel, crie um administrador no terminal do Codespace:
`ADMIN_EMAIL=voce@exemplo.com ADMIN_INITIAL_PASSWORD='<senha temporária>' npm run bootstrap-admin`.

## Rodar em desenvolvimento

```bash
npm install
```

```bash
npm run dev
```

- Site: http://localhost:5173 · API: http://localhost:3001
- No Windows deste computador também existe o atalho `dev.cmd` (garante o Node instalado via winget no PATH).
- O banco local (Postgres embutido, PGlite) fica em `data/pg` e é criado automaticamente com os dados iniciais (perfis, categorias, formas de pagamento,
  horários e o plano **Combo Completo — R$ 35,00**).

### Primeiro administrador

O administrador inicial é criado por script no servidor — a senha **não fica** no código, no frontend nem em arquivos versionados;
apenas o hash (scrypt) é salvo. Passe a senha somente na linha de comando:

```bash
ADMIN_EMAIL=admin@seudominio.com.br ADMIN_INITIAL_PASSWORD='<senha temporária>' npm run bootstrap-admin
```

(PowerShell: `$env:ADMIN_EMAIL='...'; $env:ADMIN_INITIAL_PASSWORD='...'; npm run bootstrap-admin`)

- No primeiro login a troca de senha é obrigatória.
- Se a conta já existir, o script **não altera** a senha (seguro para rodar em toda implantação).
- **Neste computador o administrador já foi criado** no banco de desenvolvimento com a senha temporária informada.
  Acesse pelo cadeado discreto no rodapé (ou `/admin/login`) e defina a nova senha.

Recuperação de acesso sem e-mail configurado: `EMAIL=... NEW_PASSWORD=<temporária> npm run reset-password`.

### Logomarca oficial

A logomarca oficial (`brand/logo.jpg`) já foi importada e publicada. Arquivos com fundo preto são exibidos com transparência
automática no site (o fundo é removido no navegador, preservando cromados e o feixe vermelho); PNG transparente também funciona.
Para trocar pelo arquivo, salve `brand/logo.png` ou `.jpg`. Ao iniciar, o servidor publica
essa logo automaticamente **se nenhuma logo tiver sido escolhida no painel**. Depois disso, troque-a quando quiser em
**Editar Site → Identidade** (o cabeçalho, o rodapé e a abertura cinematográfica passam a usar a nova versão).

## Testes

```bash
npm test
```

Executa 16 cenários ponta a ponta (HTTP real, banco temporário isolado) cobrindo os critérios de aceitação:
alteração de imagem/preço refletida no site, produto com várias fotos, janela de 30 dias, recusa fora do expediente/pausa/
fechamento, **reserva simultânea do mesmo horário** (uma aceita, outra recusada + trigger no banco), fechamento e suspensão da
agenda, criação de usuário com permissões, bloqueio de acesso sem permissão (no servidor), venda → pedido/estoque/financeiro
consistentes, previsto × realizado, estorno sem apagar histórico, persistência após reinício, limite de tentativas de login,
CSRF e SEO.

`npm run typecheck` verifica os tipos de todo o projeto.

## Publicação na Vercel + Supabase

1. No Supabase, crie o projeto (região São Paulo) e preencha no `.env` local: `DATABASE_URL` (Transaction pooler, porta 6543),
   `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY`.
2. Copie os dados atuais do SQLite e da pasta `uploads/` para o Supabase (uma vez): `npm run migrate-sqlite`.
3. Em `vercel.json`, troque `SUPABASE_URL_AQUI` pela URL do projeto (as imagens em `/uploads/...` são servidas pelo Storage).
4. Na Vercel, defina as variáveis `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_URL`, `NODE_ENV=production` e `TRUST_PROXY=1`.
5. Publique: `npm run deploy` (gera `api/index.mjs` + `dist-vercel/` localmente e envia já compilado).

Limites: a Vercel aceita no máximo ~4,5 MB por envio, então vídeos maiores devem ser publicados por link (YouTube/Vimeo) na galeria.

## Publicação em servidor próprio

```bash
npm ci
```

```bash
npm run build
```

```bash
npm start
```

Com `NODE_ENV=production` o servidor entrega o site compilado (`dist/`), injeta título/descrição/Open Graph/JSON-LD
(LocalBusiness) a partir do banco, gera `sitemap.xml` e `robots.txt`, ativa CSP, HSTS e cookies `Secure`.

Recomendações:
- Hospede em um servidor/VPS com disco persistente (ex.: VPS Linux, Railway/Render com volume) atrás de HTTPS (Nginx/Caddy).
  Defina `TRUST_PROXY=1` quando houver proxy reverso.
- **Faça backup** do banco Postgres (o Supabase faz backups diários) e dos arquivos enviados.
- Rode `npm run bootstrap-admin` uma vez no servidor de produção.

## Variáveis de ambiente

Copie `.env.example` para `.env` (o `.env` é ignorado pelo Git).

| Variável | Obrigatória | Descrição |
|---|---|---|
| `NODE_ENV` | produção | `production` ativa build estático, CSP, HSTS e cookies seguros |
| `PORT` | não | Porta da API/servidor (padrão 3001) |
| `APP_URL` | **sim em produção** | URL pública (ex.: `https://escossio.com.br`). Usada em e-mails, retorno do pagamento, sitemap e Open Graph |
| `DATABASE_URL` | **sim em produção** | String de conexão do Postgres (Supabase). Vazio em dev = PGlite local em `data/pg` |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | produção | Storage dos arquivos enviados (bucket `SUPABASE_BUCKET`, padrão `uploads`) |
| `UPLOADS_DIR` | não | Pasta de uploads (padrão `./uploads`) |
| `TRUST_PROXY` | atrás de proxy | `1` para usar o IP real do cliente (limites de tentativas) |
| `ADMIN_EMAIL` / `ADMIN_INITIAL_PASSWORD` | só no bootstrap | Usadas apenas por `npm run bootstrap-admin` — não deixe a senha salva no `.env` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | opcional | E-mail para recuperação de senha e avisos de novos agendamentos/pedidos |
| `MP_ACCESS_TOKEN` | para pagamento online | Access Token de **produção** do Mercado Pago (Suas integrações → Credenciais) |
| `MP_WEBHOOK_SECRET` | recomendado | Chave secreta da assinatura de webhooks do Mercado Pago |
| `RATE_LIMIT_FACTOR` | não | Multiplicador dos limites públicos (usado só nos testes) |

## O que ainda depende de configuração externa

1. **Mercado Pago (Pix e cartão)** — o módulo está pronto, mas **inativo até haver credenciais**. Configure `MP_ACCESS_TOKEN`
   (e `MP_WEBHOOK_SECRET`) e cadastre o webhook `APP_URL/api/public/webhooks/mercadopago` (evento *Pagamentos*) no painel do
   Mercado Pago. Enquanto isso, o checkout oferece apenas "Combinar pelo WhatsApp" e "Pagar na barbearia" (com confirmação manual
   do pagamento no painel). Reembolsos de pagamentos online cancelados precisam ser feitos também no painel do Mercado Pago —
   o sistema registra o estorno no financeiro, mas não chama a API de reembolso.
2. **SMTP** — sem ele, nenhum e-mail é enviado (o sistema não simula envios): a recuperação de senha é feita por um administrador
   em Configurações → Usuários ou pelo script `reset-password`.
3. **WhatsApp** — os botões abrem conversas com mensagem pronta (wa.me). **Não há envio automático** de mensagens; isso exigiria
   a WhatsApp Business Platform (API oficial da Meta) com conta aprovada.
4. **Domínio e HTTPS** — necessários em produção (cookies seguros e webhook do Mercado Pago).
5. **Google Maps** — cole em Editar Site → Localização o código "Incorporar um mapa" do Google Maps.

## Conteúdo inicial a revisar no painel

Valores iniciais editáveis (não são dados reais da barbearia):
- **Profissional "Barbeiro principal"** → renomeie, envie a foto e marque "Exibir na seção Equipe" (Painel → Profissionais).
- **Endereço, telefone, WhatsApp e Instagram** → Editar Site → Localização / Contato e redes.
- **Horários**: seg–sáb 09h–12h e 13h–19h, domingo fechado → Horários e Funcionamento.
- **Duração do Combo Completo**: 60 min → Serviços e planos.
- **Textos de "Sobre"** e fotos do ambiente, banner e galeria → Editar Site / Galeria. O site não usa fotos genéricas:
  sem imagens cadastradas, exibe composições gráficas da própria identidade.

## Segurança implementada

- Senhas com scrypt + sal; troca obrigatória no primeiro acesso; política mínima (10+ caracteres, letras e números).
- Sessões no servidor (token aleatório no cookie `httpOnly`/`SameSite`, apenas o hash no banco), expiração em 12 h,
  revogação por usuário, encerramento das demais sessões ao trocar a senha.
- Bloqueio após 5 tentativas de login por e-mail / 20 por IP em 15 min; resposta idêntica para e-mails inexistentes.
- Permissões verificadas no servidor em **todas** as rotas administrativas; barbeiros só acessam a própria agenda.
- Proteção CSRF (cabeçalho obrigatório + verificação de origem), validação de entradas com Zod, CSP, uploads validados pela
  assinatura binária e servidos com `sandbox`, sanitização de links (bloqueia `javascript:`), mapa restrito ao Google Maps.
- Auditoria de login/logout, permissões, preços, agenda, cancelamentos, financeiro, estoque e exportações.
- LGPD: consentimento registrado no agendamento e na compra, política de privacidade, anonimização de clientes a pedido do
  titular preservando registros financeiros.

## Migrar para PostgreSQL / Supabase (futuro)

O esquema (`server/db/schema.sql`) usa tipos e restrições portáveis. Para migrar: traduza `INTEGER PRIMARY KEY` → `bigserial`,
os triggers de sobreposição → `EXCLUDE USING gist (professional_id WITH =, tsrange(...) WITH &&)`, troque a camada
`server/db/index.ts` por um cliente `pg` mantendo as mesmas funções (`all/get/run/tx`). Com Supabase, mantenha o backend
como está (ele aplica as permissões) e use RLS negando acesso direto do papel `anon` a todas as tabelas.

## Limitações conhecidas

- Relatórios exportam CSV; o PDF é gerado pela impressão do navegador ("Imprimir / salvar PDF").
- Pedidos são agrupados por data UTC nos relatórios de vendas (diferença possível apenas para pedidos feitos após 21h).
- O banco é PostgreSQL; as consultas passam por uma ponte síncrona (`server/db/index.ts`) que serializa as requisições de cada instância. Se o tráfego crescer muito, migre para chamadas assíncronas.
