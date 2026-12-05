/**
 * =====================================================================
 * LA LUZ — arquivo centralizado de páginas e rotas
 * =====================================================================
 * Todas as URLs da loja e do painel passam por aqui. As URLs são as mesmas
 * de antes. Cada rota carrega seus dados no servidor e entrega para a
 * interface correspondente:
 *
 *   Loja  (src/loja/index.tsx)            Painel (src/admin/admin.tsx)
 *   /                    início           /admin                    dashboard
 *   /perfumes            catálogo         /admin/login              login
 *   /masculinos          catálogo         /admin/produtos           produtos
 *   /femininos           catálogo         /admin/produtos/novo      novo perfume
 *   /unissex             catálogo         /admin/produtos/:id       editar perfume
 *   /ofertas             catálogo         /admin/pedidos            pedidos
 *   /produto/:slug       produto          /admin/pedidos/:id        detalhe do pedido
 *   /carrinho            carrinho         /admin/estoque            estoque
 *   /checkout            checkout         /admin/clientes           clientes
 *   /pedido/:id?t=…      pedido / Pix     /admin/clientes/:id       detalhe do cliente
 *   /politicas/:slug     políticas        /admin/cupons             cupons
 *                                         /admin/personalizacao     personalização
 *
 * O painel é protegido pelo middleware (src/middleware.ts) e, aqui, por
 * loadShell() — que exige administrador antes de qualquer dado ser lido.
 * Conteúdo consolidado a partir de src/app/(store)/** e src/app/admin/**.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import {
  CartView,
  CatalogView,
  CheckoutView,
  HomeView,
  OrderView,
  PolicyView,
  ProductView,
} from '@/loja';
import {
  AdminNotFoundView,
  AdminShell,
  CouponsView,
  CustomerDetailView,
  CustomersView,
  CustomizeView,
  DashboardView,
  LoginView,
  OrderDetailView,
  OrdersView,
  ProductEditorView,
  ProductsView,
  StockView,
} from '@/admin/admin.tsx';
import {
  loadCategories,
  loadCoupons,
  loadCustomer,
  loadCustomers,
  loadDashboard,
  loadOrder,
  loadOrders,
  loadProduct,
  loadProducts,
  loadSettings,
  loadShell,
  loadStock,
} from '@/admin/admin.ts';
import { createAdminClient, getBrands, getCategories, getProductBySlug, getProducts, getRelated, getSettings } from '@/server';
import { effectivePrice, parseCatalogFilters, type CatalogFilters, type Order, type OrderItem, type Payment } from '@/shared';

export const dynamic = 'force-dynamic';

type SP = Record<string, string | string[] | undefined>;
type Props = { params: { rota?: string[] }; searchParams: SP };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** Páginas de catálogo (antes: perfumes, masculinos, femininos, unissex, ofertas). */
const CATALOGS: Record<string, { title: string; eyebrow: string; preset: Partial<CatalogFilters>; meta: Metadata }> = {
  perfumes: {
    title: 'Todos os perfumes',
    eyebrow: 'Catálogo',
    preset: {},
    meta: {
      title: 'Perfumes',
      description: 'Perfumes importados, nacionais e árabes. Filtre por marca, categoria, gênero e preço.',
      alternates: { canonical: '/perfumes' },
    },
  },
  masculinos: { title: 'Masculinos', eyebrow: 'Coleção', preset: { genero: 'masculino' }, meta: { title: 'Perfumes Masculinos', alternates: { canonical: '/masculinos' } } },
  femininos: { title: 'Femininos', eyebrow: 'Coleção', preset: { genero: 'feminino' }, meta: { title: 'Perfumes Femininos', alternates: { canonical: '/femininos' } } },
  unissex: { title: 'Unissex', eyebrow: 'Coleção', preset: { genero: 'unissex' }, meta: { title: 'Perfumes Unissex', alternates: { canonical: '/unissex' } } },
  ofertas: { title: 'Ofertas', eyebrow: 'Condições exclusivas', preset: { flag: 'ofertas' }, meta: { title: 'Ofertas', alternates: { canonical: '/ofertas' } } },
};

const POLICY_TITLES = { entrega: 'Política de entrega', trocas: 'Trocas e devoluções', privacidade: 'Política de privacidade' } as const;
type PolicySlug = keyof typeof POLICY_TITLES;

const UUID = /^[0-9a-f-]{36}$/i;

// =====================================================================
// METADADOS (SEO) POR ROTA
// =====================================================================
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const r = params.rota ?? [];
  const [first, second] = r;

  if (first === 'admin') return { title: 'Painel', robots: { index: false, follow: false } };
  if (r.length === 1 && first in CATALOGS) return CATALOGS[first].meta;
  if (r.length === 1 && first === 'carrinho') return { title: 'Carrinho', robots: { index: false } };
  if (r.length === 1 && first === 'checkout') return { title: 'Checkout', robots: { index: false } };
  if (r.length === 2 && first === 'pedido') return { title: 'Seu pedido', robots: { index: false } };
  if (r.length === 2 && first === 'politicas') return { title: POLICY_TITLES[second as PolicySlug] ?? 'Políticas' };
  if (r.length === 2 && first === 'produto') {
    const p = await getProductBySlug(second);
    if (!p) return { title: 'Perfume não encontrado' };
    const desc = p.short_description || p.description.slice(0, 155);
    return {
      title: `${p.name} ${p.brand} ${p.volume_ml}ml`,
      description: desc,
      alternates: { canonical: `/produto/${p.slug}` },
      openGraph: { title: `${p.name} — ${p.brand}`, description: desc, images: p.images?.[0]?.url ? [p.images[0].url] : [] },
    };
  }
  return {};
}

// =====================================================================
// ROTEAMENTO
// =====================================================================
export default async function Page({ params, searchParams }: Props) {
  const r = params.rota ?? [];
  if (r[0] === 'admin') return renderAdmin(r.slice(1), searchParams);
  return renderStore(r, searchParams);
}

// ---------------------------------------------------------------------
// LOJA PÚBLICA
// ---------------------------------------------------------------------
async function renderStore(r: string[], searchParams: SP) {
  const [first, second] = r;

  // Início (antes: src/app/(store)/page.tsx)
  if (r.length === 0) {
    const [settings, bestsellers, launches, featured, offers, categories] = await Promise.all([
      getSettings(),
      getProducts({ flag: 'mais-vendidos', ordem: 'mais-vendidos', limit: 8 }),
      getProducts({ flag: 'lancamentos', ordem: 'novidades', limit: 8 }),
      getProducts({ flag: 'destaques', limit: 4 }),
      getProducts({ flag: 'ofertas', limit: 8 }),
      getCategories(),
    ]);
    return <HomeView settings={settings} bestsellers={bestsellers} launches={launches} featured={featured} offers={offers} categories={categories} />;
  }

  // Catálogos (antes: _shared/catalog.tsx + 5 páginas)
  if (r.length === 1 && first in CATALOGS) {
    const c = CATALOGS[first];
    const filters = parseCatalogFilters(searchParams, c.preset);
    const [products, brands, categories] = await Promise.all([getProducts(filters), getBrands(), getCategories()]);
    return (
      <CatalogView
        products={products}
        brands={brands}
        categories={categories}
        filters={filters}
        preset={c.preset}
        basePath={`/${first}`}
        title={c.title}
        eyebrow={c.eyebrow}
        searchParams={searchParams}
      />
    );
  }

  if (r.length === 1 && first === 'carrinho') return <CartView />;
  if (r.length === 1 && first === 'checkout') return <CheckoutView />;

  // Produto (antes: produto/[slug]/page.tsx)
  if (r.length === 2 && first === 'produto') {
    const [product, settings] = await Promise.all([getProductBySlug(second), getSettings()]);
    if (!product) notFound();
    const related = await getRelated(product);
    const site = process.env.NEXT_PUBLIC_SITE_URL || '';

    // Dados estruturados para o Google (SEO)
    const jsonLd = {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      brand: { '@type': 'Brand', name: product.brand },
      description: product.description,
      image: (product.images ?? []).map((i) => i.url),
      sku: product.id,
      offers: {
        '@type': 'Offer',
        priceCurrency: 'BRL',
        price: effectivePrice(product).toFixed(2),
        availability: product.stock <= 0 ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
        url: `${site}/produto/${product.slug}`,
      },
    };

    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, '\\u003c') }} />
        <ProductView product={product} related={related} settings={settings} />
      </>
    );
  }

  // Pedido / Pix — só com o token secreto do link (antes: pedido/[id]/page.tsx)
  if (r.length === 2 && first === 'pedido') {
    const t = one(searchParams.t);
    if (!t || !UUID.test(t) || !UUID.test(second)) notFound();
    const sb = createAdminClient();
    const { data } = await sb
      .from('orders')
      .select('*, items:order_items(*), payments(*)')
      .eq('id', second)
      .eq('access_token', t)
      .maybeSingle();
    if (!data) notFound();
    return <OrderView order={data as Order & { items: OrderItem[]; payments: Payment[] }} />;
  }

  // Políticas (antes: politicas/[slug]/page.tsx)
  if (r.length === 2 && first === 'politicas') {
    if (!(second in POLICY_TITLES)) notFound();
    const s = await getSettings();
    return <PolicyView title={POLICY_TITLES[second as PolicySlug]} text={s.policies[second as PolicySlug]} />;
  }

  notFound();
}

// ---------------------------------------------------------------------
// PAINEL ADMINISTRATIVO (/admin)
// ---------------------------------------------------------------------
async function renderAdmin(r: string[], searchParams: SP) {
  const [section, id, extra] = r;
  const sp = (k: string) => one(searchParams[k]);

  // Login (único caminho do painel sem exigir sessão)
  if (section === 'login' && r.length === 1) {
    return (
      <LoginView
        next={sp('next')}
        initialError={sp('erro') === 'sem-permissao' ? 'Esta conta não possui acesso ao painel.' : undefined}
      />
    );
  }

  // Exige administrador ANTES de qualquer outra leitura (redireciona ao login se não for)
  const shell = await loadShell();
  const content = await adminContent(section, id, extra, sp);
  return <AdminShell shell={shell}>{content ?? <AdminNotFoundView />}</AdminShell>;
}

async function adminContent(section: string | undefined, id: string | undefined, extra: string | undefined, sp: (k: string) => string | undefined) {
  if (extra !== undefined) return null;

  switch (section) {
    case undefined:
      return <DashboardView data={await loadDashboard(Number(sp('dias')) || 30)} />;

    case 'produtos': {
      if (!id) {
        const params = { q: sp('q'), status: sp('status') };
        return <ProductsView products={await loadProducts(params)} q={params.q} status={params.status} deleted={Boolean(sp('excluido'))} />;
      }
      if (id === 'novo') return <ProductEditorView categories={await loadCategories()} />;
      const [product, categories] = await Promise.all([loadProduct(id), loadCategories()]);
      if (!product) return null;
      return <ProductEditorView product={product} categories={categories} created={Boolean(sp('criado'))} />;
    }

    case 'pedidos': {
      if (!id) {
        const params = { status: sp('status'), q: sp('q'), p: sp('p') };
        return <OrdersView data={await loadOrders(params)} status={params.status} q={params.q} />;
      }
      const order = await loadOrder(id);
      return order ? <OrderDetailView order={order} /> : null;
    }

    case 'estoque': {
      if (id) return null;
      const params = { filtro: sp('filtro'), produto: sp('produto'), q: sp('q') };
      return <StockView data={await loadStock(params)} params={params} />;
    }

    case 'clientes': {
      if (!id) {
        const q = sp('q');
        return <CustomersView customers={await loadCustomers({ q })} q={q} />;
      }
      const customer = await loadCustomer(id);
      return customer ? <CustomerDetailView customer={customer} /> : null;
    }

    case 'cupons':
      return id ? null : <CouponsView coupons={await loadCoupons()} />;

    case 'personalizacao': {
      if (id) return null;
      const { values, categories } = await loadSettings();
      return <CustomizeView tab={sp('aba') ?? 'inicio'} values={values} categories={categories} />;
    }

    default:
      return null;
  }
}
