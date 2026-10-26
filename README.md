# Estoque App

> **Inventory, orders and pricing for a small homemade food business.** Built with Next.js 16, React 19, Supabase and Vercel, and used every day in production.

**Live app:** https://estoque-app-eight.vercel.app (login required — it holds a real business's data)

*English overview below. The developer docs further down are in Portuguese, the language of the codebase and its users.*

## The story

My mother runs a small homemade savory-pie business. Stock, orders and costs were tracked by hand, in notebooks and WhatsApp messages, which made it easy to promise pies that were no longer in stock or to lose track of what had been paid.

I built this app to replace that manual process. She now uses it on her phone to register customers and orders, see what still needs to be baked, print or share order tickets, and work out how much each product really costs to make. It runs in production with her real data, so every change is tested before it reaches her.

<!-- Screenshots: save them in docs/screenshots/ and remove this comment wrapper.
![Dashboard with recent orders and low-stock alert](docs/screenshots/dashboard.png)
![Orders page with the "still to bake" warning](docs/screenshots/orders.png)
![Order ticket shared as an image](docs/screenshots/order-ticket.png)
-->

## Features

- **Dashboard** with recent orders and a low-stock alert.
- **Customers and products**: create, edit and delete; products by flavor and weight, plus made-to-order items priced per order (e.g. by weight).
- **Orders** that deduct stock automatically, with status, expected delivery date, payment method and a sequential number that restarts every month.
- **Stock shortage warning**: an order can still be saved when stock is short, and the orders page shows exactly how many units are still to be produced to deliver every pending order.
- **Order tickets** that can be printed or shared as an image, plus a stock "menu" image ready to post on WhatsApp.
- **Pricing**: ingredients, base costs and the real cost per product.
- Multiple accounts with fully separated data, light/dark theme, mobile-first responsive layout.

## Tech stack

| Layer | Tools |
| --- | --- |
| Frontend | Next.js 16 (App Router, Server Components, Server Actions), React 19, Tailwind CSS 4 |
| Backend & data | Supabase (PostgreSQL), SQL functions called via `rpc`, Supabase CLI migrations |
| Testing | Vitest, Playwright |
| Infra | Vercel (production + preview), GitHub Actions |

## Architecture

- **Multi-tenant by `tenant_id`.** Every table carries a `tenant_id` and every query filters by it. The tenant comes from the signed session, never from user input, so one account can never read another account's data.
- **Custom auth with an HMAC-signed session cookie.** Accounts are configured through environment variables; the session cookie is signed with HMAC-SHA256 and verified with a constant-time comparison (`src/lib/auth.ts`). It does not use Supabase Auth.
- **Server-only database access.** The Supabase client uses the service-role key and only exists on the server (`src/lib/supabase.ts`). The browser never talks to the database: pages are Server Components and writes go through Server Actions.
- **Business rules in the database.** Operations that touch orders and stock (`registrar_pedido`, `atualizar_pedido`, `excluir_pedido`, …) are PostgreSQL functions called via `rpc`, so each stock change happens in a single transaction. Row Level Security is enabled and `EXECUTE` on these functions is revoked from the `anon` and `authenticated` roles.
- **Schema as code.** Changes go through Supabase CLI migrations (`supabase/migrations/`), applied to a dev project first and to production only after testing.
- **Testable core.** Logic lives in pure functions in `src/lib/`; pages and actions only load data and call them.

## Testing strategy

| Layer | What it covers | Command |
| --- | --- | --- |
| Unit (Vitest) | Pure logic in `src/lib/`: session signing, stock, order numbering, dates, payment methods, product filters. No network, always in UTC like Vercel. | `npm test` |
| Database (Vitest) | The SQL functions and permissions, run against the **dev** Supabase project, each test file in its own throwaway tenant. Refuses to run against any other project. | `npm run test:db` |
| End-to-end (Playwright) | Real browser flows (login redirect, creating orders, stock shortage warning) on a dedicated dev server with a generated test account. | `npm run test:e2e` |
| CI (GitHub Actions) | Lint, type check and unit tests on every push and pull request; database and E2E tests too when the dev secrets are configured. | — |

Unit tests also run before every production build, so a failing test blocks the Vercel deploy. Every bug fix ships with a regression test that fails without the fix.

---

## Documentação (pt-BR)

Aplicação web responsiva para controle de estoque, clientes, pedidos e precificação.

Stack: Next.js 16 (App Router), React 19, Tailwind CSS 4 e Supabase. Hospedada na Vercel, com deploy automático da branch `main`.

### Rodar local

Pré-requisito: Node.js 20 ou mais recente.

```powershell
cd C:\Users\Leo\Projetos\estoque-app
npm install
npm run dev
```

Abra http://localhost:3000. Para testar pelo celular na mesma rede, use `npm run dev -- --hostname 0.0.0.0`.

### Variáveis de ambiente

Copie `.env.example` para `.env.local` e preencha:

| Variável | Para que serve |
| --- | --- |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Acesso ao banco (só no servidor) |
| `AUTH_USER`, `AUTH_PASS`, `AUTH_TENANT_1`, `AUTH_APP_NAME_1` | Conta de login principal |
| `AUTH_USER_2`, `AUTH_PASS_2`, `AUTH_TENANT_2`, `AUTH_APP_NAME_2` | Segunda conta (opcional) |
| `AUTH_SESSION_SECRET` | Assina o cookie de sessão |

Localmente, use sempre o Supabase de **dev**, nunca o de produção. Na Vercel, Production aponta para o banco de produção, enquanto Preview e Development apontam para o de dev.

### Banco de dados

As mudanças de schema são feitas por migrations da [Supabase CLI](https://supabase.com/docs/guides/local-development/cli/getting-started), em `supabase/migrations/`. O `supabase/schema.sql` é uma cópia de referência do schema completo.

Primeira vez: `npx supabase login` e `npx supabase link --project-ref <id do projeto de dev>`.

Para alterar o schema:

1. `npx supabase migration new nome_da_mudanca` e escreva o SQL no arquivo criado.
2. Com a CLI ligada ao **dev**, rode `npx supabase db push` e teste.
3. Depois de validado, ligue a CLI à produção, rode `npx supabase db push` e volte o link para o dev.
4. Atualize `supabase/schema.sql`.

`npx supabase migration list` mostra quais migrations já foram aplicadas no banco ligado.

### Scripts

- `npm run dev` — servidor de desenvolvimento
- `npm run lint` — ESLint
- `npm run build` — build de produção
- `npx tsc --noEmit` — checagem de tipos

### Funcionalidades

- Login com sessão assinada e dados separados por conta (multi-tenant)
- Dashboard
- Clientes, produtos e pedidos: cadastro, edição e exclusão
- Pedidos com baixa automática de estoque, status, data de entrega prevista e impressão de comanda
- Precificação: ingredientes, custos base e custo por produto
- Tema claro/escuro
