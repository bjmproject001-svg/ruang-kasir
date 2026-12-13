import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ruang Kasir | Sistem Kasir",
  description: "Ruang Kasir — sistem kasir terpadu untuk mengelola penjualan, stok, dan operasional usaha."
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#101828"
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <head><script dangerouslySetInnerHTML={{ __html: "(function(){try{var saved=localStorage.getItem('ruang-kasir-theme');var theme=saved==='dark'||saved==='light'?saved:(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');document.documentElement.dataset.rkTheme=theme;}catch(e){document.documentElement.dataset.rkTheme='light';}})();" }} /></head>
      <body>{children}</body>
    </html>
  );
}
