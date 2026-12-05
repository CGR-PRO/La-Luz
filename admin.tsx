'use client';
/**
 * =====================================================================
 * LA LUZ — admin.tsx  (estrutura do painel administrativo · equivalente ao admin.html)
 * =====================================================================
 * Toda a marcação do painel /admin fica aqui:
 *
 *   • Login · Estrutura (menu lateral, cabeçalho móvel)
 *   • Dashboard com indicadores e gráfico de vendas
 *   • Produtos: lista, cadastro/edição, preços, fotografias
 *   • Pedidos: lista, detalhe, atualização de status
 *   • Estoque · Clientes · Cupons · Personalização da loja
 *
 * Visual: ./admin.css (importado aqui; todas as regras sob .painel)
 * Lógica: ./admin.ts (Server Actions com verificação de administrador)
 *
 * Os dados chegam por props das rotas do Next.js (src/app/admin/...),
 * que os carregam com as funções de admin.ts.
 */
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useOptimistic, useRef, useState, useTransition, type ReactNode } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import './admin.css';
import {
  adjustStock,
  createCoupon,
  deleteCoupon,
  deleteImage,
  deleteProduct,
  moveImage,
  recheckPayment,
  replaceImage,
  saveCategory,
  saveProduct,
  saveSettings,
  signIn,
  signOut,
  toggleCoupon,
  toggleProduct,
  updateOrderStatus,
  type CustomerDetail,
  type CustomerRow,
  type FormState,
  type OrderDetail,
  type OrderRow,
  type ProductRow,
  type StockMove,
  type StockProduct,
} from './admin.ts';
import { formatBRL, formatDate, formatDay, whatsappLink } from '@/shared';
import {
  GENDER_LABEL,
  ORDER_STATUS_LABEL,
  PAYMENT_STATUS_LABEL,
  type Category,
  type Coupon,
  type Order,
  type OrderStatus,
  type PaymentStatus,
  type Product,
  type ProductImage,
} from '@/shared';

// =====================================================================
// COMPONENTES BÁSICOS
// =====================================================================
function Logo({ href = '/admin' }: { href?: string }) {
  return (
    <Link href={href} className="adm-logo" aria-label="LA LUZ">
      <span className="adm-logo__name">LA&nbsp;LUZ</span>
      <span className="adm-logo__tag">Parfumerie</span>
    </Link>
  );
}

function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: ReactNode }) {
  return (
    <div className="adm-head">
      <div>
        <h1 className="adm-title">{title}</h1>
        {subtitle && <p className="adm-muted">{subtitle}</p>}
      </div>
      {action && <div className="adm-head__actions">{action}</div>}
    </div>
  );
}

function Stat({ label, value, hint, href }: { label: string; value: string | number; hint?: string; href?: string }) {
  const inner = (
    <div className="adm-stat">
      <p className="adm-stat__label">{label}</p>
      <p className="adm-stat__value">{value}</p>
      {hint && <p className="adm-stat__hint">{hint}</p>}
    </div>
  );
  return href ? <Link href={href} className="adm-stat-link">{inner}</Link> : inner;
}

function OrderBadge({ status }: { status: OrderStatus }) {
  return <span className={`adm-badge adm-badge--${status}`}>{ORDER_STATUS_LABEL[status]}</span>;
}
function PaymentBadge({ status }: { status: PaymentStatus }) {
  const tone = status === 'aprovado' ? 'ok' : status === 'pendente' ? 'wait' : 'bad';
  return <span className={`adm-badge adm-badge--${tone}`}>{PAYMENT_STATUS_LABEL[status]}</span>;
}

function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: boolean }) {
  return (
    <div className="adm-table-wrap">
      <table className="adm-table">
        <thead><tr>{head.map((h, i) => <th key={`${h}-${i}`}>{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
      {empty && <p className="adm-empty">Nenhum registro encontrado.</p>}
    </div>
  );
}

function Toggle({ name, label, defaultChecked }: { name: string; label: string; defaultChecked?: boolean }) {
  return (
    <label className="adm-check">
      <input type="checkbox" name={name} defaultChecked={defaultChecked} />
      {label}
    </label>
  );
}

function SubmitButton({ children, className = 'adm-btn adm-btn--gold', pendingText = 'Salvando…' }: { children: ReactNode; className?: string; pendingText?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={className}>{pending ? pendingText : children}</button>;
}

function FormMessage({ state }: { state: FormState }) {
  if (!state) return null;
  if (state.error) return <p className="adm-msg adm-msg--error" role="alert">{state.error}</p>;
  if (state.message) return <p className="adm-msg adm-msg--ok" role="status">{state.message}</p>;
  return null;
}

function DeleteButton({ action, label = 'Excluir', confirmText = 'Tem certeza? Esta ação não pode ser desfeita.' }: {
  action: () => Promise<void>; label?: string; confirmText?: string;
}) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => confirm(confirmText) && start(() => action())} className="adm-btn adm-btn--danger">
      {pending ? 'Excluindo…' : label}
    </button>
  );
}

/** Interruptor com atualização otimista (muda na hora e confirma no servidor). */
function QuickToggle({ value, onToggle, label }: { value: boolean; onToggle: (v: boolean) => Promise<void>; label: string }) {
  const [pending, start] = useTransition();
  const [optimistic, set] = useOptimistic(value);
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={optimistic}
      disabled={pending}
      onClick={() => start(async () => { set(!optimistic); await onToggle(!optimistic); })}
      className={`adm-switch ${optimistic ? 'is-on' : ''}`}
    >
      <span />
    </button>
  );
}

function FilterBar({ children }: { children: ReactNode }) {
  return <form className="adm-filters">{children}</form>;
}

// =====================================================================
// LOGIN
// =====================================================================
export function LoginView({ next, initialError }: { next?: string; initialError?: string }) {
  const [state, action] = useFormState<FormState, FormData>(signIn, initialError ? { error: initialError } : null);
  return (
    <div className="painel">
      <div className="adm-login">
        <Logo href="/" />
        <p className="adm-eyebrow">Painel administrativo</p>
        <form action={action} className="adm-login__form">
          <input type="hidden" name="next" value={next ?? ''} />
          <div>
            <label className="adm-label" htmlFor="email">E-mail</label>
            <input id="email" name="email" type="email" required autoComplete="email" className="adm-input" />
          </div>
          <div>
            <label className="adm-label" htmlFor="password">Senha</label>
            <input id="password" name="password" type="password" required autoComplete="current-password" className="adm-input" />
          </div>
          <FormMessage state={state} />
          <SubmitButton className="adm-btn adm-btn--gold adm-btn--block" pendingText="Entrando…">Entrar</SubmitButton>
        </form>
      </div>
    </div>
  );
}

// =====================================================================
// ESTRUTURA (menu lateral)
// =====================================================================
const MENU = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/pedidos', label: 'Pedidos' },
  { href: '/admin/produtos', label: 'Produtos' },
  { href: '/admin/estoque', label: 'Estoque' },
  { href: '/admin/clientes', label: 'Clientes' },
  { href: '/admin/cupons', label: 'Cupons' },
  { href: '/admin/personalizacao', label: 'Personalização' },
];

export function AdminShell({ shell, children }: { shell: { email: string; pending: number; lowStock: number }; children: ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const active = (h: string) => (h === '/admin' ? path === '/admin' : path.startsWith(h));

  const nav = (
    <nav className="adm-nav">
      {MENU.map((i) => (
        <Link key={i.href} href={i.href} className={`adm-nav__link ${active(i.href) ? 'is-active' : ''}`}>
          {i.label}
          {i.href === '/admin/pedidos' && shell.pending > 0 && <span className="adm-pill">{shell.pending}</span>}
          {i.href === '/admin/estoque' && shell.lowStock > 0 && <span className="adm-pill adm-pill--alert">{shell.lowStock}</span>}
        </Link>
      ))}
    </nav>
  );
  const logout = (
    <form action={signOut}>
      <button className="adm-link">Sair</button>
    </form>
  );

  return (
    <div className="painel">
      <div className="adm-layout">
        <div className="adm-mobilebar">
          <Logo />
          <button className="adm-burger" onClick={() => setOpen((v) => !v)} aria-label="Menu" aria-expanded={open}>
            <span /><span /><span />
          </button>
        </div>
        {open && <div className="adm-mobilemenu">{nav}<div className="adm-mobilemenu__foot">{logout}</div></div>}

        <aside className="adm-sidebar">
          <div className="adm-sidebar__brand"><Logo /><p className="adm-eyebrow">Administração</p></div>
          <div className="adm-sidebar__nav">{nav}</div>
          <div className="adm-sidebar__foot">
            <p className="adm-truncate">{shell.email}</p>
            <div className="adm-row">
              <Link href="/" target="_blank" className="adm-link">Ver loja ↗</Link>
              {logout}
            </div>
          </div>
        </aside>
        <div className="adm-content">{children}</div>
      </div>
    </div>
  );
}

// =====================================================================
// DASHBOARD
// =====================================================================
export function DashboardView({ data }: {
  data: {
    days: number;
    metrics: Record<string, number>;
    series: { day: string; revenue: number; orders: number }[];
    recent: Pick<Order, 'id' | 'number' | 'customer_name' | 'total' | 'status' | 'created_at'>[];
    moves: { id: string; delta: number; reason: string; created_at: string; product: { name: string } | null }[];
    low: { id: string; name: string; brand: string; stock: number }[];
  };
}) {
  const m = data.metrics;
  return (
    <>
      <PageHeader title="Dashboard" subtitle="Visão geral da operação LA LUZ" />
      <div className="adm-stats">
        <Stat label="Faturamento total" value={formatBRL(m.revenue_total)} hint="Pedidos pagos" />
        <Stat label="Vendas do dia" value={formatBRL(m.revenue_today)} hint={`${m.orders_today ?? 0} pedido(s) pagos hoje`} />
        <Stat label="Vendas do mês" value={formatBRL(m.revenue_month)} hint={`${m.orders_month ?? 0} pedido(s) pagos no mês`} />
        <Stat label="Pedidos" value={m.orders_total ?? 0} hint="Total registrado" href="/admin/pedidos" />
        <Stat label="Pedidos pendentes" value={m.orders_pending ?? 0} hint="Aguardando pagamento, aprovados ou em preparação" href="/admin/pedidos?status=pendentes" />
        <Stat label="Produtos cadastrados" value={m.products_total ?? 0} href="/admin/produtos" />
        <Stat label="Estoque baixo" value={m.products_low_stock ?? 0} hint="Produtos ativos no limite" href="/admin/estoque?filtro=baixo" />
        <div className="adm-stat adm-stat--actions">
          <Link href="/admin/produtos/novo" className="adm-btn adm-btn--gold">Novo perfume</Link>
          <Link href="/admin/cupons" className="adm-btn adm-btn--outline">Criar cupom</Link>
        </div>
      </div>

      <div className="adm-section">
        <div className="adm-tabs">
          {[7, 30, 90].map((d) => (
            <Link key={d} href={`/admin?dias=${d}`} className={`adm-tab ${d === data.days ? 'is-active' : ''}`}>{d} dias</Link>
          ))}
        </div>
        <SalesChart data={data.series} />
      </div>

      <div className="adm-split">
        <section>
          <div className="adm-section-head">
            <h2 className="adm-h2">Pedidos recentes</h2>
            <Link href="/admin/pedidos" className="adm-link adm-gold">Ver todos</Link>
          </div>
          <Table head={['Pedido', 'Cliente', 'Total', 'Status', 'Data']} empty={!data.recent.length}>
            {data.recent.map((o) => (
              <tr key={o.id}>
                <td><Link href={`/admin/pedidos/${o.id}`} className="adm-gold">#{o.number}</Link></td>
                <td>{o.customer_name}</td>
                <td>{formatBRL(o.total)}</td>
                <td><OrderBadge status={o.status} /></td>
                <td className="adm-muted">{formatDate(o.created_at)}</td>
              </tr>
            ))}
          </Table>
        </section>
        <section className="adm-stack">
          <div>
            <h2 className="adm-h2">Estoque baixo</h2>
            <div className="adm-card adm-list">
              {data.low.length ? data.low.map((p) => (
                <Link key={p.id} href={`/admin/estoque?produto=${p.id}`} className="adm-list__row">
                  <span>{p.name} <span className="adm-muted">· {p.brand}</span></span>
                  <span className={p.stock === 0 ? 'adm-red' : 'adm-gold'}>{p.stock} un.</span>
                </Link>
              )) : <p className="adm-list__empty">Nenhum produto com estoque baixo.</p>}
            </div>
          </div>
          <div>
            <h2 className="adm-h2">Atividades recentes</h2>
            <ul className="adm-card adm-list">
              {data.moves.length ? data.moves.map((mv) => (
                <li key={mv.id} className="adm-list__row">
                  <span>
                    <span className={mv.delta > 0 ? 'adm-green' : 'adm-red'}>{mv.delta > 0 ? '+' : ''}{mv.delta}</span>{' '}
                    {mv.product?.name ?? 'Produto removido'} <span className="adm-muted">· {mv.reason}</span>
                  </span>
                  <span className="adm-muted adm-small">{formatDate(mv.created_at)}</span>
                </li>
              )) : <li className="adm-list__empty">Sem movimentações ainda.</li>}
            </ul>
          </div>
        </section>
      </div>
    </>
  );
}

function SalesChart({ data }: { data: { day: string; revenue: number; orders: number }[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => Number(d.revenue)));
  const W = 900, H = 240, pad = 28;
  const bw = (W - pad * 2) / Math.max(1, data.length);
  const total = data.reduce((s, d) => s + Number(d.revenue), 0);
  const h = hover != null ? data[hover] : null;

  return (
    <div className="adm-card adm-chart">
      <div className="adm-chart__head">
        <div>
          <p className="adm-stat__label">Vendas — últimos {data.length} dias</p>
          <p className="adm-chart__total">{formatBRL(total)}</p>
        </div>
        <p className="adm-chart__hover">
          {h ? <>{formatDay(h.day)}: <span className="adm-gold">{formatBRL(h.revenue)}</span> · {h.orders} pedido(s)</> : 'Passe o cursor sobre as barras'}
        </p>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="adm-chart__svg" role="img" aria-label="Gráfico de vendas por dia">
        {[0.25, 0.5, 0.75, 1].map((t) => (
          <line key={t} x1={pad} x2={W - pad} y1={H - pad - (H - pad * 2) * t} y2={H - pad - (H - pad * 2) * t} className="adm-chart__grid" />
        ))}
        {data.map((d, i) => {
          const rev = Number(d.revenue);
          const bh = Math.max(((H - pad * 2) * rev) / max, rev > 0 ? 2 : 0);
          return (
            <g key={d.day} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={pad + i * bw} y={pad} width={bw} height={H - pad * 2} fill="transparent" />
              <rect x={pad + i * bw + bw * 0.18} y={H - pad - bh} width={bw * 0.64} height={bh} className={`adm-chart__bar ${hover === i ? 'is-hover' : hover != null ? 'is-dim' : ''}`} />
              {(i % Math.ceil(data.length / 8) === 0 || i === data.length - 1) && (
                <text x={pad + i * bw + bw / 2} y={H - 8} textAnchor="middle" className="adm-chart__label">{formatDay(d.day)}</text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// =====================================================================
// PRODUTOS
// =====================================================================
export function ProductsView({ products, q, status, deleted }: { products: ProductRow[]; q?: string; status?: string; deleted?: boolean }) {
  return (
    <>
      <PageHeader title="Produtos" subtitle={`${products.length} perfume(s)`} action={<Link href="/admin/produtos/novo" className="adm-btn adm-btn--gold">Novo perfume</Link>} />
      {deleted && <p className="adm-msg adm-msg--ok adm-mb">Produto excluído.</p>}
      <FilterBar>
        <input name="q" defaultValue={q} placeholder="Buscar por nome ou marca" className="adm-input adm-input--inline" />
        <select name="status" defaultValue={status ?? ''} className="adm-input adm-input--select">
          <option value="">Todos</option>
          <option value="ativos">Ativos</option>
          <option value="inativos">Inativos</option>
        </select>
        <button className="adm-btn adm-btn--outline">Filtrar</button>
      </FilterBar>

      <Table head={['Perfume', 'Preço', 'Estoque', 'Ativo', 'Lançamento', 'Destaque', 'Mais vendido', '']} empty={!products.length}>
        {products.map((p) => {
          const img = p.images?.slice().sort((a, b) => a.position - b.position)[0]?.url;
          const low = p.stock <= p.low_stock_threshold;
          return (
            <tr key={p.id}>
              <td>
                <div className="adm-prod">
                  <div className="adm-thumb">{img && <Image src={img} alt="" fill sizes="44px" className="adm-cover" />}</div>
                  <div>
                    <Link href={`/admin/produtos/${p.id}`} className="adm-strong">{p.name}</Link>
                    <p className="adm-muted adm-small">{p.brand} · {p.volume_ml}ml · {GENDER_LABEL[p.gender]}{p.category ? ` · ${p.category.name}` : ''}</p>
                  </div>
                </div>
              </td>
              <td>
                {p.promo_price != null
                  ? <><span className="adm-strike">{formatBRL(p.price)}</span><br />{formatBRL(p.promo_price)}</>
                  : formatBRL(p.price)}
              </td>
              <td className={p.stock === 0 ? 'adm-red' : low ? 'adm-gold' : ''}>{p.stock}</td>
              <td><QuickToggle label="Ativo" value={p.active} onToggle={(v) => toggleProduct(p.id, 'active', v)} /></td>
              <td><QuickToggle label="Lançamento" value={p.is_new} onToggle={(v) => toggleProduct(p.id, 'is_new', v)} /></td>
              <td><QuickToggle label="Destaque" value={p.is_featured} onToggle={(v) => toggleProduct(p.id, 'is_featured', v)} /></td>
              <td><QuickToggle label="Mais vendido" value={p.is_bestseller} onToggle={(v) => toggleProduct(p.id, 'is_bestseller', v)} /></td>
              <td className="adm-right"><Link href={`/admin/produtos/${p.id}`} className="adm-link adm-gold">Editar</Link></td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

/** Tela de cadastro (product = undefined) ou edição de perfume. */
export function ProductEditorView({ product, categories, created }: { product?: Product & { images: ProductImage[] }; categories: Category[]; created?: boolean }) {
  return (
    <>
      <PageHeader
        title={product ? product.name : 'Novo perfume'}
        subtitle={product ? `${product.brand} · ${product.volume_ml} ml` : 'Após cadastrar, o perfume aparece automaticamente na loja (se estiver ativo).'}
        action={product && (
          <>
            {product.active && <Link href={`/produto/${product.slug}`} target="_blank" className="adm-btn adm-btn--outline">Ver na loja ↗</Link>}
            <DeleteButton action={() => deleteProduct(product.id)} label="Excluir produto" />
          </>
        )}
      />
      {created && <p className="adm-msg adm-msg--ok adm-banner">Perfume cadastrado com sucesso.</p>}
      {product && (
        <section className="adm-section">
          <h2 className="adm-h2">Fotografias</h2>
          <ImageManager images={product.images} />
        </section>
      )}
      <ProductForm product={product} categories={categories} />
    </>
  );
}

const decimal = (v: number | null | undefined) => (v == null ? '' : String(v).replace('.', ','));

function ProductForm({ product: p, categories }: { product?: Product; categories: Category[] }) {
  const [state, action] = useFormState<FormState, FormData>(saveProduct, null);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews]);

  return (
    <form action={action} className="adm-form">
      {p && <input type="hidden" name="id" value={p.id} />}

      <section className="adm-card adm-grid adm-grid--2">
        <h2 className="adm-h2 adm-col-full">Informações</h2>
        <div><label className="adm-label">Nome do perfume *</label><input name="name" required defaultValue={p?.name} className="adm-input" /></div>
        <div><label className="adm-label">Marca *</label><input name="brand" required defaultValue={p?.brand} className="adm-input" /></div>
        <div>
          <label className="adm-label">Categoria</label>
          <select name="category_id" defaultValue={p?.category_id ?? ''} className="adm-input">
            <option value="">Sem categoria</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </div>
        <div>
          <label className="adm-label">Gênero *</label>
          <select name="gender" defaultValue={p?.gender ?? 'unissex'} className="adm-input">
            <option value="masculino">Masculino</option>
            <option value="feminino">Feminino</option>
            <option value="unissex">Unissex</option>
          </select>
        </div>
        <div><label className="adm-label">Volume (ml) *</label><input name="volume_ml" type="number" min={1} required defaultValue={p?.volume_ml ?? 100} className="adm-input" /></div>
        <div><label className="adm-label">Família olfativa</label><input name="olfactory_family" placeholder="Ex.: Oriental Amadeirado" defaultValue={p?.olfactory_family ?? ''} className="adm-input" /></div>
        <div className="adm-col-full"><label className="adm-label">Resumo (aparece em buscas e compartilhamentos)</label><input name="short_description" maxLength={200} defaultValue={p?.short_description ?? ''} className="adm-input" /></div>
        <div className="adm-col-full"><label className="adm-label">Descrição completa</label><textarea name="description" rows={6} defaultValue={p?.description} className="adm-input" /></div>
      </section>

      <section className="adm-card adm-grid adm-grid--3">
        <h2 className="adm-h2 adm-col-full">Notas olfativas <span className="adm-muted adm-small">(separe por vírgula)</span></h2>
        <div><label className="adm-label">Topo</label><textarea name="notes_top" rows={2} defaultValue={p?.notes_top.join(', ')} className="adm-input" /></div>
        <div><label className="adm-label">Coração</label><textarea name="notes_heart" rows={2} defaultValue={p?.notes_heart.join(', ')} className="adm-input" /></div>
        <div><label className="adm-label">Fundo</label><textarea name="notes_base" rows={2} defaultValue={p?.notes_base.join(', ')} className="adm-input" /></div>
      </section>

      <section className="adm-card adm-grid adm-grid--4">
        <h2 className="adm-h2 adm-col-full">Preço e estoque</h2>
        <div><label className="adm-label">Preço original (R$) *</label><input name="price" inputMode="decimal" required defaultValue={decimal(p?.price)} placeholder="499,90" className="adm-input" /></div>
        <div><label className="adm-label">Preço promocional (R$)</label><input name="promo_price" inputMode="decimal" defaultValue={decimal(p?.promo_price)} placeholder="Vazio = sem promoção" className="adm-input" /></div>
        <div><label className="adm-label">Estoque (unidades)</label><input name="stock" type="number" min={0} defaultValue={p?.stock ?? 0} className="adm-input" /></div>
        <div><label className="adm-label">Alerta de estoque baixo</label><input name="low_stock_threshold" type="number" min={0} defaultValue={p?.low_stock_threshold ?? 3} className="adm-input" /></div>
        {p && <p className="adm-muted adm-small adm-col-full">Alterar o estoque aqui registra uma movimentação de ajuste. Para entradas e saídas detalhadas, use a tela Estoque.</p>}
      </section>

      <section className="adm-card adm-grid adm-grid--4">
        <h2 className="adm-h2 adm-col-full">Visibilidade e vitrines</h2>
        <Toggle name="active" label="Ativo (visível na loja)" defaultChecked={p?.active ?? true} />
        <Toggle name="is_new" label="Lançamento" defaultChecked={p?.is_new} />
        <Toggle name="is_featured" label="Destaque na página inicial" defaultChecked={p?.is_featured} />
        <Toggle name="is_bestseller" label="Mais vendido" defaultChecked={p?.is_bestseller} />
      </section>

      <section className="adm-card">
        <h2 className="adm-h2">{p ? 'Adicionar fotografias' : 'Fotografias'}</h2>
        <p className="adm-muted adm-small">JPG, PNG, WEBP ou AVIF até 5 MB. A primeira foto é a principal. Proporção ideal 4:5.</p>
        <input
          type="file"
          name="images"
          multiple
          accept="image/jpeg,image/png,image/webp,image/avif"
          className="adm-file"
          onChange={(e) => setPreviews(Array.from(e.target.files ?? []).map((f) => URL.createObjectURL(f)))}
        />
        {previews.length > 0 && (
          <div className="adm-previews">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {previews.map((src) => <img key={src} src={src} alt="" />)}
          </div>
        )}
      </section>

      <div className="adm-savebar">
        <SubmitButton>{p ? 'Salvar alterações' : 'Cadastrar perfume'}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

function ImageManager({ images }: { images: ProductImage[] }) {
  const [pending, start] = useTransition();
  if (!images.length) return <p className="adm-muted">Nenhuma foto cadastrada. Adicione no formulário abaixo.</p>;
  return (
    <div className={`adm-images ${pending ? 'is-busy' : ''}`}>
      {images.map((img, i) => (
        <div key={img.id} className="adm-card adm-image">
          <div className="adm-image__media">
            <Image src={img.url} alt={img.alt ?? ''} fill sizes="200px" className="adm-cover" />
            {i === 0 && <span className="adm-image__main">Principal</span>}
          </div>
          <div className="adm-image__actions">
            {i > 0 && <button type="button" onClick={() => start(() => moveImage(img.id, 'first'))}>Principal</button>}
            {i > 0 && <button type="button" onClick={() => start(() => moveImage(img.id, 'up'))} aria-label="Mover para a esquerda">←</button>}
            {i < images.length - 1 && <button type="button" onClick={() => start(() => moveImage(img.id, 'down'))} aria-label="Mover para a direita">→</button>}
            <label>
              Substituir
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  const fd = new FormData();
                  fd.append('file', f);
                  start(() => replaceImage(img.id, fd));
                }}
              />
            </label>
            <button type="button" className="adm-red" onClick={() => confirm('Excluir esta foto?') && start(() => deleteImage(img.id))}>Excluir</button>
          </div>
        </div>
      ))}
    </div>
  );
}

// =====================================================================
// PEDIDOS
// =====================================================================
export function OrdersView({ data, status, q }: { data: { orders: OrderRow[]; count: number; page: number; pages: number }; status?: string; q?: string }) {
  const qs = (p: number) => {
    const u = new URLSearchParams();
    if (status) u.set('status', status);
    if (q) u.set('q', q);
    u.set('p', String(p));
    return `?${u}`;
  };
  return (
    <>
      <PageHeader title="Pedidos" subtitle={`${data.count} pedido(s)`} />
      <FilterBar>
        <input name="q" defaultValue={q} placeholder="Nº do pedido, nome ou e-mail" className="adm-input adm-input--inline" />
        <select name="status" defaultValue={status ?? ''} className="adm-input adm-input--select">
          <option value="">Todos os status</option>
          <option value="pendentes">Pendentes (em aberto)</option>
          {Object.entries(ORDER_STATUS_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button className="adm-btn adm-btn--outline">Filtrar</button>
      </FilterBar>

      <Table head={['Pedido', 'Cliente', 'Total', 'Pagamento', 'Status', 'Data']} empty={!data.orders.length}>
        {data.orders.map((o) => (
          <tr key={o.id}>
            <td><Link href={`/admin/pedidos/${o.id}`} className="adm-gold">#{o.number}</Link></td>
            <td>{o.customer_name}<p className="adm-muted adm-small">{o.customer_email}</p></td>
            <td>{formatBRL(o.total)}</td>
            <td>
              <span className="adm-method">{o.payment_method}</span>
              {o.payments?.[0] && <PaymentBadge status={o.payments[0].status} />}
            </td>
            <td><OrderBadge status={o.status} /></td>
            <td className="adm-muted">{formatDate(o.created_at)}</td>
          </tr>
        ))}
      </Table>

      {data.pages > 1 && (
        <div className="adm-pager">
          {data.page > 1 && <Link href={qs(data.page - 1)} className="adm-gold">← Anterior</Link>}
          <span className="adm-muted">Página {data.page} de {data.pages}</span>
          {data.page < data.pages && <Link href={qs(data.page + 1)} className="adm-gold">Próxima →</Link>}
        </div>
      )}
    </>
  );
}

export function OrderDetailView({ order: o }: { order: OrderDetail }) {
  const phone = o.customer_phone.replace(/\D/g, '');
  return (
    <>
      <PageHeader title={`Pedido #${o.number}`} subtitle={`Criado em ${formatDate(o.created_at)}`} action={<OrderBadge status={o.status} />} />
      {o.notes && <p className="adm-notice adm-pre">{o.notes}</p>}

      <div className="adm-split">
        <div className="adm-stack">
          <section className="adm-card">
            <h2 className="adm-h2">Produtos</h2>
            <ul className="adm-lines">
              {o.items.map((i) => (
                <li key={i.id}>
                  <span>
                    {i.quantity}× {i.product_name} <span className="adm-muted">· {i.product_brand} · {i.volume_ml}ml</span>
                    {i.product_id && <Link href={`/admin/produtos/${i.product_id}`} className="adm-gold adm-small adm-ml">ver</Link>}
                  </span>
                  <span>{formatBRL(i.total)}</span>
                </li>
              ))}
            </ul>
            <dl className="adm-totals">
              <div><dt>Subtotal</dt><dd>{formatBRL(o.subtotal)}</dd></div>
              <div><dt>Desconto {o.coupon_code && `(${o.coupon_code})`}</dt><dd>− {formatBRL(o.discount)}</dd></div>
              <div><dt>Frete</dt><dd>{formatBRL(o.shipping_fee)}</dd></div>
              <div className="adm-totals__grand"><dt>Total</dt><dd>{formatBRL(o.total)}</dd></div>
            </dl>
          </section>

          <section className="adm-card">
            <div className="adm-section-head">
              <h2 className="adm-h2">Pagamento</h2>
              {o.status === 'aguardando_pagamento' && <RecheckButton orderId={o.id} />}
            </div>
            {o.payments.length ? o.payments.map((p) => (
              <dl key={p.id} className="adm-dl">
                <div><dt>Forma</dt><dd className="adm-upper">{p.method} · {p.provider}</dd></div>
                <div><dt>Situação</dt><dd><PaymentBadge status={p.status} /></dd></div>
                <div><dt>Valor</dt><dd>{formatBRL(p.amount)}</dd></div>
                <div><dt>ID no gateway</dt><dd className="adm-mono">{p.provider_payment_id}</dd></div>
                <div><dt>Gerado em</dt><dd>{formatDate(p.created_at)}</dd></div>
                <div><dt>Aprovado em</dt><dd>{p.approved_at ? formatDate(p.approved_at) : '—'}</dd></div>
              </dl>
            )) : <p className="adm-muted">Nenhum pagamento registrado.</p>}
          </section>

          <section className="adm-card">
            <h2 className="adm-h2">Histórico</h2>
            <ol className="adm-timeline">
              {o.history.map((h) => (
                <li key={h.id}>
                  <p className="adm-strong">{ORDER_STATUS_LABEL[h.status]}</p>
                  {h.note && <p className="adm-muted">{h.note}</p>}
                  <p className="adm-muted adm-small">{formatDate(h.created_at)}</p>
                </li>
              ))}
            </ol>
          </section>
        </div>

        <div className="adm-stack">
          <section className="adm-card">
            <h2 className="adm-h2">Atualizar</h2>
            <OrderStatusForm id={o.id} status={o.status} tracking={o.tracking_code} paid={Boolean(o.paid_at)} />
          </section>
          <section className="adm-card adm-contact">
            <h2 className="adm-h2">Cliente</h2>
            <p className="adm-strong">{o.customer_name}</p>
            <p><a href={`mailto:${o.customer_email}`} className="adm-gold">{o.customer_email}</a></p>
            <p><a href={`https://wa.me/55${phone}`} target="_blank" rel="noopener noreferrer" className="adm-gold">{o.customer_phone}</a></p>
            {o.customer_cpf && <p className="adm-muted">CPF {o.customer_cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4')}</p>}
            {o.customer_id && <Link href={`/admin/clientes/${o.customer_id}`} className="adm-gold adm-small">Ver histórico do cliente →</Link>}
            <h3 className="adm-eyebrow adm-mt">Endereço de entrega</h3>
            <p>
              {o.shipping_street}, {o.shipping_number}{o.shipping_complement ? ` — ${o.shipping_complement}` : ''}<br />
              {o.shipping_district && <>{o.shipping_district}<br /></>}
              {o.shipping_city}/{o.shipping_state} · CEP {o.shipping_cep}
            </p>
          </section>
        </div>
      </div>
    </>
  );
}

function OrderStatusForm({ id, status, tracking, paid }: { id: string; status: OrderStatus; tracking: string | null; paid: boolean }) {
  const [state, action] = useFormState<FormState, FormData>(updateOrderStatus, null);
  if (status === 'cancelado') return <p className="adm-muted">Pedido cancelado — sem alterações possíveis.</p>;
  // Sem pagamento confirmado pelo gateway, o pedido só pode ser cancelado
  const options = (Object.keys(ORDER_STATUS_LABEL) as OrderStatus[]).filter((s) =>
    paid ? s !== 'aguardando_pagamento' : s === 'aguardando_pagamento' || s === 'cancelado',
  );
  return (
    <form action={action} className="adm-form adm-form--tight">
      <input type="hidden" name="id" value={id} />
      <div>
        <label className="adm-label">Status</label>
        <select name="status" defaultValue={status} className="adm-input">
          {options.map((s) => <option key={s} value={s} disabled={s === 'pagamento_aprovado' && status !== 'pagamento_aprovado'}>{ORDER_STATUS_LABEL[s]}</option>)}
        </select>
        {!paid && <p className="adm-muted adm-small adm-mt-xs">O pagamento é aprovado automaticamente pelo gateway. Até lá, o pedido só pode ser cancelado.</p>}
      </div>
      {paid && (
        <div>
          <label className="adm-label">Código de rastreio</label>
          <input name="tracking_code" defaultValue={tracking ?? ''} className="adm-input" />
        </div>
      )}
      <div>
        <label className="adm-label">Observação (histórico)</label>
        <input name="note" className="adm-input" placeholder="Opcional" />
      </div>
      <SubmitButton>Atualizar pedido</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

function RecheckButton({ orderId }: { orderId: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => recheckPayment(orderId))} className="adm-btn adm-btn--outline adm-btn--sm">
      {pending ? 'Consultando…' : 'Reconsultar pagamento'}
    </button>
  );
}

// =====================================================================
// ESTOQUE
// =====================================================================
const REASON: Record<string, string> = { entrada: 'Entrada', saida: 'Saída', ajuste: 'Ajuste', venda: 'Venda', cancelamento: 'Cancelamento' };

export function StockView({ data, params }: { data: { products: StockProduct[]; moves: StockMove[]; lowCount: number }; params: { filtro?: string; produto?: string; q?: string } }) {
  return (
    <>
      <PageHeader title="Estoque" subtitle="O estoque é baixado automaticamente quando o Pix é confirmado e devolvido em cancelamentos." />
      {data.lowCount > 0 && (
        <p className="adm-notice">⚠ {data.lowCount} produto(s) ativo(s) com estoque baixo. <Link href="/admin/estoque?filtro=baixo" className="adm-gold adm-underline">Ver lista</Link></p>
      )}
      <FilterBar>
        <input name="q" defaultValue={params.q} placeholder="Buscar produto" className="adm-input adm-input--inline" />
        <select name="filtro" defaultValue={params.filtro ?? ''} className="adm-input adm-input--select">
          <option value="">Todos</option>
          <option value="baixo">Estoque baixo</option>
        </select>
        <button className="adm-btn adm-btn--outline">Filtrar</button>
        {(params.produto || params.filtro || params.q) && <Link href="/admin/estoque" className="adm-link">Limpar</Link>}
      </FilterBar>

      <Table head={['Produto', 'Estoque', 'Alerta', 'Movimentar']} empty={!data.products.length}>
        {data.products.map((p) => (
          <tr key={p.id} className="adm-top">
            <td>
              <Link href={`/admin/estoque?produto=${p.id}`} className="adm-strong">{p.name}</Link>
              <p className="adm-muted adm-small">{p.brand} · {p.volume_ml}ml{!p.active && ' · inativo'}</p>
            </td>
            <td className={`adm-big ${p.stock === 0 ? 'adm-red' : p.stock <= p.low_stock_threshold ? 'adm-gold' : ''}`}>{p.stock}</td>
            <td className="adm-muted">≤ {p.low_stock_threshold}</td>
            <td><StockForm productId={p.id} /></td>
          </tr>
        ))}
      </Table>

      <h2 className="adm-h2 adm-mt-lg">Movimentações {params.produto ? 'do produto' : 'recentes'}</h2>
      <Table head={['Data', 'Produto', 'Tipo', 'Qtd.', 'Saldo', 'Observação']} empty={!data.moves.length}>
        {data.moves.map((m) => (
          <tr key={m.id}>
            <td className="adm-muted">{formatDate(m.created_at)}</td>
            <td>{m.product?.name ?? '—'}</td>
            <td>{REASON[m.reason] ?? m.reason}</td>
            <td className={m.delta > 0 ? 'adm-green' : 'adm-red'}>{m.delta > 0 ? '+' : ''}{m.delta}</td>
            <td>{m.stock_after}</td>
            <td className="adm-muted">
              {m.note}
              {m.order_id && <Link href={`/admin/pedidos/${m.order_id}`} className="adm-gold adm-ml">pedido</Link>}
            </td>
          </tr>
        ))}
      </Table>
    </>
  );
}

function StockForm({ productId }: { productId: string }) {
  const [state, action] = useFormState<FormState, FormData>(adjustStock, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="adm-stockform">
      <input type="hidden" name="product_id" value={productId} />
      <select name="type" className="adm-input adm-input--xs">
        <option value="entrada">+ Entrada</option>
        <option value="saida">− Saída</option>
      </select>
      <input name="quantity" type="number" min={1} defaultValue={1} className="adm-input adm-input--xs adm-w-qty" aria-label="Quantidade" />
      <input name="note" placeholder="Motivo" className="adm-input adm-input--xs adm-w-note" />
      <SubmitButton className="adm-btn adm-btn--outline adm-btn--sm" pendingText="…">OK</SubmitButton>
      <div className="adm-stockform__msg"><FormMessage state={state} /></div>
    </form>
  );
}

// =====================================================================
// CLIENTES
// =====================================================================
export function CustomersView({ customers, q }: { customers: CustomerRow[]; q?: string }) {
  return (
    <>
      <PageHeader title="Clientes" subtitle={`${customers.length} cliente(s)`} />
      <FilterBar>
        <input name="q" defaultValue={q} placeholder="Nome, e-mail ou telefone" className="adm-input adm-input--inline" />
        <button className="adm-btn adm-btn--outline">Buscar</button>
      </FilterBar>
      <Table head={['Cliente', 'Contato', 'Pedidos', 'Total gasto', 'Desde']} empty={!customers.length}>
        {customers.map((c) => {
          const paid = (c.orders ?? []).filter((o) => o.paid_at && o.status !== 'cancelado');
          return (
            <tr key={c.id}>
              <td><Link href={`/admin/clientes/${c.id}`} className="adm-strong">{c.name}</Link></td>
              <td className="adm-small">{c.email}<br /><span className="adm-muted">{c.phone}</span></td>
              <td>{c.orders?.length ?? 0} <span className="adm-muted adm-small">({paid.length} pagos)</span></td>
              <td>{formatBRL(paid.reduce((s, o) => s + Number(o.total), 0))}</td>
              <td className="adm-muted">{formatDate(c.created_at)}</td>
            </tr>
          );
        })}
      </Table>
    </>
  );
}

export function CustomerDetailView({ customer: c }: { customer: CustomerDetail }) {
  const paid = c.orders.filter((o) => o.paid_at && o.status !== 'cancelado');
  const total = paid.reduce((s, o) => s + Number(o.total), 0);
  const wa = whatsappLink(c.phone ?? '');
  return (
    <>
      <PageHeader title={c.name} subtitle={`Cliente desde ${formatDate(c.created_at)}`} />
      <div className="adm-stats adm-stats--3">
        <Stat label="Pedidos" value={c.orders.length} hint={`${paid.length} pagos`} />
        <Stat label="Total gasto" value={formatBRL(total)} />
        <Stat label="Ticket médio" value={formatBRL(paid.length ? total / paid.length : 0)} />
      </div>
      <section className="adm-card adm-grid adm-grid--3 adm-section">
        <div><p className="adm-label">E-mail</p><a href={`mailto:${c.email}`} className="adm-gold">{c.email}</a></div>
        <div><p className="adm-label">Telefone</p>{wa ? <a href={wa} target="_blank" rel="noopener noreferrer" className="adm-gold">{c.phone}</a> : '—'}</div>
        <div><p className="adm-label">CPF</p>{c.cpf ? c.cpf.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, '$1.$2.$3-$4') : '—'}</div>
      </section>
      <h2 className="adm-h2 adm-mt-lg">Histórico de compras</h2>
      <Table head={['Pedido', 'Itens', 'Total', 'Status', 'Data']} empty={!c.orders.length}>
        {c.orders.map((o) => (
          <tr key={o.id}>
            <td><Link href={`/admin/pedidos/${o.id}`} className="adm-gold">#{o.number}</Link></td>
            <td className="adm-small">{o.items.map((i) => `${i.quantity}× ${i.product_name}`).join(', ')}</td>
            <td>{formatBRL(o.total)}</td>
            <td><OrderBadge status={o.status} /></td>
            <td className="adm-muted">{formatDate(o.created_at)}</td>
          </tr>
        ))}
      </Table>
    </>
  );
}

// =====================================================================
// CUPONS
// =====================================================================
export function CouponsView({ coupons }: { coupons: Coupon[] }) {
  const now = new Date();
  return (
    <>
      <PageHeader title="Cupons e promoções" subtitle="O uso do cupom é contabilizado quando o pagamento é confirmado." />
      <CouponForm />
      <div className="adm-section">
        <Table head={['Código', 'Desconto', 'Mínimo', 'Validade', 'Usos', 'Ativo', '']} empty={!coupons.length}>
          {coupons.map((c) => {
            const expired = c.expires_at && new Date(c.expires_at) < now;
            const exhausted = c.max_uses != null && c.used_count >= c.max_uses;
            return (
              <tr key={c.id}>
                <td>
                  <span className="adm-mono adm-gold">{c.code}</span>
                  {c.description && <p className="adm-muted adm-small">{c.description}</p>}
                  {(expired || exhausted) && <p className="adm-red adm-small">{expired ? 'Expirado' : 'Esgotado'}</p>}
                </td>
                <td>{c.type === 'percentual' ? `${Number(c.value)}%` : formatBRL(c.value)}</td>
                <td>{Number(c.min_order) ? formatBRL(c.min_order) : '—'}</td>
                <td className="adm-muted adm-small">
                  {c.starts_at ? `de ${formatDate(c.starts_at)}` : ''}{c.expires_at ? ` até ${formatDate(c.expires_at)}` : c.starts_at ? '' : 'Sem validade'}
                </td>
                <td>{c.used_count}{c.max_uses ? ` / ${c.max_uses}` : ''}</td>
                <td><QuickToggle label="Ativo" value={c.active} onToggle={(v) => toggleCoupon(c.id, v)} /></td>
                <td className="adm-right"><DeleteButton action={() => deleteCoupon(c.id)} /></td>
              </tr>
            );
          })}
        </Table>
      </div>
    </>
  );
}

function CouponForm() {
  const [state, action] = useFormState<FormState, FormData>(createCoupon, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return (
    <form ref={ref} action={action} className="adm-card adm-grid adm-grid--4">
      <h2 className="adm-h2 adm-col-full">Novo cupom</h2>
      <div><label className="adm-label">Código *</label><input name="code" required className="adm-input adm-upper" placeholder="BEMVINDO10" /></div>
      <div>
        <label className="adm-label">Tipo *</label>
        <select name="type" className="adm-input"><option value="percentual">Percentual (%)</option><option value="fixo">Valor fixo (R$)</option></select>
      </div>
      <div><label className="adm-label">Desconto *</label><input name="value" required inputMode="decimal" className="adm-input" placeholder="10" /></div>
      <div><label className="adm-label">Pedido mínimo (R$)</label><input name="min_order" inputMode="decimal" className="adm-input" placeholder="0" /></div>
      <div><label className="adm-label">Início</label><input name="starts_at" type="date" className="adm-input" /></div>
      <div><label className="adm-label">Validade</label><input name="expires_at" type="date" className="adm-input" /></div>
      <div><label className="adm-label">Limite de usos</label><input name="max_uses" type="number" min={1} className="adm-input" placeholder="Ilimitado" /></div>
      <div className="adm-align-end"><Toggle name="active" label="Ativo" defaultChecked /></div>
      <div className="adm-col-full"><label className="adm-label">Descrição interna</label><input name="description" className="adm-input" /></div>
      <div className="adm-col-full adm-row"><SubmitButton>Criar cupom</SubmitButton><FormMessage state={state} /></div>
    </form>
  );
}

// =====================================================================
// PERSONALIZAÇÃO DA LOJA
// =====================================================================
type FieldDef = { name: string; label: string; type: 'text' | 'longtext' | 'number' | 'bool' | 'image' | 'href'; hint?: string; full?: boolean };

const TABS = [
  { k: 'inicio', l: 'Página inicial' },
  { k: 'categorias', l: 'Categorias' },
  { k: 'contato', l: 'Contato e redes' },
  { k: 'entrega', l: 'Frete' },
  { k: 'politicas', l: 'Políticas' },
];
const HERO: FieldDef[] = [
  { name: 'image_url', label: 'Banner principal', type: 'image', hint: 'Recomendado: 2400×1400 px, foto escura à direita. Até 8 MB.' },
  { name: 'eyebrow', label: 'Texto acima do título', type: 'text' },
  { name: 'title', label: 'Frase de destaque', type: 'text' },
  { name: 'subtitle', label: 'Texto de apoio', type: 'longtext' },
  { name: 'cta_label', label: 'Texto do botão', type: 'text' },
  { name: 'cta_href', label: 'Link do botão', type: 'href', hint: 'Ex.: /perfumes ou /perfumes?categoria=arabes' },
];
const PROMO: FieldDef[] = [
  { name: 'enabled', label: 'Exibir banner promocional', type: 'bool', full: true },
  { name: 'image_url', label: 'Imagem promocional', type: 'image', hint: 'Recomendado: 2000×900 px.' },
  { name: 'eyebrow', label: 'Selo', type: 'text' },
  { name: 'title', label: 'Título', type: 'text' },
  { name: 'text', label: 'Texto', type: 'longtext' },
  { name: 'cta_label', label: 'Texto do botão', type: 'text' },
  { name: 'cta_href', label: 'Link do botão', type: 'href', hint: 'Ex.: /ofertas' },
];
const SECTIONS: FieldDef[] = [
  { name: 'bestsellers_title', label: 'Mais vendidos — título', type: 'text' },
  { name: 'bestsellers_subtitle', label: 'Mais vendidos — subtítulo', type: 'text' },
  { name: 'new_title', label: 'Lançamentos — título', type: 'text' },
  { name: 'new_subtitle', label: 'Lançamentos — subtítulo', type: 'text' },
  { name: 'featured_title', label: 'Destaques — título', type: 'text' },
  { name: 'featured_subtitle', label: 'Destaques — subtítulo', type: 'text' },
  { name: 'offers_title', label: 'Ofertas — título', type: 'text' },
  { name: 'offers_subtitle', label: 'Ofertas — subtítulo', type: 'text' },
  { name: 'categories_title', label: 'Categorias — título', type: 'text' },
];
const CONTACT: FieldDef[] = [
  { name: 'store_name', label: 'Nome da loja (rodapé)', type: 'text' },
  { name: 'cnpj', label: 'CNPJ', type: 'text' },
  { name: 'whatsapp', label: 'WhatsApp', type: 'text', hint: 'Com DDD. Ex.: 11 99999-9999' },
  { name: 'instagram', label: 'Instagram', type: 'text', hint: 'Ex.: @laluzperfumaria' },
  { name: 'email', label: 'E-mail', type: 'text' },
  { name: 'phone', label: 'Telefone', type: 'text' },
  { name: 'business_hours', label: 'Horário de atendimento', type: 'text', full: true },
  { name: 'address', label: 'Endereço', type: 'longtext' },
];
const SHIPPING: FieldDef[] = [
  { name: 'flat_fee', label: 'Frete fixo (R$)', type: 'number', hint: '0 = frete grátis para todos' },
  { name: 'free_shipping_above', label: 'Frete grátis acima de (R$)', type: 'number', hint: '0 = desativado' },
  { name: 'delivery_info', label: 'Informações de entrega (página do produto)', type: 'longtext' },
];
const POLICIES: FieldDef[] = [
  { name: 'entrega', label: 'Política de entrega', type: 'longtext' },
  { name: 'trocas', label: 'Trocas e devoluções', type: 'longtext' },
  { name: 'privacidade', label: 'Política de privacidade', type: 'longtext' },
];

export function CustomizeView({ tab, values, categories }: { tab: string; values: Record<string, Record<string, unknown>>; categories: Category[] }) {
  const current = TABS.some((t) => t.k === tab) ? tab : 'inicio';
  return (
    <>
      <PageHeader title="Personalização da loja" subtitle="Tudo o que você salvar aqui é publicado imediatamente." action={<Link href="/" target="_blank" className="adm-btn adm-btn--outline">Ver loja ↗</Link>} />
      <div className="adm-tabs adm-mb">
        {TABS.map((t) => (
          <Link key={t.k} href={`/admin/personalizacao?aba=${t.k}`} className={`adm-tab ${current === t.k ? 'is-active' : ''}`}>{t.l}</Link>
        ))}
      </div>
      <div className="adm-stack">
        {current === 'inicio' && (
          <>
            <SettingsForm settingKey="hero" title="Banner principal" fields={HERO} values={values.hero} />
            <SettingsForm settingKey="promo_banner" title="Banner promocional" description="Use para campanhas e ofertas especiais." fields={PROMO} values={values.promo_banner} />
            <SettingsForm settingKey="sections" title="Títulos das seções" description="Os produtos de cada seção são escolhidos pelas marcações no cadastro (lançamento, destaque, mais vendido) e pelo preço promocional (ofertas)." fields={SECTIONS} values={values.sections} />
          </>
        )}
        {current === 'categorias' && (
          <>
            {categories.map((c) => <CategoryForm key={c.id} category={c} />)}
            <h2 className="adm-h2">Nova categoria</h2>
            <CategoryForm />
          </>
        )}
        {current === 'contato' && <SettingsForm settingKey="contact" title="Contato e redes sociais" fields={CONTACT} values={values.contact} />}
        {current === 'entrega' && <SettingsForm settingKey="shipping" title="Frete e entrega" fields={SHIPPING} values={values.shipping} />}
        {current === 'politicas' && <SettingsForm settingKey="policies" title="Políticas da loja" fields={POLICIES} values={values.policies} />}
      </div>
    </>
  );
}

function SettingsForm({ settingKey, title, description, fields, values }: {
  settingKey: string; title: string; description?: string; fields: FieldDef[]; values?: Record<string, unknown>;
}) {
  const [state, action] = useFormState<FormState, FormData>(saveSettings, null);
  return (
    <form action={action} className="adm-card">
      <input type="hidden" name="key" value={settingKey} />
      <h2 className="adm-h2">{title}</h2>
      {description && <p className="adm-muted adm-small">{description}</p>}
      <div className="adm-grid adm-grid--2 adm-mt">
        {fields.map((f) => <SettingField key={f.name} f={f} value={values?.[f.name]} />)}
      </div>
      <div className="adm-row adm-mt"><SubmitButton>Salvar e publicar</SubmitButton><FormMessage state={state} /></div>
    </form>
  );
}

function SettingField({ f, value }: { f: FieldDef; value: unknown }) {
  const wide = f.full || f.type === 'longtext' || f.type === 'image';
  const str = value == null ? '' : String(value);
  return (
    <div className={wide ? 'adm-col-full' : ''}>
      {f.type === 'bool' ? (
        <Toggle name={f.name} label={f.label} defaultChecked={Boolean(value)} />
      ) : f.type === 'image' ? (
        <ImageInput name={f.name} label={f.label} url={str || null} hint={f.hint} />
      ) : (
        <>
          <label className="adm-label">{f.label}</label>
          {f.type === 'longtext'
            ? <textarea name={f.name} defaultValue={str} rows={f.name.length > 8 ? 8 : 4} className="adm-input" />
            : <input name={f.name} defaultValue={str} inputMode={f.type === 'number' ? 'decimal' : undefined} className="adm-input" />}
          {f.hint && <p className="adm-muted adm-small adm-mt-xs">{f.hint}</p>}
        </>
      )}
    </div>
  );
}

function ImageInput({ name, label, url, hint }: { name: string; label: string; url?: string | null; hint?: string }) {
  return (
    <div>
      <label className="adm-label">{label}</label>
      <div className="adm-imginput">
        {url
          ? <div className="adm-imginput__preview"><Image src={url} alt="" fill sizes="192px" className="adm-cover" /></div>
          : <div className="adm-imginput__empty">Sem imagem</div>}
        <div className="adm-stack-sm">
          <input type="file" name={`${name}__file`} accept="image/jpeg,image/png,image/webp,image/avif" className="adm-file" />
          {url && <Toggle name={`${name}__remove`} label="Remover imagem atual" />}
          {hint && <p className="adm-muted adm-small">{hint}</p>}
        </div>
      </div>
    </div>
  );
}

function CategoryForm({ category }: { category?: Category }) {
  const [state, action] = useFormState<FormState, FormData>(saveCategory, null);
  return (
    <form action={action} className="adm-card adm-grid adm-grid--cat">
      {category && <input type="hidden" name="id" value={category.id} />}
      <div><label className="adm-label">Nome</label><input name="name" defaultValue={category?.name} required className="adm-input" /></div>
      <div><label className="adm-label">Descrição</label><input name="description" defaultValue={category?.description ?? ''} className="adm-input" /></div>
      <div><label className="adm-label">Ordem</label><input name="position" type="number" defaultValue={category?.position ?? 0} className="adm-input" /></div>
      <div className="adm-col-full"><ImageInput name="image" label="Imagem da categoria" url={category?.image_url} /></div>
      <div className="adm-col-full adm-row">
        <Toggle name="active" label="Ativa" defaultChecked={category?.active ?? true} />
        <SubmitButton>{category ? 'Salvar' : 'Criar categoria'}</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

// =====================================================================
// 404 DO PAINEL
// =====================================================================
export function AdminNotFoundView() {
  return (
    <div className="adm-notfound">
      <h1 className="adm-title">Registro não encontrado</h1>
      <p className="adm-muted">O item pode ter sido excluído.</p>
      <Link href="/admin" className="adm-btn adm-btn--gold">Voltar ao dashboard</Link>
    </div>
  );
}
