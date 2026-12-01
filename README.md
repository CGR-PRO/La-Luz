# LA LUZ — Perfumaria de Luxo

E-commerce completo de perfumes (importados, nacionais e árabes) com loja pública, checkout Pix real e painel administrativo.

**Stack:** Next.js 14 (App Router) · TypeScript · CSS próprio (sem framework) · Supabase (Postgres, Auth, Storage, RLS) · Mercado Pago (Pix) · Vercel

## Os 6 arquivos principais

| Arquivo | Equivale a | Responsabilidade |
|---|---|---|
| `src/loja/index.tsx` | `index.html` | Estrutura da loja: cabeçalho, menu, banners, catálogo, produto, ofertas, lançamentos, carrinho, checkout, Pix |
| `src/loja/style.css` | `style.css` | Todo o visual da loja (preto e dourado, responsivo, animações) — regras sob `.loja` |
| `src/loja/script.ts` | `script.js` | Lógica da loja: carrinho, pesquisa e filtros, cálculos, checkout, Pix, comunicação com o servidor |
| `src/admin/admin.tsx` | `admin.html` | Estrutura do painel: login, menu lateral, dashboard, produtos, pedidos, estoque, clientes, cupons, personalização |
| `src/admin/admin.css` | `admin.css` | Todo o visual do painel — regras sob `.painel`, prefixo `adm-` |
| `src/admin/admin.ts` | `admin.js` | Lógica do painel: autenticação, produtos, preços, uploads, estoque, pedidos, cupons, configurações (Server Actions) |

Os CSS são independentes: a loja importa só `style.css` (em `src/app/(store)/layout.tsx`) e o painel só `admin.css` (em `src/app/admin/layout.tsx`). Os JavaScript também: `script.ts` nunca importa nada do painel e `admin.ts` nada da loja.

**Por que `.tsx`/`.ts` e não `.html`/`.js`:** no Next.js a marcação é escrita em TSX e renderizada no servidor (SEO e segurança preservados). Os arquivos de suporte que continuam existindo são o que o Next.js exige ou o que **não pode** ir para o navegador:
- `src/app/**` — rotas finas: cada página só carrega dados e entrega para `index.tsx` ou `admin.tsx`.
- `src/app/api/**` — checkout, webhook do Mercado Pago, validação de carrinho/cupom, status do pedido, cron.
- `src/lib/**` — acesso ao Supabase no servidor, Mercado Pago, regras de preço e pedidos (com a service role e o token do gateway, que nunca podem estar em `script.ts`).
- `src/middleware.ts` — proteção de `/admin`. · `supabase/` — banco, RLS e funções.

> Como `admin.ts` e `admin.tsx` têm o mesmo nome, os imports usam a extensão explícita (`@/admin/admin.ts` / `@/admin/admin.tsx`), habilitado por `allowImportingTsExtensions` no `tsconfig.json`.


---

## 1. O que está incluído

### Loja pública
| Rota | Conteúdo |
|---|---|
| `/` | Banner principal, garantias, mais vendidos, lançamentos, categorias, banner promocional, destaques, ofertas |
| `/perfumes` | Catálogo com busca e filtros (marca, categoria, gênero, faixa de preço, mais vendidos, lançamentos, ofertas) e ordenação |
| `/masculinos` `/femininos` `/unissex` `/ofertas` | Catálogo pré-filtrado |
| `/produto/[slug]` | Galeria, descrição, notas olfativas, família, volume, preço, quantidade, estoque, entrega, relacionados, SEO (JSON-LD) |
| `/carrinho` | Carrinho persistente (localStorage), quantidades, cupom, subtotal/frete/total — **preços e estoque reconferidos no servidor** |
| `/checkout` | Dados pessoais, CPF validado, CEP com preenchimento automático (ViaCEP), pagamento Pix |
| `/pedido/[id]?t=…` | QR Code Pix, copia e cola, contagem regressiva, atualização automática quando o pagamento é aprovado |
| `/politicas/[entrega\|trocas\|privacidade]` | Políticas editáveis pelo painel |

### Painel `/admin` (protegido)
- **Dashboard:** faturamento total, vendas do dia/mês, pedidos, pendentes, produtos, estoque baixo, gráfico 7/30/90 dias, atividades recentes.
- **Produtos:** cadastrar, editar, excluir, fotos (enviar, substituir, reordenar, definir principal, excluir), preço e promoção, volume, categoria, gênero, notas olfativas, estoque, ativar/desativar, marcar lançamento/destaque/mais vendido (com alternância rápida na lista).
- **Pedidos:** lista com busca e filtros, detalhe com cliente, itens, valores, pagamento (Pix aprovado/pendente), histórico, atualização de status e rastreio, reconsulta ao gateway.
- **Estoque:** entradas/saídas com motivo, alerta de estoque baixo, histórico de movimentações (vendas, cancelamentos, ajustes).
- **Clientes:** lista, contatos, total gasto, histórico de pedidos.
- **Cupons:** percentual ou valor fixo, pedido mínimo, início/validade, limite de usos, ativar/desativar.
- **Personalização:** banner principal e promocional (imagem + textos + botão), títulos das seções, categorias (com imagem), WhatsApp, Instagram, contatos, frete, políticas.

Tudo o que é salvo no painel aparece na loja imediatamente.

---

## 2. Instalação

### 2.1 Supabase
1. Crie um projeto em [supabase.com](https://supabase.com).
2. Em **SQL Editor**, execute na ordem:
   - `supabase/migrations/0001_schema.sql`
   - `supabase/migrations/0002_storage_and_settings.sql`
3. Crie o usuário do proprietário em **Authentication → Users → Add user** (e-mail + senha, marque *Auto Confirm*).
4. Edite o e-mail em `supabase/create_admin.sql` e execute-o no SQL Editor.
5. Em **Authentication → Providers → Email**, desative *Enable sign ups* (só o proprietário entra no painel).
6. Copie de **Project Settings → API**: `Project URL`, `anon key` e `service_role key`.

### 2.2 Mercado Pago (Pix)
1. Crie uma aplicação em **Mercado Pago Developers → Suas integrações** (produto: Checkout API / Pagamentos online).
2. A conta precisa ter uma **chave Pix cadastrada**.
3. Copie o **Access Token de produção** → `MERCADOPAGO_ACCESS_TOKEN`.
4. Em **Webhooks**, configure:
   - URL: `https://SEU-DOMINIO/api/webhooks/mercadopago`
   - Evento: **Pagamentos**
   - Copie a **assinatura secreta** → `MERCADOPAGO_WEBHOOK_SECRET`.

> Para testes, use as credenciais de teste e usuários de teste do Mercado Pago. Pagamentos reais só são aprovados com credenciais de produção.

### 2.3 Rodando localmente
```bash
cp .env.example .env.local   # preencha as variáveis
npm install
npm run dev                  # http://localhost:3000  ·  painel: /admin
```
O webhook não alcança `localhost`; localmente o status é confirmado pela consulta automática que a página do pedido faz ao gateway. Para testar o webhook, use um túnel (ex.: `ngrok`) e defina `NEXT_PUBLIC_SITE_URL` com a URL pública.

### 2.4 Deploy na Vercel
1. Importe o repositório na Vercel.
2. Cadastre todas as variáveis do `.env.example` em **Settings → Environment Variables**.
3. Faça o deploy e atualize a URL do webhook no Mercado Pago com o domínio final.
4. **Cron:** `vercel.json` cancela Pix expirados a cada 15 min. No plano Hobby a Vercel só permite cron diário — troque o `schedule` para `"0 6 * * *"` ou use o plano Pro. (Pedidos expirados também são tratados ao abrir a página do pedido.)

---

## 3. Fluxo de pagamento (sem simulação)

```
Cliente → /api/checkout
  ├─ valida dados (zod, CPF, CEP, UF)
  ├─ recalcula preços, estoque, cupom e frete NO SERVIDOR
  ├─ cria cliente, pedido, itens
  └─ cria Pix no Mercado Pago (idempotente) → QR Code + copia e cola

Mercado Pago → /api/webhooks/mercadopago
  ├─ valida assinatura HMAC (x-signature)
  ├─ reconsulta o pagamento na API do gateway (fonte da verdade)
  ├─ confere referência e valor com o pedido
  └─ confirm_order_payment() [transação no banco]
        ├─ pedido → "Pagamento aprovado"
        ├─ baixa de estoque + movimentação "venda"
        ├─ contabiliza uso do cupom
        └─ idempotente (notificações repetidas não duplicam nada)
```
Redundâncias: a página do pedido consulta o gateway enquanto aguarda; o admin tem o botão "Reconsultar pagamento"; o cron expira Pix vencidos.

O painel **não permite** aprovar pagamento manualmente — apenas o gateway aprova. Pedidos só avançam para preparação/envio depois do Pix confirmado.

---

## 4. Segurança
- RLS em todas as tabelas: o público lê apenas produtos/categorias ativos e o conteúdo da vitrine; clientes, pedidos, pagamentos, cupons e estoque são acessíveis **somente a administradores**.
- Funções sensíveis (`confirm_order_payment`) executáveis apenas pela service role; `adjust_stock` e `cancel_order` verificam `is_admin()`.
- Storage: leitura pública das imagens; upload/alteração/exclusão só para administradores.
- `/admin` protegido no middleware **e** em cada página e em cada função de `admin.ts` (toda Server Action verifica administrador antes de agir).
- Chaves secretas (`SUPABASE_SERVICE_ROLE_KEY`, `MERCADOPAGO_*`, `CRON_SECRET`) nunca usam prefixo `NEXT_PUBLIC_`.
- A página do pedido exige um token aleatório por pedido (não é possível ver pedidos alheios trocando o ID).
- Cadastros de clientes existentes não são sobrescritos por novos checkouts com o mesmo e-mail.
- Cabeçalhos de segurança configurados em `next.config.mjs`.

---

## 5. Estrutura
```
src/loja/index.tsx       ┐
src/loja/style.css       ├ loja pública (3 arquivos principais)
src/loja/script.ts       ┘
src/admin/admin.tsx      ┐
src/admin/admin.css      ├ painel administrativo (3 arquivos principais)
src/admin/admin.ts       ┘
src/app/(store)/         rotas da loja (carregam dados → index.tsx)
src/app/admin/           rotas do painel (carregam dados → admin.tsx)
src/app/api/             checkout, carrinho, cupom, webhook, status do pedido, cron
src/lib/                 Supabase (servidor), dados, preços, pedidos, Mercado Pago, uploads
src/middleware.ts        proteção de /admin
supabase/migrations/     schema, RLS, funções, storage, configurações iniciais
```

## 6. Primeiros passos após o deploy
1. Entre em `/admin` → **Personalização**: envie o banner, configure WhatsApp, Instagram, frete e políticas.
2. **Produtos → Novo perfume**: cadastre com fotos profissionais (proporção 4:5).
3. Faça uma compra real de baixo valor para validar Pix + webhook ponta a ponta.

## 7. Observações e próximos passos sugeridos
- **Frete:** valor fixo com frete grátis acima de um valor (configurável). Cálculo por CEP (Correios/Melhor Envio) pode ser adicionado em `src/lib/pricing.ts`.
- **Reserva de estoque:** o estoque é baixado na confirmação do pagamento, como especificado. Se dois clientes pagarem a última unidade ao mesmo tempo, o segundo pedido é aprovado com um alerta visível no painel para tratativa.
- **E-mails transacionais** (confirmação, envio) e **limite de requisições** no checkout são recomendados antes de grande volume de tráfego.
