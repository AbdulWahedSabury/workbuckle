import { notFound } from "next/navigation";

// proxy.ts rewrites every public URL to /<locale>/..., so an unknown one
// (/xyz → /en/xyz) lands here and gets the site's 404 (app/[locale]/not-found.tsx).
export default function UnknownPublicPage(): never {
  notFound();
}
