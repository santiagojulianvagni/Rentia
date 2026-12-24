import { ClerkProvider } from '@clerk/nextjs';
import { esAR } from '../lib/clerk-es-ar';
import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import ErrorReporter from '../components/error-reporter';
import Script from 'next/script';
import './globals.css';
import './celular-publico.css';

const geistSans = Geist({
  variable: '--font-geist-sans',
  subsets: ['latin'],
});

const geistMono = Geist_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Rentia — Rentabilidad real para tu e-commerce',
  description: 'Conectá tus ventas, costos y publicidad para conocer la ganancia real de tu tienda.',
  icons: { icon: '/favicon.svg' },
  openGraph: {
    title: 'Rentia — Rentabilidad real para tu e-commerce',
    description: 'Conectá tus ventas, costos y publicidad para conocer la ganancia real de tu tienda.',
    images: [{ url: '/og-rentia.png', width: 1800, height: 945, alt: 'Rentia — La rentabilidad real de tu e-commerce' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Rentia — Rentabilidad real para tu e-commerce',
    description: 'Conectá tus ventas, costos y publicidad para conocer la ganancia real de tu tienda.',
    images: ['/og-rentia.png'],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // /en y /pt comparten este layout: el idioma de la página se corrige antes de mostrarla (el contenido
    // de esas portadas ya va marcado con su idioma en <main lang>). suppressHydrationWarning: solo para lang.
    <html lang="es" suppressHydrationWarning>
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased`}
      >
        <Script id="rentia-lang" strategy="beforeInteractive">{"(function(){var m=/^\\/(en|pt)(\\/|$)/.exec(location.pathname);if(m)document.documentElement.lang=m[1]=='pt'?'pt-BR':'en';})();"}</Script>
        {/* Rentia's own pages, so every Clerk flow (Google, email links) returns here. */}
        <ClerkProvider localization={esAR} signInUrl="/ingresar" signUpUrl="/registro" signInFallbackRedirectUrl="/onboarding" signUpFallbackRedirectUrl="/onboarding" taskUrls={{'choose-organization':'/onboarding'}}>
          {children}
          <ErrorReporter/>
        </ClerkProvider>
      </body>
    </html>
  );
}
