import "@fontsource-variable/inter";
import "./globals.css";
import type { Metadata, Viewport } from "next";
import { Toaster } from "sonner";

export const metadata: Metadata = {
  title: { default: "Cadence", template: "%s · Cadence" },
  description: "Ton assistant d'organisation scolaire : emploi du temps, devoirs et planning de travail automatique.",
  applicationName: "Cadence",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f6f4" },
    { media: "(prefers-color-scheme: dark)", color: "#0e0e10" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body className="min-h-dvh font-sans">
        {children}
        <Toaster
          position="bottom-center"
          offset={{ bottom: 24 }}
          mobileOffset={{ bottom: "calc(72px + env(safe-area-inset-bottom))" }}
          toastOptions={{
            className: "!rounded-xl !border-border !bg-surface !text-text !shadow-md !text-[13px] !font-sans",
          }}
        />
      </body>
    </html>
  );
}
