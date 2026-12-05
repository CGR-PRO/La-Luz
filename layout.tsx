/// <reference types="react/canary" />
/// <reference types="react-dom/canary" />
/**
 * LA LUZ — layout principal do Next.js
 * Fontes, metadados padrão e a estrutura da loja (cabeçalho, carrinho,
 * rodapé), que fica montada entre as páginas para o carrinho não reiniciar.
 * As rotas /admin não recebem essa estrutura (ver RootShell em src/loja/index.tsx).
 * As referências acima habilitam os tipos de useFormState/useFormStatus/
 * useOptimistic, que o App Router do Next.js 14 fornece (React canary).
 */
import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Jost } from 'next/font/google';
import { RootShell } from '@/loja';
import { getSettings } from '@/server';

const serif = Cormorant_Garamond({ subsets: ['latin'], weight: ['300', '400', '500', '600'], variable: '--font-serif', display: 'swap' });
const sans = Jost({ subsets: ['latin'], weight: ['300', '400', '500'], variable: '--font-sans', display: 'swap' });

const site = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  metadataBase: new URL(site),
  title: { default: 'LA LUZ | Perfumaria de Luxo', template: '%s | LA LUZ' },
  description: 'O luxo está na essência. Perfumes importados, nacionais e árabes com curadoria LA LUZ.',
  openGraph: { type: 'website', locale: 'pt_BR', siteName: 'LA LUZ', title: 'LA LUZ | Perfumaria de Luxo' },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = { themeColor: '#0B0B0C' };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const settings = await getSettings();
  return (
    <html lang="pt-BR" className={`${serif.variable} ${sans.variable}`}>
      <body>
        <RootShell settings={settings}>{children}</RootShell>
      </body>
    </html>
  );
}
