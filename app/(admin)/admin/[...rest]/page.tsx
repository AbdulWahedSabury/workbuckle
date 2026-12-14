import { notFound } from "next/navigation";

// An unknown admin URL (/admin/xyz). There is no app-wide 404 now that the
// site and the admin panel have separate root layouts, so this one renders
// Next.js's default 404 inside the admin root layout.
export default function UnknownAdminPage(): never {
  notFound();
}
