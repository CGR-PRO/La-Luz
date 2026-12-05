'use client';
/**
 * =====================================================================
 * LA LUZ — index.tsx  (estrutura da loja pública · equivalente ao index.html)
 * =====================================================================
 * Toda a marcação da loja pública fica aqui:
 *
 *   • Estrutura geral: cabeçalho, menu, pesquisa, gaveta do carrinho, rodapé
 *   • Página inicial: banner, garantias, mais vendidos, lançamentos,
 *     categorias, banner promocional, destaques, ofertas
 *   • Catálogo com filtros · Página do produto
 *   • Carrinho · Checkout · Pedido / Pix · Políticas · 404
 *
 * Visual: ./style.css (importado aqui; classes sem Tailwind, todas sob .loja)
 * Lógica: ./script.ts (carrinho, filtros, cálculos, checkout, Pix)
 *
 * Os dados chegam por props das rotas do Next.js (src/app/(store)/...),
 * que leem o Supabase no servidor. Isso mantém o HTML renderizado no
 * servidor para SEO, mesmo sendo componentes interativos.
 */
import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import './style.css';
import type { ReactNode } from 'react';
import {
  CartProvider,
  UFS,
  catalogHref,
  useAddToCart,
  useCart,
  useCartDrawer,
  useCheckout,
  useCouponInput,
  useGallery,
  useHeader,
  usePixPayment,
  useQuantity,
  useSearch,
  useServerCart,
  useToggle,
  type CartProductInput,
  type CheckoutFields,
  type CouponState,
  type SearchParams,
  type Totals,
} from './script';
import { discountPercent, effectivePrice } from '@/shared';
import { formatBRL, formatDate, instagramLink, whatsappLink } from '@/shared';
import type { CatalogFilters } from '@/shared';
import {
  GENDER_LABEL,
  ORDER_STATUS_LABEL,
  type Category,
  type Order,
  type OrderItem,
  type Payment,
  type Product,
  type ProductImage as ProductImageT,
  type StoreSettings,
} from '@/shared';

// =====================================================================
// ÍCONES E LOGO
// =====================================================================
type IconP = { className?: string };
const ic = 'icon';
export const SearchIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);
const BagIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V6a3 3 0 0 1 6 0v2" /></svg>
);
const MenuIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M4 7h16M4 12h16M4 17h16" /></svg>
);
const CloseIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M6 6l12 12M18 6 6 18" /></svg>
);
const InstagramIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><rect x="3" y="3" width="18" height="18" rx="5" /><circle cx="12" cy="12" r="4" /><circle cx="17.5" cy="6.5" r=".8" fill="currentColor" /></svg>
);
const WhatsappIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M4 20l1.3-4A8 8 0 1 1 8 18.7L4 20Z" /><path d="M9 9.5c.5 2 2.5 4 4.5 4.5l1-1.2 1.8.8-.3 1.6c-3.5.3-7.5-3.7-7.2-7.2L10.4 7.7l.8 1.8L10 10.5" /></svg>
);
const TruckIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M3 6h11v10H3zM14 10h4l3 3v3h-7" /><circle cx="7" cy="18" r="1.6" /><circle cx="17" cy="18" r="1.6" /></svg>
);
const ShieldIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6l-7-3Z" /><path d="m9 12 2 2 4-4" /></svg>
);
const SparkIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6" /></svg>
);
const CopyIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.3} aria-hidden><rect x="8" y="8" width="12" height="12" /><path d="M16 8V4H4v12h4" /></svg>
);
const BottleIcon = ({ className = ic }: IconP) => (
  <svg className={className} viewBox="0 0 48 64" fill="none" stroke="currentColor" strokeWidth={1} aria-hidden><rect x="18" y="4" width="12" height="8" /><path d="M20 12h8v6h-8z" /><rect x="8" y="18" width="32" height="42" rx="2" /><path d="M14 30h20" opacity=".5" /></svg>
);

export function Logo({ href = '/' }: { href?: string }) {
  return (
    <Link href={href} aria-label="LA LUZ — página inicial" className="logo">
      <span className="logo__name">LA&nbsp;LUZ</span>
      <span className="logo__tag">Parfumerie</span>
    </Link>
  );
}

// =====================================================================
// ESTRUTURA GERAL (cabeçalho, gaveta, rodapé)
// =====================================================================
const NAV = [
  { href: '/', label: 'Início' },
  { href: '/perfumes', label: 'Perfumes' },
  { href: '/masculinos', label: 'Masculinos' },
  { href: '/femininos', label: 'Femininos' },
  { href: '/unissex', label: 'Unissex' },
  { href: '/ofertas', label: 'Ofertas' },
];

/**
 * Usado pelo layout principal (src/app/layout.tsx): envolve as páginas da
 * loja com cabeçalho, carrinho e rodapé. As rotas /admin ficam de fora.
 * Por estar no layout, o carrinho permanece montado entre as páginas.
 */
export function RootShell({ settings, children }: { settings: StoreSettings; children: ReactNode }) {
  const pathname = usePathname();
  if (pathname?.startsWith('/admin')) return <>{children}</>;
  return <StoreShell settings={settings}>{children}</StoreShell>;
}

/** Envolve todas as páginas da loja. */
export function StoreShell({ settings, children }: { settings: StoreSettings; children: ReactNode }) {
  const wa = whatsappLink(settings.contact.whatsapp, 'Olá, LA LUZ!');
  return (
    <CartProvider>
      <div className="loja">
        <Header />
        <main className="main">{children}</main>
        <Footer settings={settings} />
        <CartDrawer />
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Falar no WhatsApp" className="wa-float">
            <WhatsappIcon />
          </a>
        )}
      </div>
    </CartProvider>
  );
}

function Header() {
  const h = useHeader();
  const search = useSearch();
  const { count, ready, setDrawerOpen } = useCart();
  const solid = h.scrolled || h.menuOpen || h.searchOpen;

  return (
    <header className={`header ${solid ? 'header--solid' : ''}`}>
      <div className="container header__bar">
        <button className="header__icon header__burger" aria-label="Abrir menu" onClick={() => h.setMenuOpen(!h.menuOpen)}>
          {h.menuOpen ? <CloseIcon /> : <MenuIcon />}
        </button>
        <Logo />
        <nav className="nav" aria-label="Principal">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`nav__link ${h.isActive(n.href) ? 'is-active' : ''}`}>
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="header__actions">
          <button className="header__icon" aria-label="Pesquisar" onClick={() => h.setSearchOpen(!h.searchOpen)}>
            <SearchIcon />
          </button>
          <button className="header__icon header__cart" aria-label="Abrir carrinho" onClick={() => setDrawerOpen(true)}>
            <BagIcon />
            {ready && count > 0 && <span className="header__badge">{count}</span>}
          </button>
        </div>
      </div>

      {h.searchOpen && (
        <form onSubmit={search.submit} className="container search reveal">
          <SearchIcon className="icon icon--sm gold" />
          <input
            autoFocus
            value={search.q}
            onChange={(e) => search.setQ(e.target.value)}
            placeholder="Busque por perfume, marca ou família olfativa"
            className="search__input"
            aria-label="Termo de busca"
          />
          <button className="btn btn--ghost">Buscar</button>
        </form>
      )}

      {h.menuOpen && (
        <nav className="container mobile-nav reveal" aria-label="Menu móvel">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={`mobile-nav__link ${h.isActive(n.href) ? 'is-active' : ''}`}>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </header>
  );
}

function CartDrawer() {
  const { items, drawerOpen, setDrawerOpen, setQty, remove, subtotal } = useCartDrawer();
  const close = () => setDrawerOpen(false);

  return (
    <div className={`drawer ${drawerOpen ? 'is-open' : ''}`} aria-hidden={!drawerOpen}>
      <div className="drawer__backdrop" onClick={close} />
      <aside role="dialog" aria-label="Carrinho" className="drawer__panel">
        <div className="drawer__head">
          <h2 className="h3">Sua sacola</h2>
          <button onClick={close} aria-label="Fechar carrinho" className="header__icon"><CloseIcon /></button>
        </div>
        <div className="drawer__body">
          {items.length === 0 ? (
            <div className="empty empty--drawer">
              <p className="h3">Sua sacola está vazia</p>
              <p className="muted">Descubra fragrâncias que contam a sua história.</p>
              <Link href="/perfumes" onClick={close} className="btn btn--outline">Explorar perfumes</Link>
            </div>
          ) : (
            <ul className="line-list">
              {items.map((i) => (
                <li key={i.productId} className="line">
                  <Link href={`/produto/${i.slug}`} onClick={close} className="line__thumb">
                    <ProductImage src={i.imageUrl} alt={i.name} sizes="80px" />
                  </Link>
                  <div className="line__info">
                    <p className="eyebrow eyebrow--xs">{i.brand}</p>
                    <p className="line__name">{i.name}</p>
                    <p className="muted small">{i.volumeMl} ml</p>
                    <div className="line__row">
                      <QtyControl value={i.quantity} max={i.stock} onChange={(q) => setQty(i.productId, q)} />
                      <span>{formatBRL(i.unitPrice * i.quantity)}</span>
                    </div>
                    <button onClick={() => remove(i.productId)} className="link-btn">Remover</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        {items.length > 0 && (
          <div className="drawer__foot">
            <div className="row-between"><span className="muted">Subtotal</span><span>{formatBRL(subtotal)}</span></div>
            <p className="muted small">Frete e cupons calculados no carrinho.</p>
            <Link href="/carrinho" onClick={close} className="btn btn--gold btn--block">Ver carrinho e finalizar</Link>
          </div>
        )}
      </aside>
    </div>
  );
}

function QtyControl({ value, max, onChange }: { value: number; max: number; onChange: (v: number) => void }) {
  return (
    <div className="qty">
      <button type="button" aria-label="Diminuir" disabled={value <= 1} onClick={() => onChange(value - 1)}>−</button>
      <span>{value}</span>
      <button type="button" aria-label="Aumentar" disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

function Footer({ settings }: { settings: StoreSettings }) {
  const c = settings.contact;
  const wa = whatsappLink(c.whatsapp, 'Olá, LA LUZ! Gostaria de ajuda com uma fragrância.');
  const ig = instagramLink(c.instagram);
  return (
    <footer className="footer">
      <div className="container footer__grid">
        <div>
          <Logo />
          <p className="footer__motto">O luxo está na essência.</p>
          <div className="footer__social">
            {ig && <a href={ig} target="_blank" rel="noopener noreferrer" aria-label="Instagram"><InstagramIcon /></a>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><WhatsappIcon /></a>}
          </div>
        </div>
        <div>
          <h3 className="eyebrow">Loja</h3>
          <ul className="footer__list">
            <li><Link href="/perfumes">Todos os perfumes</Link></li>
            <li><Link href="/masculinos">Masculinos</Link></li>
            <li><Link href="/femininos">Femininos</Link></li>
            <li><Link href="/unissex">Unissex</Link></li>
            <li><Link href="/ofertas">Ofertas</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="eyebrow">Políticas</h3>
          <ul className="footer__list">
            <li><Link href="/politicas/entrega">Entrega</Link></li>
            <li><Link href="/politicas/trocas">Trocas e devoluções</Link></li>
            <li><Link href="/politicas/privacidade">Privacidade</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="eyebrow">Atendimento</h3>
          <ul className="footer__list">
            {wa && <li><a href={wa} target="_blank" rel="noopener noreferrer">WhatsApp {c.whatsapp}</a></li>}
            {c.phone && <li>{c.phone}</li>}
            {c.email && <li><a href={`mailto:${c.email}`}>{c.email}</a></li>}
            {ig && <li><a href={ig} target="_blank" rel="noopener noreferrer">@{c.instagram.replace(/^@/, '')}</a></li>}
            {c.business_hours && <li>{c.business_hours}</li>}
            {c.address && <li className="pre">{c.address}</li>}
          </ul>
        </div>
      </div>
      <div className="footer__bottom">
        <div className="container footer__bottom-row">
          <p>© {new Date().getFullYear()} {c.store_name}{c.cnpj ? ` · CNPJ ${c.cnpj}` : ''}. Todos os direitos reservados.</p>
          <p className="upper">Pagamento seguro via Pix</p>
        </div>
      </div>
    </footer>
  );
}

// =====================================================================
// PRODUTOS (imagem, preço, card, grade)
// =====================================================================
function ProductImage({ src, alt, sizes = '(max-width: 768px) 50vw, 25vw', priority = false, zoom = false }: {
  src?: string | null; alt: string; sizes?: string; priority?: boolean; zoom?: boolean;
}) {
  if (!src) {
    return (
      <div className="ph">
        <BottleIcon className="ph__icon" />
      </div>
    );
  }
  return <Image src={src} alt={alt} fill sizes={sizes} priority={priority} className={`cover ${zoom ? 'cover--zoom' : ''}`} />;
}

function Price({ price, promo, large = false }: { price: number; promo: number | null; large?: boolean }) {
  const eff = effectivePrice({ price, promo_price: promo });
  const off = discountPercent({ price, promo_price: promo });
  return (
    <div className={`price ${large ? 'price--lg' : ''}`}>
      {off > 0 && <span className="price__old">{formatBRL(price)}</span>}
      <span className="price__now">{formatBRL(eff)}</span>
      {off > 0 && <span className="price__off">-{off}%</span>}
    </div>
  );
}

function AddToCartButton({ product, quantity = 1, label = 'Adicionar ao carrinho', compact = false }: {
  product: CartProductInput; quantity?: number; label?: string; compact?: boolean;
}) {
  const { addToCart, message, soldOut } = useAddToCart(product, quantity);
  return (
    <div>
      <button type="button" onClick={addToCart} disabled={soldOut} className={`btn btn--gold btn--block ${compact ? 'btn--sm' : ''}`}>
        {soldOut ? 'Esgotado' : label}
      </button>
      {message && <p className="note" role="status">{message}</p>}
    </div>
  );
}

function stockLabel(p: Pick<Product, 'stock' | 'low_stock_threshold'>, long = false) {
  if (p.stock <= 0) return { text: 'Indisponível no momento', tone: 'stock--out' };
  if (p.stock <= p.low_stock_threshold) return { text: long ? `Últimas ${p.stock} unidades em estoque` : `Últimas ${p.stock} unidades`, tone: 'stock--low' };
  return { text: long ? 'Disponível em estoque' : 'Em estoque', tone: 'stock--ok' };
}

function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const img = product.images?.[0];
  const img2 = product.images?.[1];
  const off = discountPercent(product);
  const st = stockLabel(product);

  return (
    <article className="card-p">
      <Link href={`/produto/${product.slug}`} className="card-p__media">
        <ProductImage src={img?.url} alt={img?.alt || `${product.name} — ${product.brand}`} priority={priority} zoom />
        {img2 && <div className="card-p__alt"><ProductImage src={img2.url} alt="" /></div>}
        <div className="card-p__tags">
          {product.is_new && <span className="tag tag--light">Lançamento</span>}
          {off > 0 && <span className="tag tag--gold">-{off}%</span>}
          {product.stock <= 0 && <span className="tag tag--dark">Esgotado</span>}
        </div>
      </Link>
      <div className="card-p__body">
        <p className="eyebrow">{product.brand}</p>
        <Link href={`/produto/${product.slug}`} className="card-p__name">{product.name}</Link>
        <p className="muted small">{product.volume_ml} ml{product.category?.name ? ` · ${product.category.name}` : ''}</p>
        <div className="card-p__price"><Price price={product.price} promo={product.promo_price} /></div>
        <p className={`stock ${st.tone}`}>{st.text}</p>
        <div className="card-p__actions">
          <Link href={`/produto/${product.slug}`} className="btn btn--outline btn--sm">Detalhes</Link>
          <AddToCartButton product={{ ...product, image: img?.url ?? null }} label="Adicionar" compact />
        </div>
      </div>
    </article>
  );
}

function ProductGrid({ products, priorityCount = 0 }: { products: Product[]; priorityCount?: number }) {
  return (
    <div className="grid-p">
      {products.map((p, i) => <ProductCard key={p.id} product={p} priority={i < priorityCount} />)}
    </div>
  );
}

function SectionHeading({ eyebrow, title, subtitle, href, cta = 'Ver todos' }: { eyebrow?: string; title: string; subtitle?: string; href?: string; cta?: string }) {
  return (
    <div className="sec-head">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h2 className="h2">{title}</h2>
        {subtitle && <p className="muted sec-head__sub">{subtitle}</p>}
      </div>
      {href && <Link href={href} className="arrow-link">{cta}<span className="arrow-link__line" /></Link>}
    </div>
  );
}

// =====================================================================
// PÁGINA INICIAL
// =====================================================================
export function HomeView({ settings, bestsellers, launches, featured, offers, categories }: {
  settings: StoreSettings; bestsellers: Product[]; launches: Product[]; featured: Product[]; offers: Product[]; categories: Category[];
}) {
  const { hero, promo_banner: promo, sections: s } = settings;
  const empty = !bestsellers.length && !launches.length && !featured.length && !offers.length;
  const free = Number(settings.shipping.free_shipping_above);

  return (
    <>
      {/* Banner principal */}
      <section className="hero">
        {hero.image_url ? (
          <Image src={hero.image_url} alt="" fill priority sizes="100vw" className="cover hero__img" />
        ) : (
          <div aria-hidden className="hero__art">
            <div className="hero__bottle" />
            <div className="hero__cap" />
          </div>
        )}
        <div className="hero__shade" />
        <div className="hero__fade" />
        <div className="container hero__content">
          <p className="eyebrow reveal">{hero.eyebrow}</p>
          <h1 className="hero__title reveal d1"><span className="gold-text">{hero.title}</span></h1>
          <p className="hero__sub reveal d2">{hero.subtitle}</p>
          <div className="hero__ctas reveal d3">
            <Link href={hero.cta_href || '/perfumes'} className="btn btn--gold">{hero.cta_label || 'Descobrir fragrâncias'}</Link>
            <Link href="/ofertas" className="btn btn--outline">Ver ofertas</Link>
          </div>
        </div>
      </section>

      {/* Garantias */}
      <section className="perks">
        <div className="container perks__grid">
          {[
            { icon: <ShieldIcon />, t: 'Autenticidade garantida', d: 'Perfumes originais, com procedência.' },
            { icon: <SparkIcon />, t: 'Pagamento via Pix', d: 'Aprovação imediata e segura.' },
            { icon: <TruckIcon />, t: 'Envio para todo o Brasil', d: free > 0 ? `Frete grátis acima de R$ ${free.toFixed(0)}` : 'Embalagem cuidadosa e rastreio.' },
          ].map((b) => (
            <div key={b.t} className="perk">
              <span className="gold">{b.icon}</span>
              <div><p>{b.t}</p><p className="muted small">{b.d}</p></div>
            </div>
          ))}
        </div>
      </section>

      {empty && (
        <section className="container section empty">
          <p className="eyebrow">Em breve</p>
          <h2 className="h2">Nossa coleção está sendo preparada</h2>
          <p className="muted">Volte em breve para descobrir as fragrâncias da LA LUZ.</p>
        </section>
      )}

      {bestsellers.length > 0 && (
        <section className="container section">
          <SectionHeading eyebrow="Favoritos" title={s.bestsellers_title} subtitle={s.bestsellers_subtitle} href="/perfumes?flag=mais-vendidos" />
          <ProductGrid products={bestsellers} priorityCount={4} />
        </section>
      )}

      {launches.length > 0 && (
        <section className="container section">
          <SectionHeading eyebrow="Novidades" title={s.new_title} subtitle={s.new_subtitle} href="/perfumes?flag=lancamentos" />
          <ProductGrid products={launches} />
        </section>
      )}

      {categories.length > 0 && (
        <section className="container section">
          <SectionHeading eyebrow="Categorias" title={s.categories_title} />
          <div className="cats">
            {categories.map((c, i) => (
              <Link key={c.id} href={`/perfumes?categoria=${c.slug}`} className="cat">
                {c.image_url
                  ? <Image src={c.image_url} alt={c.name} fill sizes="(max-width:768px) 100vw, 33vw" className="cover cat__img" />
                  : <div className={`cat__glow cat__glow--${i % 3}`} />}
                <div className="cat__shade" />
                <div className="cat__text">
                  <p className="eyebrow">Coleção</p>
                  <h3 className="h2">{c.name}</h3>
                  {c.description && <p className="muted">{c.description}</p>}
                  <span className="arrow-link">Explorar<span className="arrow-link__line" /></span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {promo.enabled && (
        <section className="container section">
          <div className="promo">
            {promo.image_url ? <Image src={promo.image_url} alt="" fill sizes="100vw" className="cover" /> : <div className="promo__glow" />}
            <div className="promo__shade" />
            <div className="promo__content">
              <p className="eyebrow">{promo.eyebrow}</p>
              <h2 className="promo__title">{promo.title}</h2>
              <p className="promo__text">{promo.text}</p>
              {promo.cta_href && <Link href={promo.cta_href} className="btn btn--gold">{promo.cta_label}</Link>}
            </div>
          </div>
        </section>
      )}

      {featured.length > 0 && (
        <section className="container section">
          <SectionHeading eyebrow="Curadoria" title={s.featured_title} subtitle={s.featured_subtitle} href="/perfumes?flag=destaques" />
          <ProductGrid products={featured} />
        </section>
      )}

      {offers.length > 0 && (
        <section className="container section">
          <SectionHeading eyebrow="Ofertas" title={s.offers_title} subtitle={s.offers_subtitle} href="/ofertas" />
          <ProductGrid products={offers} />
        </section>
      )}
    </>
  );
}

// =====================================================================
// CATÁLOGO (pesquisa, filtros e ordenação)
// =====================================================================
const GENDERS = [
  { v: 'masculino', l: 'Masculino' },
  { v: 'feminino', l: 'Feminino' },
  { v: 'unissex', l: 'Unissex' },
] as const;
const FLAGS = [
  { v: 'mais-vendidos', l: 'Mais vendidos' },
  { v: 'lancamentos', l: 'Lançamentos' },
  { v: 'ofertas', l: 'Em oferta' },
  { v: 'destaques', l: 'Destaques' },
] as const;
const ORDERS = [
  { v: 'relevancia', l: 'Relevância' },
  { v: 'novidades', l: 'Novidades' },
  { v: 'mais-vendidos', l: 'Mais vendidos' },
  { v: 'menor-preco', l: 'Menor preço' },
  { v: 'maior-preco', l: 'Maior preço' },
] as const;

export function CatalogView({ products, brands, categories, filters, preset, basePath, title, eyebrow, searchParams }: {
  products: Product[]; brands: string[]; categories: Category[]; filters: CatalogFilters; preset: Partial<CatalogFilters>;
  basePath: string; title: string; eyebrow: string; searchParams: SearchParams;
}) {
  const drawer = useToggle();
  const activeCount =
    (filters.marca?.length ?? 0) + (filters.categoria ? 1 : 0) + (!preset.genero && filters.genero ? 1 : 0) +
    (filters.min != null ? 1 : 0) + (filters.max != null ? 1 : 0) + (!preset.flag && filters.flag ? 1 : 0);

  // Formulário GET: funciona inclusive sem JavaScript
  const form = (
    <form method="get" action={basePath} className="filters">
      {filters.q && <input type="hidden" name="q" value={filters.q} />}
      <input type="hidden" name="ordem" value={filters.ordem} />
      {!preset.genero && (
        <fieldset>
          <legend className="eyebrow">Gênero</legend>
          <Radio name="genero" value="" label="Todos" checked={!filters.genero} />
          {GENDERS.map((g) => <Radio key={g.v} name="genero" value={g.v} label={g.l} checked={filters.genero === g.v} />)}
        </fieldset>
      )}
      {categories.length > 0 && (
        <fieldset>
          <legend className="eyebrow">Categoria</legend>
          <Radio name="categoria" value="" label="Todas" checked={!filters.categoria} />
          {categories.map((c) => <Radio key={c.id} name="categoria" value={c.slug} label={c.name} checked={filters.categoria === c.slug} />)}
        </fieldset>
      )}
      {!preset.flag && (
        <fieldset>
          <legend className="eyebrow">Coleções</legend>
          <Radio name="flag" value="" label="Todas" checked={!filters.flag} />
          {FLAGS.map((f) => <Radio key={f.v} name="flag" value={f.v} label={f.l} checked={filters.flag === f.v} />)}
        </fieldset>
      )}
      <fieldset>
        <legend className="eyebrow">Faixa de preço</legend>
        <div className="filters__range">
          <input className="input input--sm" type="number" min={0} name="min" placeholder="Mín." defaultValue={filters.min ?? ''} aria-label="Preço mínimo" />
          <span className="muted">—</span>
          <input className="input input--sm" type="number" min={0} name="max" placeholder="Máx." defaultValue={filters.max ?? ''} aria-label="Preço máximo" />
        </div>
      </fieldset>
      {brands.length > 0 && (
        <fieldset>
          <legend className="eyebrow">Marca</legend>
          <div className="filters__scroll">
            {brands.map((b) => (
              <label key={b} className="check">
                <input type="checkbox" name="marca" value={b} defaultChecked={filters.marca?.includes(b)} />
                {b}
              </label>
            ))}
          </div>
        </fieldset>
      )}
      <div className="filters__actions">
        <button className="btn btn--gold btn--sm">Aplicar</button>
        <Link href={basePath} className="btn btn--outline btn--sm">Limpar</Link>
      </div>
    </form>
  );

  return (
    <div className="container page">
      <header className="page__head">
        <p className="eyebrow">{eyebrow}</p>
        <h1 className="h1">{filters.q ? `“${filters.q}”` : title}</h1>
        <p className="muted">{products.length} {products.length === 1 ? 'fragrância encontrada' : 'fragrâncias encontradas'}</p>
      </header>

      <div className="catalog">
        <aside className="catalog__side">{form}</aside>
        <div>
          <div className="catalog__bar">
            <button onClick={drawer.show} className="btn btn--outline btn--sm catalog__filter-btn">
              Filtros{activeCount > 0 ? ` (${activeCount})` : ''}
            </button>
            <div className="sort">
              <span className="muted">Ordenar:</span>
              {ORDERS.map((o) => (
                <Link key={o.v} href={catalogHref(basePath, searchParams, 'ordem', o.v)} className={`sort__link ${filters.ordem === o.v ? 'is-active' : ''}`}>
                  {o.l}
                </Link>
              ))}
            </div>
          </div>

          {products.length ? (
            <ProductGrid products={products} priorityCount={4} />
          ) : (
            <div className="box empty">
              <p className="h3">Nenhuma fragrância encontrada</p>
              <p className="muted">Ajuste os filtros ou explore toda a coleção.</p>
              <Link href="/perfumes" className="btn btn--outline">Ver todos os perfumes</Link>
            </div>
          )}
        </div>
      </div>

      {drawer.open && (
        <div className="sheet">
          <div className="sheet__backdrop" onClick={drawer.hide} />
          <div className="sheet__panel reveal">
            <div className="row-between sheet__head">
              <h2 className="h3">Filtros</h2>
              <button onClick={drawer.hide} aria-label="Fechar filtros" className="header__icon"><CloseIcon /></button>
            </div>
            {form}
          </div>
        </div>
      )}
    </div>
  );
}

function Radio({ name, value, label, checked }: { name: string; value: string; label: string; checked: boolean }) {
  return (
    <label className="check">
      <input type="radio" name={name} value={value} defaultChecked={checked} />
      {label}
    </label>
  );
}

// =====================================================================
// PÁGINA DO PRODUTO
// =====================================================================
export function ProductView({ product, related, settings }: { product: Product; related: Product[]; settings: StoreSettings }) {
  const images = product.images ?? [];
  const st = stockLabel(product, true);
  const ship = settings.shipping;
  const notes = [
    { t: 'Notas de topo', v: product.notes_top },
    { t: 'Notas de coração', v: product.notes_heart },
    { t: 'Notas de fundo', v: product.notes_base },
  ].filter((n) => n.v?.length);

  return (
    <div className="container page">
      <nav className="crumbs" aria-label="Trilha">
        <Link href="/">Início</Link><span>/</span>
        <Link href="/perfumes">Perfumes</Link>
        {product.category && <><span>/</span><Link href={`/perfumes?categoria=${product.category.slug}`}>{product.category.name}</Link></>}
      </nav>

      <div className="pdp">
        <Gallery images={images} name={product.name} />
        <div className="pdp__info">
          <p className="eyebrow">{product.brand}</p>
          <h1 className="h1">{product.name}</h1>
          <div className="chips">
            <span className="chip">{product.volume_ml} ml</span>
            <span className="chip">{GENDER_LABEL[product.gender]}</span>
            {product.category && <span className="chip">{product.category.name}</span>}
            {product.olfactory_family && <span className="chip">{product.olfactory_family}</span>}
          </div>
          <div className="pdp__price">
            <Price price={product.price} promo={product.promo_price} large />
            <p className="muted small">À vista no Pix</p>
          </div>
          <p className={`stock ${st.tone}`}>{st.text}</p>
          <BuyBox product={product} image={images[0]?.url ?? null} />

          <div className="pdp__perks">
            <div className="pdp__perk">
              <TruckIcon className="icon gold" />
              <div>
                <p>Entrega</p>
                <p className="muted">
                  {ship.delivery_info || 'Enviamos para todo o Brasil.'}
                  {ship.free_shipping_above > 0 && ` Frete grátis em compras acima de ${formatBRL(ship.free_shipping_above)}.`}
                  {ship.flat_fee > 0 && ` Frete fixo: ${formatBRL(ship.flat_fee)}.`}
                </p>
              </div>
            </div>
            <div className="pdp__perk">
              <ShieldIcon className="icon gold" />
              <div><p>Compra segura</p><p className="muted">Produto original. Pagamento via Pix com confirmação automática.</p></div>
            </div>
          </div>
        </div>
      </div>

      <section className="pdp__details">
        <div>
          <p className="eyebrow">A fragrância</p>
          <h2 className="h2">Descrição</h2>
          <div className="prose pre">{product.description}</div>
        </div>
        {notes.length > 0 && (
          <div>
            <p className="eyebrow">Pirâmide olfativa</p>
            <h2 className="h2">Notas olfativas</h2>
            {product.olfactory_family && <p className="muted">Família olfativa: <span className="ivory">{product.olfactory_family}</span></p>}
            <div className="notes">
              {notes.map((n) => (
                <div key={n.t} className="notes__item">
                  <p className="eyebrow">{n.t}</p>
                  <p className="notes__list">{n.v.join(' · ')}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {related.length > 0 && (
        <section className="section">
          <SectionHeading eyebrow="Você também pode gostar" title="Produtos relacionados" />
          <ProductGrid products={related} />
        </section>
      )}
    </div>
  );
}

function Gallery({ images, name }: { images: ProductImageT[]; name: string }) {
  const g = useGallery(images.length);
  const current = images[g.index];
  return (
    <div className="gallery">
      {images.length > 1 && (
        <div className="gallery__thumbs">
          {images.map((img, idx) => (
            <button key={img.id} onClick={() => g.select(idx)} aria-label={`Imagem ${idx + 1}`} className={`gallery__thumb ${idx === g.index ? 'is-active' : ''}`}>
              <ProductImage src={img.url} alt="" sizes="64px" />
            </button>
          ))}
        </div>
      )}
      <div className="gallery__main">
        <div key={current?.id ?? 'empty'} className="gallery__frame fade">
          <ProductImage src={current?.url} alt={current?.alt || name} sizes="(max-width:768px) 100vw, 50vw" priority />
        </div>
      </div>
    </div>
  );
}

function BuyBox({ product, image }: { product: Product; image: string | null }) {
  const q = useQuantity(product.stock);
  return (
    <div className="buybox">
      {product.stock > 0 && (
        <div className="buybox__qty">
          <span className="label">Quantidade</span>
          <QtyControl value={q.qty} max={product.stock} onChange={q.setQty} />
        </div>
      )}
      <AddToCartButton product={{ ...product, image }} quantity={q.qty} />
    </div>
  );
}

// =====================================================================
// CARRINHO
// =====================================================================
function Summary({ totals, coupon, couponError, onApply, onRemove, children }: {
  totals: Totals; coupon: CouponState | null; couponError: string | null;
  onApply: (code: string) => void; onRemove: () => void; children?: ReactNode;
}) {
  const c = useCouponInput(onApply);
  return (
    <div className="box summary">
      <h2 className="h3">Resumo</h2>
      <div className="summary__coupon">
        {coupon ? (
          <div className="coupon-on">
            <span>Cupom <strong className="gold">{coupon.code}</strong></span>
            <button type="button" onClick={onRemove} className="link-btn">Remover</button>
          </div>
        ) : (
          <div className="coupon-form">
            <input value={c.code} onChange={(e) => c.setCode(e.target.value)} onKeyDown={c.onKeyDown} placeholder="Cupom de desconto" className="input input--sm upper" aria-label="Cupom de desconto" />
            <button type="button" onClick={c.apply} className="btn btn--outline btn--sm">Aplicar</button>
          </div>
        )}
        {couponError && <p className="error">{couponError}</p>}
      </div>
      <dl className="totals">
        <div><dt>Subtotal</dt><dd>{formatBRL(totals.subtotal / 100)}</dd></div>
        {totals.discount > 0 && <div className="gold"><dt>Desconto</dt><dd>− {formatBRL(totals.discount / 100)}</dd></div>}
        <div><dt>Frete</dt><dd>{totals.shipping === 0 ? 'Grátis' : formatBRL(totals.shipping / 100)}</dd></div>
        <div className="totals__grand"><dt>Total</dt><dd>{formatBRL(totals.total / 100)}</dd></div>
      </dl>
      {children}
    </div>
  );
}

export function CartView() {
  const { items, ready, setQty, remove } = useCart();
  const { data, loading, coupon, couponError, applyCoupon, removeCoupon, totals } = useServerCart();

  return (
    <div className="container page">
      <p className="eyebrow">Sua seleção</p>
      <h1 className="h1">Carrinho</h1>

      {ready && items.length === 0 ? (
        <div className="box empty">
          <p className="h3">Seu carrinho está vazio</p>
          <Link href="/perfumes" className="btn btn--gold">Descobrir fragrâncias</Link>
        </div>
      ) : (
        <div className="two-col">
          <div>
            {data?.issues?.length ? <div className="alert" role="alert">{data.issues.map((i) => <p key={i}>{i}</p>)}</div> : null}
            <ul className="line-list line-list--bordered">
              {items.map((i) => (
                <li key={i.productId} className="line line--lg">
                  <Link href={`/produto/${i.slug}`} className="line__thumb line__thumb--lg">
                    <ProductImage src={i.imageUrl} alt={i.name} sizes="96px" />
                  </Link>
                  <div className="line__wide">
                    <div>
                      <p className="eyebrow eyebrow--xs">{i.brand}</p>
                      <Link href={`/produto/${i.slug}`} className="line__name line__name--lg">{i.name}</Link>
                      <p className="muted small">{i.volumeMl} ml · {formatBRL(i.unitPrice)} cada</p>
                      {i.quantity >= i.stock && <p className="small gold">Quantidade máxima em estoque</p>}
                    </div>
                    <div className="line__controls">
                      <QtyControl value={i.quantity} max={i.stock} onChange={(q) => setQty(i.productId, q)} />
                      <span className="line__total">{formatBRL(i.unitPrice * i.quantity)}</span>
                      <button onClick={() => remove(i.productId)} aria-label={`Remover ${i.name}`} className="link-btn">Remover</button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
            <Link href="/perfumes" className="btn btn--ghost">← Continuar comprando</Link>
          </div>
          <div className="sticky">
            <Summary totals={totals} coupon={coupon} couponError={couponError} onApply={applyCoupon} onRemove={removeCoupon}>
              <Link href="/checkout" aria-disabled={loading || !items.length} className={`btn btn--gold btn--block ${loading || !items.length ? 'is-disabled' : ''}`}>
                {loading ? 'Conferindo estoque…' : 'Finalizar compra'}
              </Link>
              <p className="muted small center">Pagamento seguro via Pix</p>
            </Summary>
          </div>
        </div>
      )}
    </div>
  );
}

// =====================================================================
// CHECKOUT
// =====================================================================
export function CheckoutView() {
  const ck = useCheckout();
  const { data, loading, coupon, couponError, applyCoupon, removeCoupon, totals } = ck.cart;

  if (ck.ready && !ck.items.length) {
    return (
      <div className="container page center">
        <h1 className="h2">Seu carrinho está vazio</h1>
        <Link href="/perfumes" className="btn btn--gold">Descobrir fragrâncias</Link>
      </div>
    );
  }

  // Chamado como função (e não como <Field/>) para o input não perder o foco a cada tecla
  const field = (k: keyof CheckoutFields, label: string, span: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div className={span}>
      <label htmlFor={k} className="label">{label}</label>
      <input id={k} value={ck.fields[k]} onChange={ck.onChange(k)} className={`input ${ck.errors[k] ? 'input--error' : ''}`} {...extra} />
      {ck.errors[k] && <p className="error">{ck.errors[k]}</p>}
    </div>
  );

  return (
    <div className="container page">
      <p className="eyebrow">Finalização</p>
      <h1 className="h1">Checkout</h1>

      <form onSubmit={ck.submit} noValidate className="two-col two-col--wide">
        <div className="steps">
          <section>
            <h2 className="step-title"><span className="gold">01</span>Seus dados</h2>
            <div className="form-grid">
              {field('name', 'Nome completo', 'span-6', { autoComplete: 'name' })}
              {field('email', 'E-mail', 'span-3', { type: 'email', autoComplete: 'email' })}
              {field('phone', 'Telefone / WhatsApp', 'span-3', { inputMode: 'tel', autoComplete: 'tel' })}
              {field('cpf', 'CPF (exigido para o Pix)', 'span-3', { inputMode: 'numeric' })}
            </div>
          </section>
          <section>
            <h2 className="step-title"><span className="gold">02</span>Entrega</h2>
            <div className="form-grid">
              {field('cep', ck.cepLoading ? 'CEP (buscando…)' : 'CEP', 'span-2', { inputMode: 'numeric', autoComplete: 'postal-code' })}
              {field('street', 'Endereço', 'span-4', { autoComplete: 'address-line1' })}
              {field('number', 'Número', 'span-2')}
              {field('complement', 'Complemento (opcional)', 'span-4')}
              {field('district', 'Bairro', 'span-2')}
              {field('city', 'Cidade', 'span-3', { autoComplete: 'address-level2' })}
              <div className="span-1">
                <label htmlFor="state" className="label">Estado</label>
                <select id="state" value={ck.fields.state} onChange={ck.onChange('state')} className={`input ${ck.errors.state ? 'input--error' : ''}`}>
                  <option value="">UF</option>
                  {UFS.map((u) => <option key={u}>{u}</option>)}
                </select>
              </div>
            </div>
          </section>
          <section>
            <h2 className="step-title"><span className="gold">03</span>Pagamento</h2>
            <div className="pay-option">
              <span className="pay-option__dot" />
              <div>
                <p>Pix</p>
                <p className="muted">Ao confirmar, geramos um QR Code e um código copia e cola. A aprovação é automática assim que o pagamento é recebido.</p>
              </div>
            </div>
          </section>
        </div>

        <div className="sticky">
          <Summary totals={totals} coupon={coupon} couponError={couponError} onApply={applyCoupon} onRemove={removeCoupon}>
            <ul className="mini-lines">
              {(data?.lines ?? []).map((l) => (
                <li key={l.productId}>
                  <span>{l.quantity}× {l.name} <span className="faint">{l.volumeMl}ml</span></span>
                  <span>{formatBRL(l.totalCents / 100)}</span>
                </li>
              ))}
            </ul>
            {ck.serverError && <p className="alert alert--error" role="alert">{ck.serverError}</p>}
            <button type="submit" disabled={ck.submitting || loading || !ck.items.length} className="btn btn--gold btn--block">
              {ck.submitting ? 'Gerando Pix…' : `Pagar ${formatBRL(totals.total / 100)} com Pix`}
            </button>
            <p className="muted small center">Ao finalizar você concorda com nossas <Link href="/politicas/trocas" className="underline">políticas</Link>.</p>
          </Summary>
        </div>
      </form>
    </div>
  );
}

// =====================================================================
// PEDIDO E PIX
// =====================================================================
const STEPS = ['aguardando_pagamento', 'pagamento_aprovado', 'em_preparacao', 'enviado', 'entregue'] as const;

export function OrderView({ order }: { order: Order & { items: OrderItem[]; payments: Payment[] } }) {
  const pay = order.payments.slice().sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  const waiting = order.status === 'aguardando_pagamento';
  const stepIdx = STEPS.indexOf(order.status as (typeof STEPS)[number]);

  return (
    <div className="container page">
      <p className="eyebrow">Pedido #{order.number}</p>
      <h1 className="h1">{order.status === 'cancelado' ? 'Pedido cancelado' : waiting ? 'Quase lá' : 'Obrigado pela sua compra'}</h1>
      <p className="muted lead">
        {waiting
          ? 'Seu pedido foi reservado. Conclua o pagamento via Pix para confirmarmos a compra.'
          : order.status === 'cancelado'
            ? 'Este pedido foi cancelado. Se o Pix expirou, você pode refazer a compra a qualquer momento.'
            : `Pagamento confirmado${order.paid_at ? ` em ${formatDate(order.paid_at)}` : ''}. Enviaremos atualizações para ${order.customer_email}.`}
      </p>

      {order.status !== 'cancelado' && (
        <ol className="progress">
          {STEPS.map((s, i) => (
            <li key={s} className={i <= stepIdx ? 'is-done' : ''}>
              <div className="progress__bar" />
              <p>{ORDER_STATUS_LABEL[s]}</p>
            </li>
          ))}
        </ol>
      )}

      <div className="two-col two-col--wide">
        <div className="stack">
          <div className="box">
            <h2 className="h3">Itens</h2>
            <ul className="line-list">
              {order.items.map((i) => (
                <li key={i.id} className="line line--center">
                  <div className="line__thumb"><ProductImage src={i.image_url} alt={i.product_name} sizes="64px" /></div>
                  <div className="line__info">
                    <p className="eyebrow eyebrow--xs">{i.product_brand}</p>
                    <p className="line__name">{i.product_name}</p>
                    <p className="muted small">{i.volume_ml} ml · {i.quantity}× {formatBRL(i.unit_price)}</p>
                  </div>
                  <span>{formatBRL(i.total)}</span>
                </li>
              ))}
            </ul>
            <dl className="totals">
              <div><dt>Subtotal</dt><dd>{formatBRL(order.subtotal)}</dd></div>
              {Number(order.discount) > 0 && <div className="gold"><dt>Desconto {order.coupon_code && `(${order.coupon_code})`}</dt><dd>− {formatBRL(order.discount)}</dd></div>}
              <div><dt>Frete</dt><dd>{Number(order.shipping_fee) ? formatBRL(order.shipping_fee) : 'Grátis'}</dd></div>
              <div className="totals__grand"><dt>Total</dt><dd>{formatBRL(order.total)}</dd></div>
            </dl>
          </div>
          <div className="box">
            <h2 className="h3">Entrega</h2>
            <p className="champagne">
              {order.customer_name}<br />
              {order.shipping_street}, {order.shipping_number}{order.shipping_complement ? ` — ${order.shipping_complement}` : ''}<br />
              {order.shipping_district ? `${order.shipping_district} · ` : ''}{order.shipping_city}/{order.shipping_state} · CEP {order.shipping_cep.replace(/(\d{5})(\d{3})/, '$1-$2')}
            </p>
            {order.tracking_code && <p>Código de rastreio: <span className="gold">{order.tracking_code}</span></p>}
          </div>
          <p className="muted small">Guarde o link desta página para acompanhar seu pedido.</p>
        </div>

        <div className="sticky">
          {waiting && pay?.pix_qr_code ? (
            <PixPayment orderId={order.id} token={order.access_token} qrCode={pay.pix_qr_code} qrBase64={pay.pix_qr_code_base64} expiresAt={pay.expires_at} />
          ) : (
            <div className="box center">
              <p className="eyebrow">Status</p>
              <p className="h2">{ORDER_STATUS_LABEL[order.status]}</p>
              <Link href="/perfumes" className="btn btn--outline">Continuar explorando</Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function PixPayment({ orderId, token, qrCode, qrBase64, expiresAt }: {
  orderId: string; token: string; qrCode: string; qrBase64: string | null; expiresAt: string | null;
}) {
  const pix = usePixPayment(orderId, token, qrCode, expiresAt);
  return (
    <div className="box pix">
      <p className="eyebrow">Pague com Pix</p>
      <h2 className="h3">Escaneie o QR Code</h2>
      <p className="muted small">Abra o app do seu banco, escolha Pix e aponte a câmera.</p>
      {qrBase64 && (
        <div className="pix__qr">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={`data:image/png;base64,${qrBase64}`} alt="QR Code Pix" width={240} height={240} />
        </div>
      )}
      {pix.countdown && <p className={pix.urgent ? 'gold' : 'champagne'}>{pix.countdown}</p>}
      <div className="pix__copy">
        <p className="label">Pix copia e cola</p>
        <div className="pix__row">
          <input readOnly value={qrCode} className="input input--mono" onFocus={(e) => e.target.select()} aria-label="Código Pix" />
          <button onClick={pix.copy} className="btn btn--gold"><CopyIcon className="icon icon--sm" /> {pix.copied ? 'Copiado' : 'Copiar'}</button>
        </div>
      </div>
      <p className="pix__wait"><span className="pulse" /> Aguardando confirmação do pagamento…</p>
    </div>
  );
}

// =====================================================================
// POLÍTICAS E 404
// =====================================================================
export function PolicyView({ title, text }: { title: string; text: string }) {
  return (
    <div className="container container--narrow page">
      <p className="eyebrow">Políticas LA LUZ</p>
      <h1 className="h1">{title}</h1>
      <div className="gold-line" />
      <div className="prose pre">{text || 'Conteúdo em atualização.'}</div>
    </div>
  );
}

export function NotFoundView() {
  return (
    <div className="loja">
      <div className="notfound">
        <p className="eyebrow">404</p>
        <h1 className="h1">Esta essência se dissipou</h1>
        <p className="muted">A página que você procura não existe ou foi movida.</p>
        <Link href="/" className="btn btn--gold">Voltar ao início</Link>
      </div>
    </div>
  );
}
