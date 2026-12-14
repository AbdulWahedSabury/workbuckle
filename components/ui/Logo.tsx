"use client"
import { useSiteSetting } from "@/providers/SiteSettingProvider";
import Image from "next/image";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

interface LogoProps {
  href?: string;
}

/** The admin's logo (Settings) and the site name. Without a logo, a lettermark stands in. */
export default function Logo({ href = "/" }: LogoProps) {
  const { logo, name } = useSiteSetting();
  const t = useTranslations("layout.logo");
  return (
    <Link href={href} className="flex items-center gap-2.5" aria-label={t("label")}>
      {logo ? (
        <Image
          src={logo}
          alt={t("alt")}
          width={44}
          height={44}
          className="size-10 object-contain lg:size-11"
          preload
        />
      ) : (
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-xl bg-primary text-lg text-on-primary lg:size-11"
        >
          {name.charAt(0).toUpperCase()}
        </span>
      )}
      {name}
    </Link>
  );
}
