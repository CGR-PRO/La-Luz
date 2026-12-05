/**
 * =====================================================================
 * LA LUZ — shared.ts  (código compartilhado entre navegador e servidor)
 * =====================================================================
 * Tipos, formatação, regras de preço/cupom/frete, filtros do catálogo e
 * textos padrão da loja. NÃO contém segredos nem acesso ao banco: pode ser
 * usado pela loja (script.ts/index.tsx), pelo painel e pelo servidor.
 * Conteúdo consolidado sem alterações a partir de src/lib/{types,format,
 * pricing,catalog,defaults}.ts.
 */


// ---------------------------------------------------------------------
// Origem: types.ts
// ---------------------------------------------------------------------
export type Gender = 'masculino' | 'feminino' | 'unissex';

export type OrderStatus =
  | 'aguardando_pagamento'
  | 'pagamento_aprovado'
  | 'em_preparacao'
  | 'enviado'
  | 'entregue'
  | 'cancelado';

export type PaymentStatus = 'pendente' | 'aprovado' | 'recusado' | 'cancelado' | 'expirado' | 'estornado';

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_url: string | null;
  position: number;
  active: boolean;
}

export interface ProductImage {
  id: string;
  product_id: string;
  url: string;
  storage_path: string | null;
  alt: string | null;
  position: number;
}

export interface Product {
  id: string;
  name: string;
  slug: string;
  brand: string;
  description: string;
  short_description: string | null;
  category_id: string | null;
  gender: Gender;
  volume_ml: number;
  price: number;
  promo_price: number | null;
  olfactory_family: string | null;
  notes_top: string[];
  notes_heart: string[];
  notes_base: string[];
  stock: number;
  low_stock_threshold: number;
  active: boolean;
  is_new: boolean;
  is_featured: boolean;
  is_bestseller: boolean;
  sold_count: number;
  created_at: string;
  updated_at: string;
  category?: Pick<Category, 'id' | 'name' | 'slug'> | null;
  images?: ProductImage[];
}

export interface Coupon {
  id: string;
  code: string;
  description: string | null;
  type: 'percentual' | 'fixo';
  value: number;
  min_order: number;
  starts_at: string | null;
  expires_at: string | null;
  max_uses: number | null;
  used_count: number;
  active: boolean;
  created_at: string;
}

export interface Order {
  id: string;
  number: number;
  access_token: string;
  customer_id: string | null;
  status: OrderStatus;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  customer_cpf: string | null;
  shipping_cep: string;
  shipping_street: string;
  shipping_number: string;
  shipping_complement: string | null;
  shipping_district: string | null;
  shipping_city: string;
  shipping_state: string;
  subtotal: number;
  discount: number;
  shipping_fee: number;
  total: number;
  coupon_code: string | null;
  payment_method: string;
  tracking_code: string | null;
  notes: string | null;
  paid_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OrderItem {
  id: string;
  order_id: string;
  product_id: string | null;
  product_name: string;
  product_brand: string;
  volume_ml: number;
  image_url: string | null;
  unit_price: number;
  quantity: number;
  total: number;
}

export interface Payment {
  id: string;
  order_id: string;
  provider: string;
  provider_payment_id: string | null;
  method: string;
  status: PaymentStatus;
  amount: number;
  pix_qr_code: string | null;
  pix_qr_code_base64: string | null;
  ticket_url: string | null;
  expires_at: string | null;
  approved_at: string | null;
  created_at: string;
}

export interface HeroSettings {
  eyebrow: string;
  title: string;
  subtitle: string;
  cta_label: string;
  cta_href: string;
  image_url: string | null;
}

export interface PromoBannerSettings {
  enabled: boolean;
  eyebrow: string;
  title: string;
  text: string;
  cta_label: string;
  cta_href: string;
  image_url: string | null;
}

export interface SectionsSettings {
  bestsellers_title: string;
  bestsellers_subtitle: string;
  new_title: string;
  new_subtitle: string;
  featured_title: string;
  featured_subtitle: string;
  offers_title: string;
  offers_subtitle: string;
  categories_title: string;
}

export interface ContactSettings {
  store_name: string;
  whatsapp: string;
  instagram: string;
  email: string;
  phone: string;
  address: string;
  cnpj: string;
  business_hours: string;
}

export interface ShippingSettings {
  flat_fee: number;
  free_shipping_above: number;
  delivery_info: string;
}

export interface PoliciesSettings {
  entrega: string;
  trocas: string;
  privacidade: string;
}

export interface StoreSettings {
  hero: HeroSettings;
  promo_banner: PromoBannerSettings;
  sections: SectionsSettings;
  contact: ContactSettings;
  shipping: ShippingSettings;
  policies: PoliciesSettings;
}

export const ORDER_STATUS_LABEL: Record<OrderStatus, string> = {
  aguardando_pagamento: 'Aguardando pagamento',
  pagamento_aprovado: 'Pagamento aprovado',
  em_preparacao: 'Em preparação',
  enviado: 'Enviado',
  entregue: 'Entregue',
  cancelado: 'Cancelado',
};

export const PAYMENT_STATUS_LABEL: Record<PaymentStatus, string> = {
  pendente: 'Pix pendente',
  aprovado: 'Pix aprovado',
  recusado: 'Recusado',
  cancelado: 'Cancelado',
  expirado: 'Expirado',
  estornado: 'Estornado',
};

export const GENDER_LABEL: Record<Gender, string> = {
  masculino: 'Masculino',
  feminino: 'Feminino',
  unissex: 'Unissex',
};

// ---------------------------------------------------------------------
// Origem: format.ts
// ---------------------------------------------------------------------
const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
export const formatBRL = (v: number | string | null | undefined) => brl.format(Number(v ?? 0));

export const formatDate = (d: string | Date) =>
  new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' }).format(new Date(d));

export const formatDay = (d: string | Date) =>
  new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' }).format(new Date(d));

export const onlyDigits = (s: string) => s.replace(/\D/g, '');

export function slugify(s: string) {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** Converte reais em centavos inteiros (evita erros de ponto flutuante). */
export const toCents = (v: number | string) => Math.round(Number(v) * 100);
export const fromCents = (c: number) => Math.round(c) / 100;

export function isValidCPF(raw: string) {
  const cpf = onlyDigits(raw);
  if (cpf.length !== 11 || /^(\d)\1+$/.test(cpf)) return false;
  const calc = (len: number) => {
    let sum = 0;
    for (let i = 0; i < len; i++) sum += Number(cpf[i]) * (len + 1 - i);
    const r = (sum * 10) % 11;
    return r === 10 ? 0 : r;
  };
  return calc(9) === Number(cpf[9]) && calc(10) === Number(cpf[10]);
}

export function whatsappLink(number: string, text?: string) {
  const n = onlyDigits(number);
  if (!n) return null;
  const full = n.startsWith('55') ? n : `55${n}`;
  return `https://wa.me/${full}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

export function instagramLink(handle: string) {
  const h = handle.trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//, '').replace(/\/$/, '');
  return h ? `https://instagram.com/${h}` : null;
}

// ---------------------------------------------------------------------
// Origem: pricing.ts
// ---------------------------------------------------------------------
export const effectivePrice = (p: Pick<Product, 'price' | 'promo_price'>) =>
  p.promo_price != null && Number(p.promo_price) < Number(p.price) ? Number(p.promo_price) : Number(p.price);

export const discountPercent = (p: Pick<Product, 'price' | 'promo_price'>) =>
  p.promo_price != null && Number(p.promo_price) < Number(p.price)
    ? Math.round((1 - Number(p.promo_price) / Number(p.price)) * 100)
    : 0;

export type CouponCheck =
  | { ok: true; coupon: Coupon; discountCents: number }
  | { ok: false; error: string };

export function checkCoupon(coupon: Coupon | null, subtotalCents: number, now = new Date()): CouponCheck {
  if (!coupon || !coupon.active) return { ok: false, error: 'Cupom inválido.' };
  if (coupon.starts_at && new Date(coupon.starts_at) > now) return { ok: false, error: 'Este cupom ainda não está válido.' };
  if (coupon.expires_at && new Date(coupon.expires_at) < now) return { ok: false, error: 'Este cupom expirou.' };
  if (coupon.max_uses != null && coupon.used_count >= coupon.max_uses)
    return { ok: false, error: 'Este cupom atingiu o limite de utilizações.' };
  if (subtotalCents < toCents(coupon.min_order))
    return { ok: false, error: `Pedido mínimo para este cupom: R$ ${Number(coupon.min_order).toFixed(2).replace('.', ',')}.` };

  const raw =
    coupon.type === 'percentual'
      ? Math.round((subtotalCents * Number(coupon.value)) / 100)
      : toCents(coupon.value);
  return { ok: true, coupon, discountCents: Math.min(raw, subtotalCents) };
}

export function shippingCents(settings: ShippingSettings, subtotalAfterDiscountCents: number) {
  const free = toCents(settings.free_shipping_above || 0);
  if (free > 0 && subtotalAfterDiscountCents >= free) return 0;
  return toCents(settings.flat_fee || 0);
}


// ---------------------------------------------------------------------
// Origem: catalog.ts
// ---------------------------------------------------------------------
/** Filtros do catálogo (compartilhado entre servidor e interface). */
export interface CatalogFilters {
  q?: string;
  marca?: string[];
  categoria?: string;
  genero?: Gender;
  min?: number;
  max?: number;
  flag?: 'mais-vendidos' | 'lancamentos' | 'ofertas' | 'destaques';
  ordem?: 'relevancia' | 'menor-preco' | 'maior-preco' | 'novidades' | 'mais-vendidos';
  limit?: number;
}

type SP = Record<string, string | string[] | undefined>;
const arr = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const num = (v: string | undefined) => (v && !Number.isNaN(Number(v)) ? Number(v) : undefined);
const GENDERS: Gender[] = ['masculino', 'feminino', 'unissex'];
const FLAGS = ['mais-vendidos', 'lancamentos', 'ofertas', 'destaques'];
const ORDERS = ['relevancia', 'menor-preco', 'maior-preco', 'novidades', 'mais-vendidos'];

/** Converte a URL (?marca=…&genero=…) nos filtros validados do catálogo. */
export function parseCatalogFilters(sp: SP, preset: Partial<CatalogFilters> = {}): CatalogFilters {
  const genero = (preset.genero ?? one(sp.genero)) as Gender | undefined;
  const flag = preset.flag ?? one(sp.flag);
  const ordem = one(sp.ordem);
  return {
    q: one(sp.q)?.slice(0, 80) || undefined,
    marca: arr(sp.marca),
    categoria: one(sp.categoria) || undefined,
    genero: genero && GENDERS.includes(genero) ? genero : undefined,
    min: num(one(sp.min)),
    max: num(one(sp.max)),
    flag: flag && FLAGS.includes(flag) ? (flag as CatalogFilters['flag']) : undefined,
    ordem: ordem && ORDERS.includes(ordem) ? (ordem as CatalogFilters['ordem']) : 'relevancia',
  };
}

// ---------------------------------------------------------------------
// Origem: defaults.ts
// ---------------------------------------------------------------------
/** Valores usados apenas se a linha correspondente não existir no banco. */
export const DEFAULT_SETTINGS: StoreSettings = {
  hero: {
    eyebrow: 'Perfumaria de luxo',
    title: 'O luxo está na essência.',
    subtitle: 'Fragrâncias importadas, nacionais e árabes selecionadas para quem reconhece o extraordinário.',
    cta_label: 'Descobrir fragrâncias',
    cta_href: '/perfumes',
    image_url: null,
  },
  promo_banner: {
    enabled: true,
    eyebrow: 'Edição especial',
    title: 'A arte do oud',
    text: 'Conheça a seleção de perfumes árabes da LA LUZ.',
    cta_label: 'Explorar árabes',
    cta_href: '/perfumes?categoria=arabes',
    image_url: null,
  },
  sections: {
    bestsellers_title: 'Mais vendidos',
    bestsellers_subtitle: 'As fragrâncias preferidas de nossos clientes.',
    new_title: 'Lançamentos',
    new_subtitle: 'As novidades que acabaram de chegar.',
    featured_title: 'Seleção LA LUZ',
    featured_subtitle: 'Escolhidos a dedo pela nossa curadoria.',
    offers_title: 'Ofertas especiais',
    offers_subtitle: 'Alta perfumaria com condições exclusivas.',
    categories_title: 'Universos olfativos',
  },
  contact: {
    store_name: 'LA LUZ Perfumaria',
    whatsapp: '',
    instagram: '',
    email: '',
    phone: '',
    address: '',
    cnpj: '',
    business_hours: '',
  },
  shipping: { flat_fee: 0, free_shipping_above: 0, delivery_info: '' },
  policies: { entrega: '', trocas: '', privacidade: '' },
};
