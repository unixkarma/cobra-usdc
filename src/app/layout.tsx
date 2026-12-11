import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { HomeLogo } from "./home-logo";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

const TITLE = "Cobra · cobros en USDC y SOL, en español";
const DESCRIPTION =
  "Cobra en tu moneda y recibe USDC o SOL en tu billetera de Solana. Precio y semáforo de riesgo con datos de CoinGecko, y un comprobante para tu contador.";

export const metadata: Metadata = {
  metadataBase: new URL("https://cobra-usdc.vercel.app"),
  title: TITLE,
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: "Cobra", locale: "es_419", url: "/", title: TITLE, description: DESCRIPTION },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION },
};

export const viewport: Viewport = { themeColor: "#4c1d95" };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="es" className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="group/body min-h-full flex flex-col text-violet-50">
        {/* Las páginas con la clase .wide (la portada) usan el ancho de dos columnas */}
        <main className="flex-1 w-full max-w-xl has-[.wide]:max-w-6xl has-[.wide]:flex has-[.wide]:items-center mx-auto px-5 py-10">{children}</main>
        <footer className="w-full max-w-xl group-has-[.wide]/body:max-w-6xl mx-auto pl-20 pr-5 sm:px-5 pb-8 text-center text-xs text-violet-200/60 print:hidden">
          Precios y datos de tokens:{" "}
          <a className="underline" href="https://www.coingecko.com/en/api" target="_blank" rel="noreferrer">
            Data by CoinGecko API
          </a>
          . No es asesoría financiera.
        </footer>
        <HomeLogo />
      </body>
    </html>
  );
}
