import type { Metadata, Viewport } from "next";
import { Overpass, Overpass_Mono } from "next/font/google";
import { notFound } from "next/navigation";
import { I18nProvider } from "@/components/i18n-provider";
import { SiteFooter, SiteHeader } from "@/components/site-header";
import { isLocale, LOCALES } from "@/lib/i18n/locales";
import { createTranslator } from "@/lib/i18n/translator";
import { siteConfig } from "@/lib/site";
import { env } from "@/server/env";
import "../globals.css";

// Overpass is an open-source interpretation of Highway Gothic, the lettering on
// U.S. street signs, including every corner in the Northeast. Latin Extended and
// Vietnamese load on demand, so names like "Nguyễn" render in the same face.
const overpass = Overpass({
  variable: "--font-overpass",
  subsets: ["latin"],
});

const overpassMono = Overpass_Mono({
  variable: "--font-overpass-mono",
  subsets: ["latin"],
  preload: false,
});

/** Every page is prerendered once per language; the proxy picks which one a visitor gets. */
export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata({ params }: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  const { t } = createTranslator(isLocale(lang) ? lang : undefined);
  return {
    metadataBase: new URL(env.appUrl),
    title: { default: `${siteConfig.name} — ${t(siteConfig.tagline)}`, template: `%s · ${siteConfig.name}` },
    description: t(siteConfig.description),
    applicationName: siteConfig.name,
    appleWebApp: { title: siteConfig.name, statusBarStyle: "default" },
  };
}

export const viewport: Viewport = {
  // Matches the app bar, so phone browsers tint their toolbar sign green.
  themeColor: "#0a6b4e",
  colorScheme: "light",
};

export default async function RootLayout({ children, params }: LayoutProps<"/[lang]">) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  const { t } = createTranslator(lang);
  return (
    // data-scroll-behavior: smooth scrolling for in-page links, instant jumps between pages.
    <html lang={lang} data-scroll-behavior="smooth" className={`${overpass.variable} ${overpassMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <I18nProvider locale={lang}>
          <a
            href="#main"
            className="sr-only z-50 rounded-lg bg-support px-4 py-3 font-bold text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
          >
            {t("Skip to content")}
          </a>
          <SiteHeader />
          <main id="main" className="flex-1">
            {children}
          </main>
          <SiteFooter />
        </I18nProvider>
      </body>
    </html>
  );
}
