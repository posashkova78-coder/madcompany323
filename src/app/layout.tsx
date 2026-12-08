import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import {
  Inter,
  JetBrains_Mono,
  Manrope,
  Oswald,
  Pacifico,
  Playfair_Display,
  Roboto,
  Russo_One,
  Unbounded,
} from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin", "cyrillic"],
  variable: "--font-inter",
  display: "swap",
});

const unbounded = Unbounded({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700"],
  variable: "--font-unbounded",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-mono",
  display: "swap",
});

const roboto = Roboto({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "700"],
  variable: "--font-roboto",
  display: "swap",
  preload: false,
});

const manrope = Manrope({
  subsets: ["latin", "cyrillic"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-manrope",
  display: "swap",
  preload: false,
});

const playfair = Playfair_Display({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-serif",
  display: "swap",
  preload: false,
});

const oswald = Oswald({
  subsets: ["latin", "cyrillic"],
  weight: ["500", "600", "700"],
  variable: "--font-oswald",
  display: "swap",
  preload: false,
});

const pacifico = Pacifico({
  subsets: ["latin", "cyrillic"],
  weight: ["400"],
  variable: "--font-script",
  display: "swap",
  preload: false,
});

const russoOne = Russo_One({
  subsets: ["latin", "cyrillic"],
  weight: ["400"],
  variable: "--font-russo",
  display: "swap",
  preload: false,
});

export const metadata: Metadata = {
  title: "MC: MadCompany — Закрытый мессенджер и звонки",
  description:
    "Приватный мессенджер для переписок, каналов, розыгрышей и аудио/видеозвонков с фоновыми Push-уведомлениями.",
  manifest: "/manifest.webmanifest",
  applicationName: "MC: MadCompany",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "MadCompany",
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#07090D",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="ru"
      className={`${inter.variable} ${unbounded.variable} ${jetbrainsMono.variable} ${roboto.variable} ${manrope.variable} ${playfair.variable} ${oswald.variable} ${pacifico.variable} ${russoOne.variable} dark`}
    >
      <body className="bg-[#07090D] text-[#F2F4F7] font-sans antialiased selection:bg-[#C8FF00] selection:text-[#0A0C0F] overflow-hidden">
        {children}
      </body>
    </html>
  );
}
