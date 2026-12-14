"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function RefreshWhilePending({ pending }: { pending: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending) return;
    let checks = 0;
    const timer = setInterval(() => {
      router.refresh();
      checks += 1;
      if (checks >= 30) clearInterval(timer);
    }, 4000);
    return () => clearInterval(timer);
  }, [pending, router]);
  return null;
}
