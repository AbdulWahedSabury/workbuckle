import type { ReactNode } from "react";
import { NextIntlClientProvider } from "next-intl";
import { Toaster } from "sonner";
import QueryProvider from "@/providers/QueryProvider";
import SiteSettingProvider from "@/providers/SiteSettingProvider";
import type { Setting } from "@/types/setting";

/** Providers every page needs, shared by the public and the admin root layouts. */
export default function AppProviders({ setting, children }: { setting: Setting; children: ReactNode }) {
  return (
    <>
      <QueryProvider>
        <NextIntlClientProvider>
          <SiteSettingProvider setting={setting}>{children}</SiteSettingProvider>
        </NextIntlClientProvider>
      </QueryProvider>
      <Toaster />
    </>
  );
}
