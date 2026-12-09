import type { Metadata } from "next";
import "@/app/globals.css";
import { htmlClassName } from "@/app/fonts";
import FlashToaster from "@/components/admin/FlashToaster";
import AppProviders from "@/components/layout/AppProviders";
import { readFlash } from "@/lib/admin/flash-server";
import { getSiteSetting } from "@/lib/site-settings";
import { defaultLocale } from "@/types/locale";

// Root layout of the admin panel (the public site has its own in app/[locale]),
// shared by the login page and the (panel) group. Auth and the sidebar shell
// live in (panel)/layout.tsx so /admin/login renders without them.
export const metadata: Metadata = {
  title: { default: "Admin", template: "%s · Admin | Work Buckle" },
  robots: { index: false, follow: false },
};

export default async function AdminRootLayout({ children }: LayoutProps<"/admin">) {
  // Re-rendered whenever a Server Action sets the flash cookie, so toasts
  // queued with setFlash() show up here even across a redirect.
  const [flash, setting] = await Promise.all([readFlash(), getSiteSetting()]);
  return (
    // The admin panel is English only.
    <html lang={defaultLocale} data-scroll-behavior="smooth" className={htmlClassName}>
      <body className="antialiased" suppressHydrationWarning>
        <AppProviders setting={setting}>
          {children}
          <FlashToaster flash={flash} />
        </AppProviders>
      </body>
    </html>
  );
}
