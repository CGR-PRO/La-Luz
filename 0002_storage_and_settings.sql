-- =====================================================================
-- LA LUZ — Storage (imagens) e configurações iniciais da loja
-- =====================================================================

-- Buckets públicos para leitura (as imagens aparecem na vitrine)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('products', 'products', true, 5242880, array['image/jpeg', 'image/png', 'image/webp', 'image/avif']),
  ('site',     'site',     true, 8388608, array['image/jpeg', 'image/png', 'image/webp', 'image/avif'])
on conflict (id) do nothing;

-- Leitura pública dos dois buckets
drop policy if exists "laluz public read" on storage.objects;
create policy "laluz public read" on storage.objects
  for select using (bucket_id in ('products', 'site'));

-- Upload, alteração e exclusão: somente administradores
drop policy if exists "laluz admin insert" on storage.objects;
create policy "laluz admin insert" on storage.objects
  for insert with check (bucket_id in ('products', 'site') and public.is_admin());

drop policy if exists "laluz admin update" on storage.objects;
create policy "laluz admin update" on storage.objects
  for update using (bucket_id in ('products', 'site') and public.is_admin());

drop policy if exists "laluz admin delete" on storage.objects;
create policy "laluz admin delete" on storage.objects
  for delete using (bucket_id in ('products', 'site') and public.is_admin());

-- ---------------------------------------------------------------------
-- Categorias iniciais (estrutura da loja — não são produtos)
-- ---------------------------------------------------------------------
insert into public.categories (name, slug, description, position) values
  ('Importados', 'importados', 'As grandes maisons internacionais.', 1),
  ('Nacionais',  'nacionais',  'O melhor da perfumaria brasileira.', 2),
  ('Árabes',     'arabes',     'Intensidade, oud e tradição do Oriente.', 3)
on conflict (slug) do nothing;

-- ---------------------------------------------------------------------
-- Conteúdo editável da vitrine (alterado pelo painel /admin)
-- ---------------------------------------------------------------------
insert into public.store_settings (key, value) values
  ('hero', jsonb_build_object(
    'eyebrow', 'Perfumaria de luxo',
    'title', 'O luxo está na essência.',
    'subtitle', 'Fragrâncias importadas, nacionais e árabes selecionadas para quem reconhece o extraordinário.',
    'cta_label', 'Descobrir fragrâncias',
    'cta_href', '/perfumes',
    'image_url', null
  )),
  ('promo_banner', jsonb_build_object(
    'enabled', true,
    'eyebrow', 'Edição especial',
    'title', 'A arte do oud',
    'text', 'Conheça a seleção de perfumes árabes da LA LUZ.',
    'cta_label', 'Explorar árabes',
    'cta_href', '/perfumes?categoria=arabes',
    'image_url', null
  )),
  ('sections', jsonb_build_object(
    'bestsellers_title', 'Mais vendidos',
    'bestsellers_subtitle', 'As fragrâncias preferidas de nossos clientes.',
    'new_title', 'Lançamentos',
    'new_subtitle', 'As novidades que acabaram de chegar.',
    'featured_title', 'Seleção LA LUZ',
    'featured_subtitle', 'Escolhidos a dedo pela nossa curadoria.',
    'offers_title', 'Ofertas especiais',
    'offers_subtitle', 'Alta perfumaria com condições exclusivas.',
    'categories_title', 'Universos olfativos'
  )),
  ('contact', jsonb_build_object(
    'store_name', 'LA LUZ Perfumaria',
    'whatsapp', '',
    'instagram', '',
    'email', '',
    'phone', '',
    'address', '',
    'cnpj', '',
    'business_hours', 'Segunda a sábado, das 9h às 18h'
  )),
  ('shipping', jsonb_build_object(
    'flat_fee', 0,
    'free_shipping_above', 0,
    'delivery_info', 'Enviamos para todo o Brasil. O prazo de entrega é informado após a confirmação do pagamento.'
  )),
  ('policies', jsonb_build_object(
    'entrega', 'Edite esta política no painel administrativo, em Personalização > Políticas.',
    'trocas', 'Edite esta política no painel administrativo, em Personalização > Políticas.',
    'privacidade', 'Edite esta política no painel administrativo, em Personalização > Políticas.'
  ))
on conflict (key) do nothing;
