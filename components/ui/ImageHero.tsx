import type { JSX, ReactNode } from "react";
import Image from "next/image";
import Reveal from "@/components/motion/Reveal";

// A full-width photo hero with an eyebrow, the page title and an intro centred on top of a dark
// overlay. Use a wide image: it is cropped to a banner.
// Usage: <ImageHero image="/images/tools/hero.jpg" imageAlt={…} eyebrow={…} title={…} description={…} />

type ImageHeroProps = {
  image: string;
  imageAlt: string;
  eyebrow: string;
  title: string;
  description: string;
  /** Extra content under the intro, such as a call to action. */
  children?: ReactNode;
};

export default function ImageHero({ image, imageAlt, eyebrow, title, description, children }: ImageHeroProps): JSX.Element {
  return (
    <section className="relative isolate flex min-h-[380px] items-center overflow-hidden bg-ink lg:min-h-[520px]">
      <Image src={image} alt={imageAlt} fill preload sizes="100vw" className="-z-20 object-cover object-center" />
      <div aria-hidden="true" className="absolute inset-0 -z-10 bg-ink/75" />

      <div className="container-site py-16 lg:py-24">
        <Reveal effect="slideInBottom" delay={0} offset={0} className="mx-auto max-w-3xl text-center">
          <span className="mb-4 inline-flex items-center rounded-full bg-primary px-4 py-1.5 text-xs font-semibold tracking-wider text-on-primary uppercase sm:text-sm">
            {eyebrow}
          </span>
          <h1 className="mb-5 text-5xl tracking-tight text-balance text-white lg:text-7xl">{title}</h1>
          <p className="mx-auto max-w-2xl text-base leading-relaxed text-pretty text-white sm:text-lg">{description}</p>
          {children && <div className="mt-8 flex justify-center">{children}</div>}
        </Reveal>
      </div>
    </section>
  );
}
