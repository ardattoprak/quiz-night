import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Caveat_Brush, Nunito, Permanent_Marker } from "next/font/google";
import { LangReady } from "@/components/LangReady";
import "./globals.css";

const display = Barlow_Condensed({
  variable: "--font-barlow",
  subsets: ["latin", "latin-ext"],
  weight: ["500", "700", "800"],
});

const body = Nunito({
  variable: "--font-nunito",
  subsets: ["latin", "latin-ext"],
});

// Marker-pen titles. Permanent Marker has no
// Turkish letters (İ, Ş, Ğ), so Caveat Brush draws those.
const marker = Permanent_Marker({
  variable: "--font-permanent-marker",
  subsets: ["latin"],
  weight: "400",
});

const markerExt = Caveat_Brush({
  variable: "--font-caveat-brush",
  subsets: ["latin", "latin-ext"],
  weight: "400",
});

export const metadata: Metadata = {
  title: "Quiz Night",
  description: "A live quiz with friends: one host, everyone answers on their own screen.",
};

export const viewport: Viewport = {
  themeColor: "#ffffff",
};

// Runs before the first paint. The saved theme is applied, so dark-theme users
// never see a white flash. The page arrives in English; for a Turkish reader it
// stays hidden for the moment until <LangReady> has switched it.
const FIRST_PAINT = `(function(d){var g=function(k){try{return localStorage.getItem(k)}catch(e){}};if(g("qn-theme")==="dark")d.dataset.theme="dark";if((g("qn-lang")||navigator.language).toLowerCase().indexOf("tr")===0){d.lang="en";d.dataset.wait="";setTimeout(function(){delete d.dataset.wait},1500)}})(document.documentElement)`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      data-theme="light"
      suppressHydrationWarning
      className={`${display.variable} ${body.variable} ${marker.variable} ${markerExt.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: FIRST_PAINT }} />
      </head>
      <body className="flex min-h-full flex-col">
        {children}
        <LangReady />
      </body>
    </html>
  );
}
