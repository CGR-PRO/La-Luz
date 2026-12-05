'use server';
/**
 * =====================================================================
 * LA LUZ — admin.ts  (lógica do painel administrativo · equivalente ao admin.js)
 * =====================================================================
 * Toda a lógica do painel roda no SERVIDOR (Server Actions do Next.js),
 * com a sessão do administrador e respeitando as políticas RLS do Supabase:
 *
 *   1. Autenticação (login, logout, verificação de administrador)
 *   2. Carregamento de dados de cada tela
 *   3. Produtos: cadastro, edição, exclusão, preços, marcações
 *   4. Fotografias: upload, substituição, ordem, exclusão (Supabase Storage)
 *   5. Estoque: entradas, saídas e ajustes com registro de movimentação
 *   6. Pedidos: status, rastreio, cancelamento, reconsulta ao gateway
 *   7. Cupons
 *   8. Configurações da loja e categorias
 *
 * Segurança: cada função exportada aqui vira um endpoint chamável pelo
 * navegador; por isso TODAS começam verificando se o usuário é
 * administrador (requireAdmin/assertAdmin). O banco repete a verificação
 * via RLS e is_admin(), então nada é liberado só pelo código.
 *
 * Marcação do painel: ./admin.tsx · Visual: ./admin.css
 */
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { assertAdmin, cancelPixPayment, createClient, requireAdmin, syncPaymentFromGateway, uploadImage, validImageFiles } from '@/server';
import { ORDER_STATUS_LABEL, slugify } from '@/shared';
import type { Category, Coupon, Order, OrderItem, OrderStatus, Payment, Product } from '@/shared';

export type FormState = { ok?: boolean; error?: string; message?: string } | null;
type Sb = Awaited<ReturnType<typeof assertAdmin>>['sb'];

/** Remove caracteres que quebrariam o filtro `or` do PostgREST. */
const cleanTerm = (s?: string) => (s ?? '').replace(/[%,()]/g, ' ').trim();

/** Atualiza a loja pública após qualquer alteração. */
function revalidateStore(slug?: string) {
  revalidatePath('/', 'layout');
  if (slug) revalidatePath(`/produto/${slug}`);
}

// =====================================================================
// 1. AUTENTICAÇÃO
// =====================================================================

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim();
  const password = String(fd.get('password') ?? '');
  const next = String(fd.get('next') ?? '');
  if (!email || !password) return { error: 'Informe e-mail e senha.' };

  const sb = createClient();
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return { error: 'E-mail ou senha incorretos.' };

  const { data: ok } = await sb.rpc('is_admin');
  if (!ok) {
    await sb.auth.signOut();
    return { error: 'Esta conta não possui acesso ao painel.' };
  }
  redirect(next.startsWith('/admin') && !next.startsWith('/admin/login') ? next : '/admin');
}

export async function signOut() {
  const sb = createClient();
  await sb.auth.signOut();
  redirect('/admin/login');
}

/** Dados do menu lateral (e-mail, contadores de pendências). */
export async function loadShell() {
  const { sb, user } = await requireAdmin();
  const [{ count: pending }, { data: low }] = await Promise.all([
    sb.from('orders').select('id', { count: 'exact', head: true }).in('status', ['pagamento_aprovado', 'em_preparacao']),
    sb.from('products').select('id, stock, low_stock_threshold').eq('active', true),
  ]);
  return {
    email: user.email ?? '',
    pending: pending ?? 0,
    lowStock: (low ?? []).filter((p) => p.stock <= p.low_stock_threshold).length,
  };
}

// =====================================================================
// 2. CARREGAMENTO DE DADOS
// =====================================================================

export async function loadDashboard(days: number) {
  const { sb } = await requireAdmin();
  const d = [7, 30, 90].includes(days) ? days : 30;
  const [{ data: m }, { data: series }, { data: recent }, { data: moves }, { data: lowList }] = await Promise.all([
    sb.rpc('dashboard_metrics'),
    sb.rpc('sales_by_day', { p_days: d }),
    sb.from('orders').select('id, number, customer_name, total, status, created_at').order('created_at', { ascending: false }).limit(8),
    sb.from('inventory_movements').select('id, delta, reason, note, created_at, product:products(name)').order('created_at', { ascending: false }).limit(8),
    sb.from('products').select('id, name, brand, stock, low_stock_threshold').eq('active', true).order('stock').limit(50),
  ]);
  return {
    days: d,
    metrics: (m ?? {}) as Record<string, number>,
    series: (series ?? []) as { day: string; revenue: number; orders: number }[],
    recent: (recent ?? []) as Pick<Order, 'id' | 'number' | 'customer_name' | 'total' | 'status' | 'created_at'>[],
    moves: (moves ?? []) as unknown as { id: string; delta: number; reason: string; note: string | null; created_at: string; product: { name: string } | null }[],
    low: (lowList ?? []).filter((p) => p.stock <= p.low_stock_threshold).slice(0, 6) as { id: string; name: string; brand: string; stock: number }[],
  };
}

export type ProductRow = Product & { images: { url: string; position: number }[] };

export async function loadProducts(params: { q?: string; status?: string }) {
  const { sb } = await requireAdmin();
  let q = sb.from('products').select('*, category:categories(id, name, slug), images:product_images(url, position)').order('created_at', { ascending: false });
  const t = cleanTerm(params.q);
  if (t) q = q.or(`name.ilike.%${t}%,brand.ilike.%${t}%`);
  if (params.status === 'ativos') q = q.eq('active', true);
  if (params.status === 'inativos') q = q.eq('active', false);
  const { data } = await q;
  return (data ?? []) as ProductRow[];
}

export async function loadCategories() {
  const { sb } = await requireAdmin();
  const { data } = await sb.from('categories').select('*').order('position');
  return (data ?? []) as Category[];
}

export async function loadProduct(id: string) {
  const { sb } = await requireAdmin();
  const { data } = await sb.from('products').select('*, images:product_images(*)').eq('id', id).maybeSingle();
  if (!data) return null;
  const p = data as Product;
  return { ...p, images: (p.images ?? []).slice().sort((a, b) => a.position - b.position) };
}

const ORDERS_PAGE = 30;
export type OrderRow = Pick<Order, 'id' | 'number' | 'customer_name' | 'customer_email' | 'total' | 'status' | 'payment_method' | 'created_at'> & {
  payments: { status: Payment['status'] }[];
};

export async function loadOrders(params: { status?: string; q?: string; p?: string }) {
  const { sb } = await requireAdmin();
  const page = Math.max(1, Number(params.p) || 1);
  let q = sb
    .from('orders')
    .select('id, number, customer_name, customer_email, total, status, payment_method, created_at, payments(status)', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * ORDERS_PAGE, page * ORDERS_PAGE - 1);
  if (params.status === 'pendentes') q = q.in('status', ['aguardando_pagamento', 'pagamento_aprovado', 'em_preparacao']);
  else if (params.status && params.status in ORDER_STATUS_LABEL) q = q.eq('status', params.status);
  const t = cleanTerm(params.q);
  if (/^\d+$/.test(t)) q = q.eq('number', Number(t));
  else if (t) q = q.or(`customer_name.ilike.%${t}%,customer_email.ilike.%${t}%`);
  const { data, count } = await q;
  return { orders: (data ?? []) as OrderRow[], count: count ?? 0, page, pages: Math.max(1, Math.ceil((count ?? 0) / ORDERS_PAGE)) };
}

export type OrderDetail = Order & {
  items: OrderItem[];
  payments: Payment[];
  history: { id: string; status: OrderStatus; note: string | null; created_at: string }[];
};

export async function loadOrder(id: string) {
  const { sb } = await requireAdmin();
  const { data } = await sb
    .from('orders')
    .select('*, items:order_items(*), payments(*), history:order_status_history(*)')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const o = data as OrderDetail;
  return { ...o, history: o.history.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)) };
}

export type StockProduct = { id: string; name: string; brand: string; volume_ml: number; stock: number; low_stock_threshold: number; active: boolean };
export type StockMove = { id: string; delta: number; stock_after: number; reason: string; note: string | null; created_at: string; order_id: string | null; product: { id: string; name: string } | null };

export async function loadStock(params: { filtro?: string; produto?: string; q?: string }) {
  const { sb } = await requireAdmin();
  let pq = sb.from('products').select('id, name, brand, volume_ml, stock, low_stock_threshold, active').order('stock');
  const t = cleanTerm(params.q);
  if (t) pq = pq.or(`name.ilike.%${t}%,brand.ilike.%${t}%`);
  let mq = sb.from('inventory_movements').select('id, delta, stock_after, reason, note, created_at, order_id, product:products(id, name)').order('created_at', { ascending: false }).limit(60);
  if (params.produto) mq = mq.eq('product_id', params.produto);
  const [{ data: products }, { data: moves }] = await Promise.all([pq, mq]);
  const all = (products ?? []) as StockProduct[];
  let list = all;
  if (params.filtro === 'baixo') list = list.filter((p) => p.stock <= p.low_stock_threshold);
  if (params.produto) list = list.filter((p) => p.id === params.produto);
  return {
    products: list,
    moves: (moves ?? []) as unknown as StockMove[],
    lowCount: all.filter((p) => p.active && p.stock <= p.low_stock_threshold).length,
  };
}

export async function loadCoupons() {
  const { sb } = await requireAdmin();
  const { data } = await sb.from('coupons').select('*').order('created_at', { ascending: false });
  return (data ?? []) as Coupon[];
}

export type CustomerRow = { id: string; name: string; email: string; phone: string | null; created_at: string; orders: { total: number; paid_at: string | null; status: OrderStatus }[] };

export async function loadCustomers(params: { q?: string }) {
  const { sb } = await requireAdmin();
  let q = sb.from('customers').select('id, name, email, phone, created_at, orders(total, paid_at, status)').order('created_at', { ascending: false }).limit(300);
  const t = cleanTerm(params.q);
  if (t) q = q.or(`name.ilike.%${t}%,email.ilike.%${t}%,phone.ilike.%${t}%`);
  const { data } = await q;
  return (data ?? []) as CustomerRow[];
}

export type CustomerDetail = {
  id: string; name: string; email: string; phone: string | null; cpf: string | null; created_at: string;
  orders: { id: string; number: number; total: number; status: OrderStatus; paid_at: string | null; created_at: string; items: { product_name: string; quantity: number }[] }[];
};

export async function loadCustomer(id: string) {
  const { sb } = await requireAdmin();
  const { data } = await sb
    .from('customers')
    .select('*, orders(id, number, total, status, paid_at, created_at, items:order_items(product_name, quantity))')
    .eq('id', id)
    .maybeSingle();
  if (!data) return null;
  const c = data as CustomerDetail;
  return { ...c, orders: c.orders.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)) };
}

export async function loadSettings() {
  const { sb } = await requireAdmin();
  const [{ data: rows }, { data: cats }] = await Promise.all([
    sb.from('store_settings').select('key, value'),
    sb.from('categories').select('*').order('position'),
  ]);
  return {
    values: Object.fromEntries((rows ?? []).map((r) => [r.key, r.value])) as Record<string, Record<string, unknown>>,
    categories: (cats ?? []) as Category[],
  };
}

// =====================================================================
// 3. PRODUTOS
// =====================================================================

const list = (v: FormDataEntryValue | null) =>
  String(v ?? '').split(/[,;\n]/).map((s) => s.trim()).filter(Boolean).slice(0, 20);
/** Aceita "1.299,90", "1299,90" ou "1299.90". */
const money = (v: FormDataEntryValue | null) => {
  let s = String(v ?? '').trim();
  if (s === '') return null;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  return Number(s);
};

const productSchema = z
  .object({
    name: z.string().trim().min(2, 'Informe o nome').max(120),
    brand: z.string().trim().min(1, 'Informe a marca').max(80),
    description: z.string().trim().max(5000),
    short_description: z.string().trim().max(200).nullable(),
    category_id: z.string().uuid().nullable(),
    gender: z.enum(['masculino', 'feminino', 'unissex']),
    volume_ml: z.number().int().positive('Volume inválido').max(5000),
    price: z.number({ invalid_type_error: 'Preço inválido' }).positive('Preço inválido').max(1_000_000),
    promo_price: z.number().positive().nullable(),
    olfactory_family: z.string().trim().max(80).nullable(),
    notes_top: z.array(z.string().max(60)),
    notes_heart: z.array(z.string().max(60)),
    notes_base: z.array(z.string().max(60)),
    stock: z.number().int().min(0, 'Estoque não pode ser negativo').max(100000),
    low_stock_threshold: z.number().int().min(0).max(1000),
    active: z.boolean(),
    is_new: z.boolean(),
    is_featured: z.boolean(),
    is_bestseller: z.boolean(),
  })
  .refine((d) => d.promo_price == null || d.promo_price < d.price, {
    message: 'O preço promocional deve ser menor que o preço original',
    path: ['promo_price'],
  });

function parseProduct(fd: FormData) {
  const txt = (k: string) => {
    const v = String(fd.get(k) ?? '').trim();
    return v || null;
  };
  return productSchema.safeParse({
    name: fd.get('name'),
    brand: fd.get('brand'),
    description: String(fd.get('description') ?? ''),
    short_description: txt('short_description'),
    category_id: txt('category_id'),
    gender: fd.get('gender'),
    volume_ml: Number(fd.get('volume_ml')),
    price: money(fd.get('price')),
    promo_price: money(fd.get('promo_price')),
    olfactory_family: txt('olfactory_family'),
    notes_top: list(fd.get('notes_top')),
    notes_heart: list(fd.get('notes_heart')),
    notes_base: list(fd.get('notes_base')),
    stock: Number(fd.get('stock') ?? 0),
    low_stock_threshold: Number(fd.get('low_stock_threshold') ?? 3),
    active: fd.get('active') === 'on',
    is_new: fd.get('is_new') === 'on',
    is_featured: fd.get('is_featured') === 'on',
    is_bestseller: fd.get('is_bestseller') === 'on',
  });
}

async function uniqueSlug(sb: Sb, base: string, ignoreId?: string) {
  const root = base || 'perfume';
  let slug = root;
  for (let i = 2; i < 50; i++) {
    let q = sb.from('products').select('id').eq('slug', slug);
    if (ignoreId) q = q.neq('id', ignoreId);
    const { data } = await q.maybeSingle();
    if (!data) return slug;
    slug = `${root}-${i}`;
  }
  return `${root}-${Date.now()}`;
}

/** Cadastra ou edita um perfume (incluindo preço, estoque e novas fotos). */
export async function saveProduct(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const { sb, user } = ctx;

  const id = String(fd.get('id') ?? '') || null;
  const parsed = parseProduct(fd);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  const { stock, ...data } = parsed.data;

  let productId = id;
  let slug: string;

  if (!id) {
    slug = await uniqueSlug(sb, slugify(`${data.brand} ${data.name} ${data.volume_ml}ml`));
    const { data: created, error } = await sb.from('products').insert({ ...data, slug, stock }).select('id').single();
    if (error) return { error: `Erro ao cadastrar: ${error.message}` };
    productId = created.id;
    if (stock > 0) {
      await sb.from('inventory_movements').insert({
        product_id: created.id, delta: stock, stock_after: stock, reason: 'entrada', note: 'Estoque inicial', created_by: user.id,
      });
    }
  } else {
    const { data: current } = await sb.from('products').select('slug, stock, name, brand, volume_ml').eq('id', id).single();
    if (!current) return { error: 'Produto não encontrado' };
    const keepSlug = current.name === data.name && current.brand === data.brand && current.volume_ml === data.volume_ml;
    slug = keepSlug ? current.slug : await uniqueSlug(sb, slugify(`${data.brand} ${data.name} ${data.volume_ml}ml`), id);
    const { error } = await sb.from('products').update({ ...data, slug }).eq('id', id);
    if (error) return { error: `Erro ao salvar: ${error.message}` };
    if (stock !== current.stock) {
      const { error: sErr } = await sb.rpc('adjust_stock', {
        p_product_id: id, p_delta: stock - current.stock, p_reason: 'ajuste', p_note: 'Ajuste pelo cadastro do produto',
      });
      if (sErr) return { error: `Produto salvo, mas o estoque não foi ajustado: ${sErr.message}` };
    }
    if (!keepSlug) revalidatePath(`/produto/${current.slug}`);
  }

  // Novas fotografias
  const files = validImageFiles(fd.getAll('images'));
  if (files.length) {
    const { count } = await sb.from('product_images').select('id', { count: 'exact', head: true }).eq('product_id', productId!);
    let pos = count ?? 0;
    for (const file of files.slice(0, 10)) {
      try {
        const up = await uploadImage(sb, 'products', productId!, file);
        await sb.from('product_images').insert({ product_id: productId, url: up.url, storage_path: up.path, alt: `${data.name} — ${data.brand}`, position: pos++ });
      } catch (e: any) {
        revalidateStore(slug);
        return { error: e.message };
      }
    }
  }

  revalidateStore(slug);
  revalidatePath('/admin/produtos');
  revalidatePath(`/admin/produtos/${productId}`);
  if (!id) redirect(`/admin/produtos/${productId}?criado=1`);
  return { ok: true, message: 'Alterações salvas e publicadas na loja.' };
}

export async function deleteProduct(id: string) {
  const { sb } = await assertAdmin();
  const { data: imgs } = await sb.from('product_images').select('storage_path').eq('product_id', id);
  const paths = (imgs ?? []).map((i) => i.storage_path).filter(Boolean) as string[];
  if (paths.length) await sb.storage.from('products').remove(paths);
  const { error } = await sb.from('products').delete().eq('id', id);
  if (error) throw new Error(error.message);
  revalidateStore();
  redirect('/admin/produtos?excluido=1');
}

/** Alternância rápida: ativo, lançamento, destaque, mais vendido. */
export async function toggleProduct(id: string, field: 'active' | 'is_new' | 'is_featured' | 'is_bestseller', value: boolean) {
  const { sb } = await assertAdmin();
  if (!['active', 'is_new', 'is_featured', 'is_bestseller'].includes(field)) throw new Error('Campo inválido');
  await sb.from('products').update({ [field]: value }).eq('id', id);
  revalidateStore();
  revalidatePath('/admin/produtos');
}

// =====================================================================
// 4. FOTOGRAFIAS
// =====================================================================

async function normalizePositions(sb: Sb, productId: string) {
  const { data } = await sb.from('product_images').select('id').eq('product_id', productId).order('position');
  await Promise.all((data ?? []).map((r, pos) => sb.from('product_images').update({ position: pos }).eq('id', r.id)));
}

export async function deleteImage(imageId: string) {
  const { sb } = await assertAdmin();
  const { data: img } = await sb.from('product_images').select('storage_path, product_id').eq('id', imageId).single();
  if (!img) return;
  if (img.storage_path) await sb.storage.from('products').remove([img.storage_path]);
  await sb.from('product_images').delete().eq('id', imageId);
  await normalizePositions(sb, img.product_id);
  revalidateStore();
  revalidatePath(`/admin/produtos/${img.product_id}`);
}

export async function moveImage(imageId: string, direction: 'up' | 'down' | 'first') {
  const { sb } = await assertAdmin();
  const { data: img } = await sb.from('product_images').select('product_id').eq('id', imageId).single();
  if (!img) return;
  const { data: all } = await sb.from('product_images').select('id, position').eq('product_id', img.product_id).order('position');
  const ids = (all ?? []).map((r) => r.id as string);
  const i = ids.indexOf(imageId);
  if (direction === 'first') {
    ids.splice(i, 1);
    ids.unshift(imageId);
  } else {
    const j = direction === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  await Promise.all(ids.map((id, pos) => sb.from('product_images').update({ position: pos }).eq('id', id)));
  revalidateStore();
  revalidatePath(`/admin/produtos/${img.product_id}`);
}

export async function replaceImage(imageId: string, fd: FormData) {
  const { sb } = await assertAdmin();
  const file = validImageFiles(fd.getAll('file'))[0];
  if (!file) return;
  const { data: img } = await sb.from('product_images').select('product_id, storage_path').eq('id', imageId).single();
  if (!img) return;
  const up = await uploadImage(sb, 'products', img.product_id, file);
  await sb.from('product_images').update({ url: up.url, storage_path: up.path }).eq('id', imageId);
  if (img.storage_path) await sb.storage.from('products').remove([img.storage_path]);
  revalidateStore();
  revalidatePath(`/admin/produtos/${img.product_id}`);
}

// =====================================================================
// 5. ESTOQUE
// =====================================================================

const stockSchema = z.object({
  product_id: z.string().uuid(),
  type: z.enum(['entrada', 'saida']),
  quantity: z.coerce.number().int().min(1, 'Quantidade inválida').max(100000),
  note: z.string().trim().max(200).optional(),
});

export async function adjustStock(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const parsed = stockSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  const { product_id, type, quantity, note } = parsed.data;
  // A função do banco valida admin, impede estoque negativo e registra a movimentação
  const { data, error } = await ctx.sb.rpc('adjust_stock', {
    p_product_id: product_id,
    p_delta: type === 'entrada' ? quantity : -quantity,
    p_reason: type,
    p_note: note || null,
  });
  if (error) return { error: error.message.includes('insufficient_stock') ? 'Estoque insuficiente para essa saída.' : error.message };
  revalidatePath('/admin/estoque');
  revalidateStore();
  return { ok: true, message: `Estoque atualizado: ${data} unidade(s).` };
}

// =====================================================================
// 6. PEDIDOS
// =====================================================================

const orderSchema = z.object({
  id: z.string().uuid(),
  status: z.enum(['aguardando_pagamento', 'pagamento_aprovado', 'em_preparacao', 'enviado', 'entregue', 'cancelado']),
  tracking_code: z.string().trim().max(60).optional(),
  note: z.string().trim().max(500).optional(),
});

export async function updateOrderStatus(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const { sb, user } = ctx;
  const parsed = orderSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: 'Dados inválidos' };
  const { id, status, tracking_code, note } = parsed.data;

  const { data: order } = await sb.from('orders').select('status, paid_at').eq('id', id).single();
  if (!order) return { error: 'Pedido não encontrado' };
  if (order.status === 'cancelado') return { error: 'Pedidos cancelados não podem ser reabertos.' };

  if (status === 'cancelado') {
    // Pedido não pago: cancela também o Pix no gateway para não ser pago depois
    if (!order.paid_at) {
      const { data: pays } = await sb.from('payments').select('provider_payment_id').eq('order_id', id).eq('status', 'pendente');
      for (const p of pays ?? []) if (p.provider_payment_id) await cancelPixPayment(p.provider_payment_id);
    }
    const { error } = await sb.rpc('cancel_order', { p_order_id: id, p_note: note || 'Cancelado pelo administrador' });
    if (error) return { error: error.message };
  } else {
    // Pagamento só é aprovado pelo gateway (webhook). Sem pagamento, o pedido não avança.
    if (!order.paid_at && status !== 'aguardando_pagamento') {
      return { error: 'Este pedido ainda não teve o Pix confirmado pelo gateway. Use "Reconsultar pagamento".' };
    }
    if (order.paid_at && status === 'aguardando_pagamento') return { error: 'O pagamento deste pedido já foi confirmado.' };
    const patch: Record<string, unknown> = { status };
    if (tracking_code !== undefined) patch.tracking_code = tracking_code || null;
    const { error } = await sb.from('orders').update(patch).eq('id', id);
    if (error) return { error: error.message };
    if (status !== order.status || note) {
      await sb.from('order_status_history').insert({ order_id: id, status, note: note || null, created_by: user.id });
    }
  }

  revalidatePath(`/admin/pedidos/${id}`);
  revalidatePath('/admin/pedidos');
  revalidatePath('/admin');
  return { ok: true, message: 'Pedido atualizado.' };
}

/** Consulta o pagamento diretamente no Mercado Pago (fonte da verdade). */
export async function recheckPayment(orderId: string) {
  const { sb } = await assertAdmin();
  const { data: pays } = await sb.from('payments').select('provider_payment_id').eq('order_id', orderId);
  for (const p of pays ?? []) {
    if (p.provider_payment_id) await syncPaymentFromGateway(p.provider_payment_id);
  }
  revalidatePath(`/admin/pedidos/${orderId}`);
  revalidatePath('/admin');
}

// =====================================================================
// 7. CUPONS
// =====================================================================

const toIso = (v: FormDataEntryValue | null, endOfDay = false) => {
  const s = String(v ?? '').trim();
  if (!s) return null;
  return new Date(`${s}T${endOfDay ? '23:59:59' : '00:00:00'}-03:00`).toISOString();
};
const n = (v: FormDataEntryValue | null) => {
  const s = String(v ?? '').trim().replace(',', '.');
  return s ? Number(s) : null;
};

const couponSchema = z
  .object({
    code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{3,30}$/, 'Código: 3 a 30 letras, números, - ou _'),
    description: z.string().trim().max(200).nullable(),
    type: z.enum(['percentual', 'fixo']),
    value: z.number({ invalid_type_error: 'Valor inválido' }).positive('Valor inválido'),
    min_order: z.number().min(0),
    max_uses: z.number().int().positive().nullable(),
    starts_at: z.string().nullable(),
    expires_at: z.string().nullable(),
    active: z.boolean(),
  })
  .refine((d) => d.type !== 'percentual' || d.value <= 100, { message: 'Percentual máximo: 100%' });

export async function createCoupon(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const parsed = couponSchema.safeParse({
    code: fd.get('code'),
    description: String(fd.get('description') ?? '').trim() || null,
    type: fd.get('type'),
    value: n(fd.get('value')),
    min_order: n(fd.get('min_order')) ?? 0,
    max_uses: n(fd.get('max_uses')),
    starts_at: toIso(fd.get('starts_at')),
    expires_at: toIso(fd.get('expires_at'), true),
    active: fd.get('active') === 'on',
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? 'Dados inválidos' };
  const { error } = await ctx.sb.from('coupons').insert(parsed.data);
  if (error) return { error: error.code === '23505' ? 'Já existe um cupom com esse código.' : error.message };
  revalidatePath('/admin/cupons');
  return { ok: true, message: `Cupom ${parsed.data.code} criado.` };
}

export async function toggleCoupon(id: string, active: boolean) {
  const { sb } = await assertAdmin();
  await sb.from('coupons').update({ active }).eq('id', id);
  revalidatePath('/admin/cupons');
}

export async function deleteCoupon(id: string) {
  const { sb } = await assertAdmin();
  await sb.from('coupons').delete().eq('id', id);
  revalidatePath('/admin/cupons');
}

// =====================================================================
// 8. CONFIGURAÇÕES DA LOJA E CATEGORIAS
// =====================================================================

type FieldType = 'text' | 'longtext' | 'number' | 'bool' | 'image' | 'href';
/** Campos aceitos por configuração (o servidor ignora qualquer outro campo enviado). */
const SETTINGS_FIELDS: Record<string, Record<string, FieldType>> = {
  hero: { eyebrow: 'text', title: 'text', subtitle: 'longtext', cta_label: 'text', cta_href: 'href', image_url: 'image' },
  promo_banner: { enabled: 'bool', eyebrow: 'text', title: 'text', text: 'longtext', cta_label: 'text', cta_href: 'href', image_url: 'image' },
  sections: {
    bestsellers_title: 'text', bestsellers_subtitle: 'text', new_title: 'text', new_subtitle: 'text',
    featured_title: 'text', featured_subtitle: 'text', offers_title: 'text', offers_subtitle: 'text', categories_title: 'text',
  },
  contact: { store_name: 'text', whatsapp: 'text', instagram: 'text', email: 'text', phone: 'text', address: 'longtext', cnpj: 'text', business_hours: 'text' },
  shipping: { flat_fee: 'number', free_shipping_above: 'number', delivery_info: 'longtext' },
  policies: { entrega: 'longtext', trocas: 'longtext', privacidade: 'longtext' },
};

export async function saveSettings(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const { sb } = ctx;
  const key = String(fd.get('key'));
  const spec = SETTINGS_FIELDS[key];
  if (!spec) return { error: 'Configuração desconhecida' };

  const { data: current } = await sb.from('store_settings').select('value').eq('key', key).maybeSingle();
  const value: Record<string, unknown> = { ...((current?.value as object) ?? {}) };

  for (const [field, type] of Object.entries(spec)) {
    const raw = fd.get(field);
    switch (type) {
      case 'bool':
        value[field] = raw === 'on';
        break;
      case 'number': {
        const num = Number(String(raw ?? '0').replace(',', '.'));
        if (!Number.isFinite(num) || num < 0) return { error: `Valor inválido em ${field}` };
        value[field] = num;
        break;
      }
      case 'href': {
        const s = String(raw ?? '').trim();
        if (s && !s.startsWith('/') && !/^https:\/\//.test(s)) return { error: 'Links devem começar com / (página da loja) ou https://' };
        value[field] = s;
        break;
      }
      case 'image': {
        if (fd.get(`${field}__remove`) === 'on') value[field] = null;
        const file = validImageFiles(fd.getAll(`${field}__file`))[0];
        if (file) {
          try {
            value[field] = (await uploadImage(sb, 'site', key, file)).url;
          } catch (e: any) {
            return { error: e.message };
          }
        }
        break;
      }
      default:
        value[field] = String(raw ?? '').slice(0, type === 'longtext' ? 20000 : 300).trim();
    }
  }

  const { error } = await sb.from('store_settings').upsert({ key, value });
  if (error) return { error: error.message };
  revalidateStore();
  revalidatePath('/admin/personalizacao');
  return { ok: true, message: 'Publicado na loja.' };
}

export async function saveCategory(_: FormState, fd: FormData): Promise<FormState> {
  let ctx;
  try {
    ctx = await assertAdmin();
  } catch (e: any) {
    return { error: e.message };
  }
  const { sb } = ctx;
  const id = String(fd.get('id') ?? '') || null;
  const name = String(fd.get('name') ?? '').trim();
  if (name.length < 2) return { error: 'Informe o nome da categoria' };
  const patch: Record<string, unknown> = {
    name,
    description: String(fd.get('description') ?? '').trim() || null,
    position: Number(fd.get('position') ?? 0) || 0,
    active: fd.get('active') === 'on',
  };
  if (fd.get('image__remove') === 'on') patch.image_url = null;
  const file = validImageFiles(fd.getAll('image__file'))[0];
  if (file) {
    try {
      patch.image_url = (await uploadImage(sb, 'site', 'categorias', file)).url;
    } catch (e: any) {
      return { error: e.message };
    }
  }
  const { error } = id
    ? await sb.from('categories').update(patch).eq('id', id)
    : await sb.from('categories').insert({ ...patch, slug: slugify(name) });
  if (error) return { error: error.code === '23505' ? 'Já existe uma categoria com esse nome.' : error.message };
  revalidateStore();
  revalidatePath('/admin/personalizacao');
  return { ok: true, message: id ? 'Categoria atualizada.' : 'Categoria criada.' };
}
