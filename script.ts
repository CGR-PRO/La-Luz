'use client';
/**
 * =====================================================================
 * LA LUZ — script.ts  (lógica da loja pública · equivalente ao script.js)
 * =====================================================================
 * Toda a lógica que roda no navegador da loja pública fica aqui:
 *
 *   1. Carrinho (estado, persistência em localStorage, limites de estoque)
 *   2. Comunicação com o servidor/banco (validação do carrinho, cupons,
 *      checkout, status do pedido) — sempre via rotas /api do Next.js
 *   3. Cálculo dos valores (subtotal, desconto, frete, total)
 *   4. Pesquisa, filtros e ordenação do catálogo
 *   5. Checkout: máscaras, validação, CEP (ViaCEP) e envio
 *   6. Pix: QR Code, copia e cola, contagem regressiva, confirmação automática
 *   7. Comportamentos de interface (cabeçalho, gaveta, galeria)
 *
 * Os produtos são lidos do Supabase no servidor (src/lib/data.ts) para que
 * as páginas cheguem prontas para o Google (SEO). Preços, estoque, cupons e
 * pagamentos são SEMPRE recalculados/validados no servidor: este arquivo
 * nunca define preço nem confirma pagamento, e não contém nenhuma chave
 * secreta (service role e token do Mercado Pago ficam apenas no servidor).
 *
 * A marcação que usa estas funções está em ./index.tsx e o visual em ./style.css.
 */
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { usePathname, useRouter } from 'next/navigation';
import type { Product } from '@/lib/types';
import { effectivePrice } from '@/lib/pricing';
import { isValidCPF, onlyDigits } from '@/lib/format';

// =====================================================================
// 1. CARRINHO
// =====================================================================

export interface CartItem {
  productId: string;
  slug: string;
  name: string;
  brand: string;
  volumeMl: number;
  imageUrl: string | null;
  unitPrice: number; // apenas exibição; o servidor recalcula
  stock: number;
  quantity: number;
}

interface CartCtx {
  items: CartItem[];
  count: number;
  ready: boolean;
  coupon: string | null;
  add: (item: Omit<CartItem, 'quantity'>, qty?: number) => { ok: boolean; message?: string };
  setQty: (productId: string, qty: number) => void;
  remove: (productId: string) => void;
  clear: () => void;
  replace: (items: CartItem[]) => void;
  setCoupon: (code: string | null) => void;
  drawerOpen: boolean;
  setDrawerOpen: (v: boolean) => void;
}

const CartContext = createContext<CartCtx | null>(null);
const CART_KEY = 'laluz.cart.v1';
const COUPON_KEY = 'laluz.coupon.v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeStorage(key: string, v: unknown) {
  try {
    if (v == null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* armazenamento indisponível (modo privado) */
  }
}

/** Provedor do carrinho: persiste durante a navegação e entre abas. */
export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartItem[]>([]);
  const [coupon, setCouponState] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const itemsRef = useRef<CartItem[]>([]);
  itemsRef.current = items;

  useEffect(() => {
    setItems(readStorage<CartItem[]>(CART_KEY, []));
    setCouponState(readStorage<string | null>(COUPON_KEY, null));
    setReady(true);
    const onStorage = (e: StorageEvent) => {
      if (e.key === CART_KEY) setItems(readStorage<CartItem[]>(CART_KEY, []));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  useEffect(() => {
    if (ready) writeStorage(CART_KEY, items);
  }, [items, ready]);

  const add = useCallback<CartCtx['add']>((item, qty = 1) => {
    if (item.stock <= 0) return { ok: false, message: 'Produto esgotado.' };
    const prev = itemsRef.current;
    const existing = prev.find((i) => i.productId === item.productId);
    const current = existing?.quantity ?? 0;
    const next = Math.min(current + qty, item.stock, 99);
    if (next === current) {
      return { ok: false, message: `Você já tem todas as ${item.stock} unidade(s) disponíveis no carrinho.` };
    }
    const updated = existing
      ? prev.map((i) => (i.productId === item.productId ? { ...i, ...item, quantity: next } : i))
      : [...prev, { ...item, quantity: next }];
    itemsRef.current = updated;
    setItems(updated);
    setDrawerOpen(true);
    return next < current + qty ? { ok: true, message: `Adicionamos o máximo disponível (${item.stock}).` } : { ok: true };
  }, []);

  const setQty = useCallback((productId: string, qty: number) => {
    setItems((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, quantity: Math.max(1, Math.min(qty, i.stock || 1, 99)) } : i)),
    );
  }, []);
  const remove = useCallback((productId: string) => setItems((prev) => prev.filter((i) => i.productId !== productId)), []);
  const clear = useCallback(() => {
    setItems([]);
    setCouponState(null);
    writeStorage(COUPON_KEY, null);
  }, []);
  const replace = useCallback((next: CartItem[]) => setItems(next), []);
  const setCoupon = useCallback((code: string | null) => {
    setCouponState(code);
    writeStorage(COUPON_KEY, code);
  }, []);

  const value = useMemo<CartCtx>(
    () => ({
      items,
      count: items.reduce((s, i) => s + i.quantity, 0),
      ready,
      coupon,
      add,
      setQty,
      remove,
      clear,
      replace,
      setCoupon,
      drawerOpen,
      setDrawerOpen,
    }),
    [items, ready, coupon, add, setQty, remove, clear, replace, setCoupon, drawerOpen],
  );

  return createElement(CartContext.Provider, { value }, children);
}

export function useCart() {
  const c = useContext(CartContext);
  if (!c) throw new Error('useCart fora do CartProvider');
  return c;
}

export type CartProductInput = Pick<Product, 'id' | 'slug' | 'name' | 'brand' | 'volume_ml' | 'price' | 'promo_price' | 'stock'> & {
  image?: string | null;
};

/** Botão "adicionar ao carrinho": respeita o estoque e mostra avisos. */
export function useAddToCart(product: CartProductInput, quantity = 1) {
  const { add } = useCart();
  const [message, setMessage] = useState<string | null>(null);
  const soldOut = product.stock <= 0;

  const addToCart = () => {
    const r = add(
      {
        productId: product.id,
        slug: product.slug,
        name: product.name,
        brand: product.brand,
        volumeMl: product.volume_ml,
        imageUrl: product.image ?? null,
        unitPrice: effectivePrice(product),
        stock: product.stock,
      },
      quantity,
    );
    setMessage(r.message ?? null);
    if (r.message) setTimeout(() => setMessage(null), 3500);
  };

  return { addToCart, message, soldOut };
}

// =====================================================================
// 2 e 3. COMUNICAÇÃO COM O SERVIDOR + CÁLCULO DOS VALORES
// =====================================================================

export interface ServerCart {
  lines: {
    productId: string;
    slug: string;
    name: string;
    brand: string;
    volumeMl: number;
    imageUrl: string | null;
    unitPriceCents: number;
    originalPriceCents: number;
    quantity: number;
    requestedQuantity: number;
    stock: number;
    available: boolean;
    totalCents: number;
  }[];
  subtotalCents: number;
  issues: string[];
  shipping: { flatFeeCents: number; freeAboveCents: number; estimatedCents: number };
}

export interface CouponState {
  code: string;
  discountCents: number;
  type: string;
  value: number;
}

export interface Totals {
  subtotal: number;
  discount: number;
  shipping: number;
  total: number;
}

/** Valida o carrinho no servidor (preço e estoque reais do banco). */
async function apiValidateCart(items: CartItem[]): Promise<ServerCart> {
  const r = await fetch('/api/cart/validate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })) }),
  });
  return r.json();
}

/** Valida um cupom no servidor. */
async function apiValidateCoupon(code: string, subtotalCents: number) {
  const r = await fetch('/api/coupon', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, subtotalCents }),
  });
  return r.json() as Promise<
    { ok: true; code: string; type: string; value: number; discountCents: number } | { ok: false; error: string }
  >;
}

/** Cálculo dos valores exibidos (o servidor repete o mesmo cálculo no checkout). */
export function calculateTotals(data: ServerCart | null, coupon: CouponState | null): Totals {
  const subtotal = data?.subtotalCents ?? 0;
  const discount = Math.min(coupon?.discountCents ?? 0, subtotal);
  const afterDiscount = subtotal - discount;
  const shipping = data
    ? data.shipping.freeAboveCents > 0 && afterDiscount >= data.shipping.freeAboveCents
      ? 0
      : data.shipping.flatFeeCents
    : 0;
  return { subtotal, discount, shipping, total: afterDiscount + shipping };
}

/**
 * Sincroniza o carrinho local com o servidor: atualiza preços, remove itens
 * indisponíveis, limita quantidades ao estoque e (re)valida o cupom.
 */
export function useServerCart() {
  const { items, ready, replace, coupon, setCoupon } = useCart();
  const [data, setData] = useState<ServerCart | null>(null);
  const [loading, setLoading] = useState(true);
  const [couponState, setCouponState] = useState<CouponState | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  const key = items.map((i) => `${i.productId}:${i.quantity}`).join('|');

  useEffect(() => {
    if (!ready) return;
    if (!items.length) {
      setData({ lines: [], subtotalCents: 0, issues: [], shipping: { flatFeeCents: 0, freeAboveCents: 0, estimatedCents: 0 } });
      setLoading(false);
      return;
    }
    let cancel = false;
    setLoading(true);
    apiValidateCart(items)
      .then((d) => {
        if (cancel || !d.lines) return;
        setData(d);
        const next: CartItem[] = d.lines
          .filter((l) => l.available)
          .map((l) => ({
            productId: l.productId,
            slug: l.slug,
            name: l.name,
            brand: l.brand,
            volumeMl: l.volumeMl,
            imageUrl: l.imageUrl,
            unitPrice: l.unitPriceCents / 100,
            stock: l.stock,
            quantity: l.quantity,
          }));
        const nextKey = next.map((i) => `${i.productId}:${i.quantity}`).join('|');
        const changed =
          nextKey !== key ||
          next.some((n) => {
            const o = items.find((i) => i.productId === n.productId);
            return !o || o.unitPrice !== n.unitPrice || o.stock !== n.stock;
          });
        if (changed) replace(next);
      })
      .catch(() => undefined)
      .finally(() => !cancel && setLoading(false));
    return () => {
      cancel = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  async function applyCoupon(code: string, subtotalCents = data?.subtotalCents ?? 0, silent = false) {
    setCouponError(null);
    const r = await apiValidateCoupon(code, subtotalCents);
    if (r.ok) {
      setCouponState({ code: r.code, discountCents: r.discountCents, type: r.type, value: r.value });
      if (code !== coupon) setCoupon(r.code);
    } else {
      setCouponState(null);
      setCouponError(r.error);
      if (silent) setCoupon(null);
    }
  }

  // Revalida o cupom salvo quando o subtotal muda
  useEffect(() => {
    if (!coupon || !data) {
      setCouponState(null);
      return;
    }
    applyCoupon(coupon, data.subtotalCents, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coupon, data?.subtotalCents]);

  return {
    data,
    loading,
    coupon: couponState,
    couponError,
    applyCoupon: (code: string) => applyCoupon(code),
    removeCoupon: () => {
      setCoupon(null);
      setCouponState(null);
      setCouponError(null);
    },
    totals: calculateTotals(data, couponState),
  };
}

/** Campo de cupom (Enter ou botão aplicam o código). */
export function useCouponInput(onApply: (code: string) => void) {
  const [code, setCode] = useState('');
  const apply = () => {
    const c = code.trim().toUpperCase();
    if (c) onApply(c);
  };
  return {
    code,
    setCode,
    apply,
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        apply();
      }
    },
  };
}

// =====================================================================
// 4. PESQUISA, FILTROS E ORDENAÇÃO
// =====================================================================

export type SearchParams = Record<string, string | string[] | undefined>;
const asArray = (v: string | string[] | undefined) => (Array.isArray(v) ? v : v ? [v] : []);

/** Monta o link da página de catálogo trocando (ou removendo) um parâmetro. */
export function catalogHref(basePath: string, searchParams: SearchParams, key: string, value?: string) {
  const p = new URLSearchParams();
  Object.entries(searchParams).forEach(([k, v]) => k !== key && asArray(v).forEach((x) => p.append(k, x)));
  if (value) p.set(key, value);
  const qs = p.toString();
  return qs ? `${basePath}?${qs}` : basePath;
}

/** Pesquisa do cabeçalho → /perfumes?q=termo */
export function useSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/perfumes?q=${encodeURIComponent(term)}` : '/perfumes');
  };
  return { q, setQ, submit };
}

// =====================================================================
// 5. CHECKOUT
// =====================================================================

export const UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'];

export const maskCPF = (v: string) =>
  onlyDigits(v).slice(0, 11).replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d)/, '$1.$2').replace(/(\d{3})(\d{1,2})$/, '$1-$2');
export const maskPhone = (v: string) => {
  const d = onlyDigits(v).slice(0, 11);
  return d.length > 10
    ? d.replace(/(\d{2})(\d{5})(\d{0,4})/, '($1) $2-$3')
    : d.replace(/(\d{2})(\d{4})(\d{0,4})/, '($1) $2-$3').replace(/-$/, '');
};
export const maskCEP = (v: string) => onlyDigits(v).slice(0, 8).replace(/(\d{5})(\d)/, '$1-$2');

export type CheckoutFields = {
  name: string; email: string; phone: string; cpf: string;
  cep: string; street: string; number: string; complement: string; district: string; city: string; state: string;
};
const EMPTY: CheckoutFields = { name: '', email: '', phone: '', cpf: '', cep: '', street: '', number: '', complement: '', district: '', city: '', state: '' };

export function validateCheckout(f: CheckoutFields) {
  const e: Partial<Record<keyof CheckoutFields, string>> = {};
  if (f.name.trim().split(/\s+/).length < 2) e.name = 'Informe nome e sobrenome';
  if (!/^\S+@\S+\.\S+$/.test(f.email)) e.email = 'E-mail inválido';
  if (onlyDigits(f.phone).length < 10) e.phone = 'Telefone inválido';
  if (!isValidCPF(f.cpf)) e.cpf = 'CPF inválido';
  if (onlyDigits(f.cep).length !== 8) e.cep = 'CEP inválido';
  if (!f.street.trim()) e.street = 'Obrigatório';
  if (!f.number.trim()) e.number = 'Obrigatório';
  if (!f.city.trim()) e.city = 'Obrigatório';
  if (!UFS.includes(f.state)) e.state = 'Selecione';
  return e;
}

/** Busca o endereço pelo CEP (ViaCEP, chamado direto do navegador). */
async function lookupCep(cep: string) {
  const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`).then((x) => x.json());
  return r?.erro ? null : (r as { logradouro: string; bairro: string; localidade: string; uf: string });
}

/**
 * Estado completo do checkout. Ao enviar, chama /api/checkout, que valida
 * tudo de novo no servidor, cria o pedido e gera o Pix real no Mercado Pago.
 */
export function useCheckout() {
  const router = useRouter();
  const { items, ready, clear } = useCart();
  const cart = useServerCart();
  const [fields, setFields] = useState<CheckoutFields>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<keyof CheckoutFields, string>>>({});
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [cepLoading, setCepLoading] = useState(false);

  async function fillAddress(cep: string) {
    setCepLoading(true);
    try {
      const r = await lookupCep(cep);
      if (r) {
        setFields((s) => ({ ...s, street: r.logradouro || s.street, district: r.bairro || s.district, city: r.localidade || s.city, state: r.uf || s.state }));
        setErrors((e) => ({ ...e, cep: undefined }));
      } else setErrors((e) => ({ ...e, cep: 'CEP não encontrado' }));
    } catch {
      /* preenchimento manual */
    } finally {
      setCepLoading(false);
    }
  }

  const onChange = (k: keyof CheckoutFields) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    let v = e.target.value;
    if (k === 'cpf') v = maskCPF(v);
    if (k === 'phone') v = maskPhone(v);
    if (k === 'cep') v = maskCEP(v);
    setFields((s) => ({ ...s, [k]: v }));
    if (k === 'cep' && onlyDigits(v).length === 8) fillAddress(onlyDigits(v));
  };

  async function submit(ev: React.FormEvent) {
    ev.preventDefault();
    setServerError(null);
    const e = validateCheckout(fields);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSubmitting(true);
    try {
      const f = fields;
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
          couponCode: cart.coupon?.code ?? null,
          customer: { name: f.name, email: f.email, phone: f.phone, cpf: f.cpf },
          address: { cep: f.cep, street: f.street, number: f.number, complement: f.complement, district: f.district, city: f.city, state: f.state },
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setServerError(json.error || 'Não foi possível finalizar.');
        if (json.field) {
          const field = String(json.field).split('.').pop() as keyof CheckoutFields;
          setErrors((er) => ({ ...er, [field]: json.error }));
        }
        if (json.refresh) router.refresh();
        return;
      }
      clear();
      router.push(`/pedido/${json.orderId}?t=${json.token}`);
    } catch {
      setServerError('Falha de conexão. Tente novamente.');
    } finally {
      setSubmitting(false);
    }
  }

  return { ready, items, cart, fields, errors, onChange, submit, submitting, serverError, cepLoading };
}

// =====================================================================
// 6. PIX
// =====================================================================

/**
 * Página do pedido aguardando Pix: consulta o status a cada 6 s (o servidor,
 * por sua vez, confere no gateway) e recarrega quando o pagamento é aprovado.
 */
export function usePixPayment(orderId: string, token: string, qrCode: string, expiresAt: string | null) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState<number | null>(null);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      try {
        const r = await fetch(`/api/orders/${orderId}/status?t=${token}`, { cache: 'no-store' }).then((x) => x.json());
        if (!stop && r.status && r.status !== 'aguardando_pagamento') router.refresh();
      } catch {
        /* tenta novamente no próximo ciclo */
      }
    };
    const id = setInterval(tick, 6000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [orderId, token, router]);

  useEffect(() => {
    if (!expiresAt) return;
    const end = new Date(expiresAt).getTime();
    const upd = () => setSecondsLeft(Math.max(0, Math.floor((end - Date.now()) / 1000)));
    upd();
    const id = setInterval(upd, 1000);
    return () => clearInterval(id);
  }, [expiresAt]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(qrCode);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = qrCode;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const countdown =
    secondsLeft == null
      ? null
      : secondsLeft > 0
        ? `Expira em ${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`
        : 'Código expirado';

  return { copy, copied, countdown, urgent: secondsLeft != null && secondsLeft < 120 };
}

// =====================================================================
// 7. COMPORTAMENTOS DE INTERFACE
// =====================================================================

/** Cabeçalho: fundo ao rolar, menu móvel e busca (fecham ao trocar de página). */
export function useHeader() {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  const isActive = (href: string) => (href === '/' ? pathname === '/' : pathname.startsWith(href));
  return { scrolled, menuOpen, setMenuOpen, searchOpen, setSearchOpen, isActive };
}

/** Gaveta do carrinho: fecha com Esc e trava a rolagem da página quando aberta. */
export function useCartDrawer() {
  const cart = useCart();
  const { drawerOpen, setDrawerOpen } = cart;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setDrawerOpen]);
  useEffect(() => {
    document.body.style.overflow = drawerOpen ? 'hidden' : '';
    return () => {
      document.body.style.overflow = '';
    };
  }, [drawerOpen]);
  return { ...cart, subtotal: cart.items.reduce((s, i) => s + i.unitPrice * i.quantity, 0) };
}

/** Abre/fecha simples (filtros no celular). */
export function useToggle(initial = false) {
  const [open, setOpen] = useState(initial);
  return { open, show: () => setOpen(true), hide: () => setOpen(false), toggle: () => setOpen((v) => !v) };
}

/** Galeria de imagens do produto. */
export function useGallery(total: number) {
  const [index, setIndex] = useState(0);
  return { index: Math.min(index, Math.max(0, total - 1)), select: setIndex };
}

/** Pré-visualizações de quantidade na página do produto. */
export function useQuantity(max: number) {
  const [qty, setQty] = useState(1);
  return { qty, setQty: (v: number) => setQty(Math.max(1, Math.min(v, Math.max(1, max)))) };
}
