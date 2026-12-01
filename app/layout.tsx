import "./globals.css";
import type { Metadata, Viewport } from "next";
import TopBar from "./topbar";

export const metadata: Metadata = {
  title: "GL Creator Outreach",
  description: "Upload a campaign roster and lock creator collaborations in a day.",
};
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0a1740",
};

// Apply a saved theme before paint so there's no flash.
const themeInit = `try{var t=localStorage.getItem('pp-theme');document.documentElement.setAttribute('data-theme',t||'dark')}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Schibsted+Grotesk:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body>
        <a className="skip" href="#main">Skip to content</a>
        <TopBar />
        <main id="main">{children}</main>
        <footer className="foot">GL Skincare · Mumbai</footer>
      </body>
    </html>
  );
}
