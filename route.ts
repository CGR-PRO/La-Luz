/**
 * =====================================================================
 * LA LUZ — arquivo centralizado de APIs  (/api/*)
 * =====================================================================
 * Todas as rotas de servidor da loja num único arquivo. As URLs são as
 * mesmas de antes (o webhook do Mercado Pago continua em
 * /api/webhooks/mercadopago):
 *
 *   POST /api/cart/validate            preço e estoque reais do carrinho
 *   POST /api/coupon                   validação de cupom
 *   POST /api/checkout                 cria pedido e gera o Pix no Mercado Pago
 *   POST /api/webhooks/mercadopago     confirmação do Pix (assinatura validada)
 *   GET  /api/orders/:id/status?t=…    status do pedido (exige token)
 *   GET  /api/cron/expire-orders       cancela Pix vencidos (Vercel Cron)
 *   GET  /api/robots   → servido em /robots.txt  (rewrite no next.config.mjs)
 *   GET  /api/sitemap  → servido em /sitemap.xml (rewrite no next.config.mjs)
 *
 * O corpo de cada rota foi copiado sem alterações de regra dos arquivos
 * originais em src/app/api/**.
 */
import { NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createAdminClient,
  createPixPayment,
  createPublicClient,
  expireStaleOrders,
  getSettings,
  syncPaymentFromGateway,
  validateCart,
  verifyWebhookSignature,
} from '@/server';
import { checkCoupon, fromCents, isValidCPF, onlyDigits, shippingCents } from '@/shared';
import type { Coupon } from '@/shared';

export const dynamic = 'force-dynamic';

// ---------------------------------------------------------------------
// POST /api/cart/validate   (origem: src/app/api/cart/validate/route.ts)
// ---------------------------------------------------------------------
const cartSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).max(50),
});

async function validateCartRoute(req: Request) {
  const parsed = cartSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: 'Carrinho inválido' }, { status: 400 });
  const [cart, settings] = await Promise.all([validateCart(parsed.data.items), getSettings()]);
  return NextResponse.json({
    ...cart,
    shipping: {
      flatFeeCents: Math.round(Number(settings.shipping.flat_fee || 0) * 100),
      freeAboveCents: Math.round(Number(settings.shipping.free_shipping_above || 0) * 100),
      estimatedCents: shippingCents(settings.shipping, cart.subtotalCents),
    },
  });
}

// ---------------------------------------------------------------------
// POST /api/coupon   (origem: src/app/api/coupon/route.ts)
// ---------------------------------------------------------------------
const couponSchema = z.object({ code: z.string().trim().min(1).max(40), subtotalCents: z.number().int().min(0) });

async function couponRoute(req: Request) {
  const parsed = couponSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false, error: 'Cupom inválido.' }, { status: 400 });

  const sb = createAdminClient();
  const { data } = await sb.from('coupons').select('*').eq('code', parsed.data.code.toUpperCase()).maybeSingle();
  const r = checkCoupon(data as Coupon | null, parsed.data.subtotalCents);
  if (!r.ok) return NextResponse.json({ ok: false, error: r.error });
  return NextResponse.json({
    ok: true,
    code: r.coupon.code,
    type: r.coupon.type,
    value: Number(r.coupon.value),
    discountCents: r.discountCents,
  });
}

// ---------------------------------------------------------------------
// POST /api/checkout   (origem: src/app/api/checkout/route.ts)
// ---------------------------------------------------------------------
const UF = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
] as const;

const checkoutSchema = z.object({
  items: z.array(z.object({ productId: z.string().uuid(), quantity: z.number().int().min(1).max(99) })).min(1).max(50),
  couponCode: z.string().trim().max(40).optional().nullable(),
  customer: z.object({
    name: z.string().trim().min(5, 'Informe o nome completo').max(120).refine((v) => v.includes(' '), 'Informe nome e sobrenome'),
    email: z.string().trim().toLowerCase().email('E-mail inválido').max(160),
    phone: z.string().transform(onlyDigits).refine((v) => v.length >= 10 && v.length <= 11, 'Telefone inválido'),
    cpf: z.string().transform(onlyDigits).refine(isValidCPF, 'CPF inválido'),
  }),
  address: z.object({
    cep: z.string().transform(onlyDigits).refine((v) => v.length === 8, 'CEP inválido'),
    street: z.string().trim().min(2).max(160),
    number: z.string().trim().min(1).max(20),
    complement: z.string().trim().max(80).optional().nullable(),
    district: z.string().trim().max(80).optional().nullable(),
    city: z.string().trim().min(2).max(80),
    state: z.enum(UF),
  }),
});

async function checkoutRoute(req: Request) {
  const parsed = checkoutSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return NextResponse.json({ error: first?.message || 'Dados inválidos', field: first?.path.join('.') }, { status: 400 });
  }
  const { items, couponCode, customer, address } = parsed.data;

  // 1. Preços e estoque recalculados no servidor
  const cart = await validateCart(items);
  const blocked = cart.lines.some((l) => !l.available || l.quantity < l.requestedQuantity) || cart.lines.length !== items.length;
  if (blocked || !cart.lines.length) {
    return NextResponse.json(
      { error: 'Seu carrinho foi atualizado: ' + (cart.issues[0] ?? 'há itens indisponíveis.'), refresh: true },
      { status: 409 },
    );
  }

  const sb = createAdminClient();
  const settings = await getSettings();

  // 2. Cupom
  let discountCents = 0;
  let coupon: Coupon | null = null;
  if (couponCode) {
    const { data } = await sb.from('coupons').select('*').eq('code', couponCode.toUpperCase()).maybeSingle();
    const r = checkCoupon(data as Coupon | null, cart.subtotalCents);
    if (!r.ok) return NextResponse.json({ error: r.error, field: 'coupon' }, { status: 400 });
    discountCents = r.discountCents;
    coupon = r.coupon;
  }

  const shipCents = shippingCents(settings.shipping, cart.subtotalCents - discountCents);
  const totalCents = cart.subtotalCents - discountCents + shipCents;
  if (totalCents < 100) return NextResponse.json({ error: 'Valor mínimo para Pix: R$ 1,00' }, { status: 400 });

  // 3. Cliente: reutiliza o cadastro pelo e-mail sem sobrescrever dados existentes
  //    (o pedido guarda sua própria cópia de nome, telefone e CPF).
  let customerId: string;
  const { data: existing } = await sb.from('customers').select('id, phone, cpf').eq('email', customer.email).maybeSingle();
  if (existing) {
    customerId = existing.id;
    const fill: Record<string, string> = {};
    if (!existing.phone) fill.phone = customer.phone;
    if (!existing.cpf) fill.cpf = customer.cpf;
    if (Object.keys(fill).length) await sb.from('customers').update(fill).eq('id', existing.id);
  } else {
    const { data: created, error: custErr } = await sb
      .from('customers')
      .insert({ name: customer.name, email: customer.email, phone: customer.phone, cpf: customer.cpf })
      .select('id')
      .single();
    if (custErr || !created) {
      console.error(custErr);
      return NextResponse.json({ error: 'Não foi possível registrar seus dados.' }, { status: 500 });
    }
    customerId = created.id;
  }

  // 4. Pedido + itens
  const { data: order, error: orderErr } = await sb
    .from('orders')
    .insert({
      customer_id: customerId,
      customer_name: customer.name,
      customer_email: customer.email,
      customer_phone: customer.phone,
      customer_cpf: customer.cpf,
      shipping_cep: address.cep,
      shipping_street: address.street,
      shipping_number: address.number,
      shipping_complement: address.complement || null,
      shipping_district: address.district || null,
      shipping_city: address.city,
      shipping_state: address.state,
      subtotal: fromCents(cart.subtotalCents),
      discount: fromCents(discountCents),
      shipping_fee: fromCents(shipCents),
      total: fromCents(totalCents),
      coupon_id: coupon?.id ?? null,
      coupon_code: coupon?.code ?? null,
      payment_method: 'pix',
    })
    .select('id, number, access_token')
    .single();
  if (orderErr || !order) {
    console.error(orderErr);
    return NextResponse.json({ error: 'Não foi possível criar o pedido.' }, { status: 500 });
  }

  const { error: itemsErr } = await sb.from('order_items').insert(
    cart.lines.map((l) => ({
      order_id: order.id,
      product_id: l.productId,
      product_name: l.name,
      product_brand: l.brand,
      volume_ml: l.volumeMl,
      image_url: l.imageUrl,
      unit_price: fromCents(l.unitPriceCents),
      quantity: l.quantity,
      total: fromCents(l.totalCents),
    })),
  );
  if (itemsErr) {
    console.error(itemsErr);
    await sb.from('orders').delete().eq('id', order.id);
    return NextResponse.json({ error: 'Não foi possível criar o pedido.' }, { status: 500 });
  }
  await sb.from('order_status_history').insert({ order_id: order.id, status: 'aguardando_pagamento', note: 'Pedido criado' });

  // 5. Pix real no gateway
  const minutes = Math.max(5, Number(process.env.PIX_EXPIRATION_MINUTES || 30));
  const expiresAt = new Date(Date.now() + minutes * 60_000);
  const site = process.env.NEXT_PUBLIC_SITE_URL || new URL(req.url).origin;
  const [firstName, ...rest] = customer.name.split(' ');

  try {
    const pix = await createPixPayment({
      orderId: order.id,
      orderNumber: order.number,
      amount: fromCents(totalCents),
      description: `LA LUZ — Pedido #${order.number}`,
      payer: { email: customer.email, firstName, lastName: rest.join(' '), cpf: customer.cpf },
      expiresAt,
      notificationUrl: `${site}/api/webhooks/mercadopago`,
    });

    await sb.from('payments').insert({
      order_id: order.id,
      provider: 'mercadopago',
      provider_payment_id: pix.id,
      method: 'pix',
      status: 'pendente',
      amount: fromCents(totalCents),
      pix_qr_code: pix.qrCode,
      pix_qr_code_base64: pix.qrCodeBase64,
      ticket_url: pix.ticketUrl,
      expires_at: pix.expiresAt ?? expiresAt.toISOString(),
      raw: pix.raw as object,
    });
  } catch (e) {
    console.error('Checkout: falha no Pix', e);
    await sb.rpc('cancel_order', { p_order_id: order.id, p_note: 'Falha ao gerar Pix no gateway' });
    return NextResponse.json(
      { error: 'Não foi possível gerar o Pix agora. Tente novamente em instantes.' },
      { status: 502 },
    );
  }

  return NextResponse.json({ orderId: order.id, token: order.access_token, number: order.number });
}

// ---------------------------------------------------------------------
// POST /api/webhooks/mercadopago   (origem: src/app/api/webhooks/mercadopago/route.ts)
// ---------------------------------------------------------------------
/**
 * Webhook do Mercado Pago.
 * Configure em: Suas integrações > Webhooks > URL de produção
 *   https://SEU-DOMINIO/api/webhooks/mercadopago   (evento: Pagamentos)
 */
async function mercadoPagoWebhookRoute(req: Request) {
  const url = new URL(req.url);
  const body = await req.json().catch(() => ({} as any));

  const dataId: string | null = url.searchParams.get('data.id') ?? body?.data?.id?.toString() ?? null;
  const type: string | null = url.searchParams.get('type') ?? body?.type ?? body?.topic ?? null;

  const valid = verifyWebhookSignature({
    xSignature: req.headers.get('x-signature'),
    xRequestId: req.headers.get('x-request-id'),
    dataId,
  });

  const sb = createAdminClient();
  const { data: event } = await sb
    .from('webhook_events')
    .insert({ provider: 'mercadopago', event_type: type, resource_id: dataId, payload: body, error: valid ? null : 'invalid_signature' })
    .select('id')
    .single();

  if (!valid) return NextResponse.json({ error: 'invalid signature' }, { status: 401 });
  if (type !== 'payment' || !dataId) return NextResponse.json({ ignored: true });

  try {
    const result = await syncPaymentFromGateway(dataId);
    if (event) {
      await sb
        .from('webhook_events')
        .update({ processed: result.ok, error: result.ok ? null : result.reason })
        .eq('id', event.id);
    }
    return NextResponse.json({ received: true });
  } catch (e: any) {
    console.error('Webhook MP', e);
    if (event) await sb.from('webhook_events').update({ error: String(e?.message ?? e) }).eq('id', event.id);
    // 500 faz o Mercado Pago reenviar a notificação
    return NextResponse.json({ error: 'processing_failed' }, { status: 500 });
  }
}

// ---------------------------------------------------------------------
// GET /api/orders/:id/status   (origem: src/app/api/orders/[id]/status/route.ts)
// ---------------------------------------------------------------------
/** Consulta pública do status de um pedido — exige o token de acesso do pedido. */
async function orderStatusRoute(req: Request, params: { id: string }) {
  const token = new URL(req.url).searchParams.get('t');
  if (!token || !/^[0-9a-f-]{36}$/i.test(token) || !/^[0-9a-f-]{36}$/i.test(params.id)) {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const sb = createAdminClient();
  const load = () =>
    sb.from('orders').select('id, status, paid_at, payments(provider_payment_id, status, expires_at)')
      .eq('id', params.id).eq('access_token', token).maybeSingle();

  let { data: order } = await load();
  if (!order) return NextResponse.json({ error: 'not_found' }, { status: 404 });

  // Redundância ao webhook: se ainda pendente, confere direto no gateway
  const pay = (order.payments as any[])?.[0];
  if (!order.paid_at && order.status === 'aguardando_pagamento' && pay?.provider_payment_id) {
    try {
      const r = await syncPaymentFromGateway(pay.provider_payment_id);
      if (r.ok && r.status !== 'pendente') ({ data: order } = await load());
    } catch (e) {
      console.error('status: consulta ao gateway falhou', e);
    }
  }

  return NextResponse.json({ status: order!.status, paid: Boolean(order!.paid_at) });
}

// ---------------------------------------------------------------------
// GET /api/cron/expire-orders   (origem: src/app/api/cron/expire-orders/route.ts)
// ---------------------------------------------------------------------
/** Executado pelo Vercel Cron (vercel.json). Cancela Pix expirados. */
async function expireOrdersRoute(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  const expired = await expireStaleOrders();
  return NextResponse.json({ expired });
}

// ---------------------------------------------------------------------
// GET /robots.txt   (origem: src/app/robots.ts)
// ---------------------------------------------------------------------
function robotsRoute() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const disallow = ['/admin', '/api', '/checkout', '/carrinho', '/pedido'];
  const body = ['User-Agent: *', 'Allow: /', ...disallow.map((d) => `Disallow: ${d}`), '', `Sitemap: ${site}/sitemap.xml`, ''].join('\n');
  return new NextResponse(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
}

// ---------------------------------------------------------------------
// GET /sitemap.xml   (origem: src/app/sitemap.ts)
// ---------------------------------------------------------------------
const xmlEscape = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

async function sitemapRoute() {
  const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  const sb = createPublicClient();
  const { data } = await sb.from('products').select('slug, updated_at').eq('active', true);
  const statics = ['', '/perfumes', '/masculinos', '/femininos', '/unissex', '/ofertas', '/politicas/entrega', '/politicas/trocas', '/politicas/privacidade'];
  const entries = [
    ...statics.map((p) => ({ url: `${site}${p}`, lastModified: null as string | null, changeFrequency: 'daily', priority: p ? 0.7 : 1 })),
    ...(data ?? []).map((p) => ({ url: `${site}/produto/${p.slug}`, lastModified: p.updated_at as string, changeFrequency: 'weekly', priority: 0.8 })),
  ];
  const xml =
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    entries
      .map(
        (e) =>
          `<url>\n<loc>${xmlEscape(e.url)}</loc>\n` +
          (e.lastModified ? `<lastmod>${new Date(e.lastModified).toISOString()}</lastmod>\n` : '') +
          `<changefreq>${e.changeFrequency}</changefreq>\n<priority>${e.priority}</priority>\n</url>`,
      )
      .join('\n') +
    '\n</urlset>\n';
  return new NextResponse(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
}

// =====================================================================
// Roteamento
// =====================================================================
type Ctx = { params: { rota?: string[] } };
const notFound = () => NextResponse.json({ error: 'not_found' }, { status: 404 });
const methodNotAllowed = () => NextResponse.json({ error: 'method_not_allowed' }, { status: 405 });

export async function GET(req: Request, { params }: Ctx) {
  const path = (params.rota ?? []).join('/');
  const r = params.rota ?? [];
  if (r.length === 3 && r[0] === 'orders' && r[2] === 'status') return orderStatusRoute(req, { id: r[1] });
  switch (path) {
    case 'cron/expire-orders':
      return expireOrdersRoute(req);
    case 'robots':
      return robotsRoute();
    case 'sitemap':
      return sitemapRoute();
    case 'cart/validate':
    case 'coupon':
    case 'checkout':
    case 'webhooks/mercadopago':
      return methodNotAllowed();
    default:
      return notFound();
  }
}

export async function POST(req: Request, { params }: Ctx) {
  const path = (params.rota ?? []).join('/');
  switch (path) {
    case 'cart/validate':
      return validateCartRoute(req);
    case 'coupon':
      return couponRoute(req);
    case 'checkout':
      return checkoutRoute(req);
    case 'webhooks/mercadopago':
      return mercadoPagoWebhookRoute(req);
    default:
      return path.startsWith('orders/') || path === 'cron/expire-orders' ? methodNotAllowed() : notFound();
  }
}
