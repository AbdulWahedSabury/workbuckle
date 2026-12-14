import Header from "@/components/layout/Header";
import Footer from "@/components/layout/Footer";
import MotionProvider from "@/components/motion/MotionProvider";

// Public-site chrome, rendered by the public root layout (app/[locale]/layout.tsx).
export default function SiteShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <MotionProvider>
        <main className="flex-1">{children}</main>
      </MotionProvider>
      <Footer />
    </>
  );
}
