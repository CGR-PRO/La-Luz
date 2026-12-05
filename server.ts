import 'server-only';
/**
 * =====================================================================
 * LA LUZ — server.ts  (lógica de servidor e integrações)
 * =====================================================================
 * Roda SOMENTE no servidor ('server-only' impede o uso no navegador).
 * Contém: clientes Supabase (sessão, anônimo, service role), leitura da
 * vitrine, validação do carrinho, integração Pix Mercado Pago, sincronização
 * de pagamentos/pedidos, upload de imagens e verificação de administrador.
 * Conteúdo consolidado sem alterações de regra a partir de src/lib/*.
 */
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { createClient as createSb } from '@supabase/supabase-js';
import crypto from 'node:crypto';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import { DEFAULT_SETTINGS, effectivePrice, toCents } from './shared';
import type { CatalogFilters, Category, Product, StoreSettings } from './shared';
import { redirect } from 'next/navigation';

// ---------------------------------------------------------------------
// Origem: supabase/server.ts
// ---------------------------------------------------------------------
/** Cliente com a sessão do usuário (respeita RLS). */
export function createClient() {
  const cookieStore = cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Chamado a partir de um Server Component: o middleware cuida da renovação.
          }
        },
      },
    },
  );
}

// ---------------------------------------------------------------------
// Origem: supabase/admin.ts
// ---------------------------------------------------------------------
/**
 * Cliente com service role — IGNORA RLS.
 * Use somente em rotas de servidor que fazem a própria validação
 * (checkout, webhook, página do pedido com token).
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY não configurada');
  return createSb(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// ---------------------------------------------------------------------
// Origem: supabase/public.ts
// ---------------------------------------------------------------------
/** Cliente anônimo para leituras públicas da vitrine (respeita RLS). */
export function createPublicClient() {
  return createSb(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  });
}

// ---------------------------------------------------------------------
// Origem: data.ts
// ---------------------------------------------------------------------
export const PRODUCT_SELECT =
  '*, category:categories(id, name, slug), images:product_images(id, product_id, url, storage_path, alt, position)';

function sortImages(p: Product): Product {
  return { ...p, images: (p.images ?? []).slice().sort((a, b) => a.position - b.position) };
}

export async function getSettings(): Promise<StoreSettings> {
  const sb = createPublicClient();
  const { data } = await sb.from('store_settings').select('key, value');
  const out: StoreSettings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  for (const row of data ?? []) {
    const k = row.key as keyof StoreSettings;
    if (k in out) (out as any)[k] = { ...(out as any)[k], ...(row.value as object) };
  }
  return out;
}

export async function getCategories(): Promise<Category[]> {
  const sb = createPublicClient();
  const { data } = await sb.from('categories').select('*').eq('active', true).order('position');
  return (data ?? []) as Category[];
}

export type { CatalogFilters };

export async function getProducts(f: CatalogFilters = {}): Promise<Product[]> {
  const sb = createPublicClient();
  let query = sb.from('products').select(PRODUCT_SELECT).eq('active', true);

  if (f.q) {
    const term = f.q.replace(/[%,()]/g, ' ').trim();
    if (term) query = query.or(`name.ilike.%${term}%,brand.ilike.%${term}%,olfactory_family.ilike.%${term}%`);
  }
  if (f.marca?.length) query = query.in('brand', f.marca);
  if (f.genero) query = query.eq('gender', f.genero);
  if (f.categoria) {
    const { data: cat } = await sb.from('categories').select('id').eq('slug', f.categoria).maybeSingle();
    if (!cat) return [];
    query = query.eq('category_id', cat.id);
  }
  if (f.flag === 'mais-vendidos') query = query.eq('is_bestseller', true);
  if (f.flag === 'lancamentos') query = query.eq('is_new', true);
  if (f.flag === 'destaques') query = query.eq('is_featured', true);
  if (f.flag === 'ofertas') query = query.not('promo_price', 'is', null);

  switch (f.ordem) {
    case 'novidades':
      query = query.order('created_at', { ascending: false });
      break;
    case 'mais-vendidos':
      query = query.order('sold_count', { ascending: false });
      break;
    default:
      query = query.order('is_featured', { ascending: false }).order('created_at', { ascending: false });
  }

  const { data, error } = await query.limit(f.limit ?? 500);
  if (error) {
    console.error('getProducts', error);
    return [];
  }

  let list = (data as Product[]).map(sortImages);

  // Faixa de preço sobre o preço efetivo (com promoção), feita aqui para considerar promo_price
  const eff = (p: Product) => (p.promo_price != null ? Number(p.promo_price) : Number(p.price));
  if (f.min != null) list = list.filter((p) => eff(p) >= f.min!);
  if (f.max != null) list = list.filter((p) => eff(p) <= f.max!);
  if (f.ordem === 'menor-preco') list.sort((a, b) => eff(a) - eff(b));
  if (f.ordem === 'maior-preco') list.sort((a, b) => eff(b) - eff(a));

  return list;
}

export async function getBrands(): Promise<string[]> {
  const sb = createPublicClient();
  const { data } = await sb.from('products').select('brand').eq('active', true);
  return Array.from(new Set((data ?? []).map((r) => r.brand as string))).sort((a, b) => a.localeCompare(b, 'pt-BR'));
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  const sb = createPublicClient();
  const { data } = await sb.from('products').select(PRODUCT_SELECT).eq('slug', slug).eq('active', true).maybeSingle();
  return data ? sortImages(data as Product) : null;
}

export async function getRelated(p: Product, limit = 4): Promise<Product[]> {
  const sb = createPublicClient();
  let query = sb.from('products').select(PRODUCT_SELECT).eq('active', true).neq('id', p.id);
  if (p.category_id) query = query.or(`category_id.eq.${p.category_id},gender.eq.${p.gender}`);
  else query = query.eq('gender', p.gender);
  const { data } = await query.order('sold_count', { ascending: false }).limit(limit);
  return ((data ?? []) as Product[]).map(sortImages);
}

// ---------------------------------------------------------------------
// Origem: cart-server.ts
// ---------------------------------------------------------------------
export interface CartLineInput {
  productId: string;
  quantity: number;
}

export interface ValidatedLine {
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
}

/**
 * Recalcula o carrinho no servidor com preços e estoque reais do banco.
 * O navegador nunca define preço.
 */
export async function validateCart(lines: CartLineInput[]) {
  const ids = Array.from(new Set(lines.map((l) => l.productId))).slice(0, 50);
  if (!ids.length) return { lines: [] as ValidatedLine[], subtotalCents: 0, issues: [] as string[] };

  const sb = createAdminClient();
  const { data } = await sb
    .from('products')
    .select('id, slug, name, brand, volume_ml, price, promo_price, stock, active, images:product_images(url, position)')
    .in('id', ids);

  const map = new Map((data ?? []).map((p) => [p.id as string, p]));
  const issues: string[] = [];
  const out: ValidatedLine[] = [];

  for (const l of lines) {
    const p = map.get(l.productId) as (Product & { images: { url: string; position: number }[] }) | undefined;
    if (!p || !p.active) {
      issues.push('Um item do seu carrinho não está mais disponível e foi removido.');
      continue;
    }
    const requested = Math.max(1, Math.min(99, Math.floor(l.quantity)));
    const qty = Math.min(requested, p.stock);
    if (p.stock <= 0) issues.push(`${p.name} está esgotado no momento.`);
    else if (qty < requested) issues.push(`${p.name}: restam apenas ${p.stock} unidade(s) em estoque.`);
    const unit = toCents(effectivePrice(p));
    const img = (p.images ?? []).slice().sort((a, b) => a.position - b.position)[0]?.url ?? null;
    out.push({
      productId: p.id,
      slug: p.slug,
      name: p.name,
      brand: p.brand,
      volumeMl: p.volume_ml,
      imageUrl: img,
      unitPriceCents: unit,
      originalPriceCents: toCents(p.price),
      quantity: qty,
      requestedQuantity: requested,
      stock: p.stock,
      available: p.stock > 0,
      totalCents: unit * qty,
    });
  }

  const subtotalCents = out.reduce((s, l) => s + l.totalCents, 0);
  return { lines: out, subtotalCents, issues };
}

// ---------------------------------------------------------------------
// Origem: payments/mercadopago.ts
// ---------------------------------------------------------------------
/**
 * Integração Pix — Mercado Pago (API de Pagamentos v1).
 * Documentação: https://www.mercadopago.com.br/developers/pt/docs/checkout-api/integration-configuration/integrate-pix
 *
 * Toda a comunicação acontece no servidor. O Access Token nunca chega ao navegador.
 */

const API = 'https://api.mercadopago.com';

function token() {
  const t = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!t) throw new Error('MERCADOPAGO_ACCESS_TOKEN não configurado');
  return t;
}

export interface CreatePixInput {
  orderId: string;
  orderNumber: number;
  amount: number; // em reais
  description: string;
  payer: { email: string; firstName: string; lastName: string; cpf?: string | null };
  expiresAt: Date;
  notificationUrl: string;
}

export interface PixPayment {
  id: string;
  status: string; // pending | approved | rejected | cancelled | refunded | ...
  qrCode: string;
  qrCodeBase64: string;
  ticketUrl: string | null;
  expiresAt: string | null;
  raw: unknown;
}

export async function createPixPayment(input: CreatePixInput): Promise<PixPayment> {
  const body: Record<string, unknown> = {
    transaction_amount: Number(input.amount.toFixed(2)),
    description: input.description,
    payment_method_id: 'pix',
    external_reference: input.orderId,
    notification_url: input.notificationUrl,
    date_of_expiration: toMpDate(input.expiresAt),
    statement_descriptor: 'LA LUZ',
    payer: {
      email: input.payer.email,
      first_name: input.payer.firstName,
      last_name: input.payer.lastName,
      ...(input.payer.cpf ? { identification: { type: 'CPF', number: input.payer.cpf } } : {}),
    },
    metadata: { order_id: input.orderId, order_number: input.orderNumber },
  };

  const res = await fetch(`${API}/v1/payments`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token()}`,
      'Content-Type': 'application/json',
      // Garante que um reenvio da mesma requisição não gere dois pagamentos
      'X-Idempotency-Key': `order-${input.orderId}`,
    },
    body: JSON.stringify(body),
    cache: 'no-store',
  });

  const json = await res.json();
  if (!res.ok) {
    console.error('Mercado Pago: erro ao criar Pix', res.status, json);
    throw new Error(json?.message || 'Falha ao gerar o Pix');
  }

  const td = json?.point_of_interaction?.transaction_data ?? {};
  if (!td.qr_code) throw new Error('Gateway não retornou o código Pix');

  return {
    id: String(json.id),
    status: json.status,
    qrCode: td.qr_code,
    qrCodeBase64: td.qr_code_base64,
    ticketUrl: td.ticket_url ?? null,
    expiresAt: json.date_of_expiration ?? null,
    raw: json,
  };
}

/** Consulta o pagamento diretamente no gateway — fonte da verdade. */
export async function getPayment(paymentId: string) {
  const res = await fetch(`${API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Bearer ${token()}` },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Mercado Pago: pagamento ${paymentId} não encontrado (${res.status})`);
  return (await res.json()) as {
    id: number;
    status: string;
    status_detail: string;
    transaction_amount: number;
    external_reference: string | null;
    payment_method_id: string;
    date_approved: string | null;
    [k: string]: unknown;
  };
}

/**
 * Valida a assinatura do webhook (cabeçalho x-signature).
 * Manifesto: id:[data.id];request-id:[x-request-id];ts:[ts];
 */
export function verifyWebhookSignature(params: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
}): boolean {
  const secret = process.env.MERCADOPAGO_WEBHOOK_SECRET;
  if (!secret || !params.xSignature) return false;

  const parts = Object.fromEntries(
    params.xSignature.split(',').map((p) => {
      const [k, ...v] = p.trim().split('=');
      return [k, v.join('=')];
    }),
  ) as Record<string, string>;
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) return false;

  // Obs.: mesmo com assinatura válida, o status nunca é aceito do corpo da
  // notificação — o pagamento é sempre reconsultado na API (getPayment).
  let manifest = '';
  if (params.dataId) manifest += `id:${params.dataId.toLowerCase()};`;
  if (params.xRequestId) manifest += `request-id:${params.xRequestId};`;
  manifest += `ts:${ts};`;

  const expected = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  const a = Buffer.from(expected, 'hex');
  const b = Buffer.from(v1, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/** Mercado Pago espera ISO 8601 com milissegundos e fuso: 2026-01-01T12:00:00.000-03:00 */
function toMpDate(d: Date) {
  const offsetMin = -3 * 60; // America/Sao_Paulo (sem horário de verão desde 2019)
  const local = new Date(d.getTime() + offsetMin * 60000);
  return local.toISOString().replace('Z', '-03:00');
}

export function mapMpStatus(s: string): 'pendente' | 'aprovado' | 'recusado' | 'cancelado' | 'expirado' | 'estornado' {
  switch (s) {
    case 'approved':
      return 'aprovado';
    case 'rejected':
      return 'recusado';
    case 'cancelled':
      return 'cancelado';
    case 'refunded':
    case 'charged_back':
      return 'estornado';
    default:
      return 'pendente';
  }
}

/** Cancela um Pix pendente no gateway (impede pagamento após cancelamento do pedido). */
export async function cancelPixPayment(paymentId: string) {
  const res = await fetch(`${API}/v1/payments/${encodeURIComponent(paymentId)}`, {
    method: 'PUT',
    headers: { Authorization: `Bearer ${token()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ status: 'cancelled' }),
    cache: 'no-store',
  });
  if (!res.ok) console.error('Mercado Pago: falha ao cancelar Pix', paymentId, res.status, await res.text());
  return res.ok;
}

// ---------------------------------------------------------------------
// Origem: orders.ts
// ---------------------------------------------------------------------
/**
 * Sincroniza um pagamento com o gateway e, se aprovado, confirma o pedido.
 * O status é SEMPRE obtido da API do Mercado Pago (nunca do corpo do webhook).
 */
export async function syncPaymentFromGateway(providerPaymentId: string) {
  const sb = createAdminClient();
  const mp = await getPayment(providerPaymentId);

  const { data: payment } = await sb
    .from('payments')
    .select('id, order_id, amount, status')
    .eq('provider_payment_id', String(mp.id))
    .maybeSingle();

  if (!payment) return { ok: false as const, reason: 'payment_not_found' };

  // Proteções: referência e valor precisam bater com o pedido
  if (mp.external_reference && mp.external_reference !== payment.order_id) {
    return { ok: false as const, reason: 'reference_mismatch' };
  }
  if (toCents(mp.transaction_amount) !== toCents(payment.amount)) {
    return { ok: false as const, reason: 'amount_mismatch' };
  }

  const status = mapMpStatus(mp.status);

  if (status === 'aprovado') {
    const { data: changed, error } = await sb.rpc('confirm_order_payment', {
      p_order_id: payment.order_id,
      p_provider_payment_id: String(mp.id),
      p_raw: mp as unknown as Record<string, unknown>,
    });
    if (error) throw error;
    if (changed) {
      revalidatePath('/', 'layout');
    }
    return { ok: true as const, status, changed: Boolean(changed) };
  }

  if (status !== payment.status) {
    await sb.from('payments').update({ status, raw: mp }).eq('id', payment.id);
    if (status === 'cancelado' || status === 'recusado') {
      const { data: order } = await sb.from('orders').select('status, paid_at').eq('id', payment.order_id).single();
      if (order && !order.paid_at && order.status === 'aguardando_pagamento') {
        await sb.rpc('cancel_order', { p_order_id: payment.order_id, p_note: `Pagamento ${status} no gateway` });
      }
    }
  }
  return { ok: true as const, status, changed: false };
}

/** Cancela pedidos cujo Pix expirou sem pagamento. */
export async function expireStaleOrders() {
  const sb = createAdminClient();
  const { data } = await sb
    .from('payments')
    .select('id, order_id, provider_payment_id, expires_at, orders!inner(status, paid_at)')
    .eq('status', 'pendente')
    .lt('expires_at', new Date().toISOString())
    .limit(100);

  let expired = 0;
  for (const p of data ?? []) {
    // Última verificação no gateway antes de expirar (evita cancelar algo pago no limite)
    if (p.provider_payment_id) {
      try {
        const r = await syncPaymentFromGateway(p.provider_payment_id);
        if (r.ok && r.status === 'aprovado') continue;
      } catch (e) {
        console.error('expire: falha ao consultar gateway', e);
        continue;
      }
    }
    const order = (p as any).orders;
    if (order?.paid_at) continue;
    await sb.from('payments').update({ status: 'expirado' }).eq('id', p.id);
    await sb.rpc('cancel_order', { p_order_id: p.order_id, p_note: 'Pix expirado sem pagamento' });
    expired++;
  }
  return expired;
}

// ---------------------------------------------------------------------
// Origem: upload.ts
// ---------------------------------------------------------------------
const ALLOWED = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'];

export function validImageFiles(files: FormDataEntryValue[]) {
  return files.filter((f): f is File => f instanceof File && f.size > 0);
}

export async function uploadImage(sb: SupabaseClient, bucket: 'products' | 'site', folder: string, file: File) {
  if (!ALLOWED.includes(file.type)) throw new Error(`Formato não suportado: ${file.name}. Use JPG, PNG, WEBP ou AVIF.`);
  const max = (bucket === 'site' ? 8 : 5) * 1024 * 1024;
  if (file.size > max) throw new Error(`Arquivo muito grande: ${file.name} (máx. ${max / 1024 / 1024} MB).`);
  const ext = file.name.split('.').pop()?.toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await sb.storage.from(bucket).upload(path, file, { contentType: file.type, cacheControl: '31536000', upsert: false });
  if (error) throw new Error(`Falha no upload de ${file.name}: ${error.message}`);
  const { data } = sb.storage.from(bucket).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

// ---------------------------------------------------------------------
// Origem: admin-auth.ts
// ---------------------------------------------------------------------
/** Garante sessão de administrador. Usar em todo layout/página/ação do painel. */
export async function requireAdmin() {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) redirect('/admin/login');
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (!isAdmin) redirect('/admin/login?erro=sem-permissao');
  return { sb, user };
}

/** Versão para Server Actions: lança erro em vez de redirecionar. */
export async function assertAdmin() {
  const sb = createClient();
  const { data: { user } } = await sb.auth.getUser();
  if (!user) throw new Error('Sessão expirada. Faça login novamente.');
  const { data: isAdmin } = await sb.rpc('is_admin');
  if (!isAdmin) throw new Error('Sem permissão.');
  return { sb, user };
}
