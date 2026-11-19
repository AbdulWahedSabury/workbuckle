import type { ComponentProps, JSX, ReactNode } from "react";
import { Slot, Slottable } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

// A pill button in the public site's style, for actions inside a page (Next, Download, Add).
// Main actions carry a round chip at the end, like ArrowButton and CtaButton.
// Usage:
//   <ActionButton arrow onClick={…}>Next</ActionButton>                 chip with the flying arrow
//   <ActionButton chip={<DownloadIcon />} onClick={…}>Download</ActionButton>
//   <ActionButton variant="outline"><PlusIcon /> Add a job</ActionButton>
//   <ActionButton variant="ghost" size="icon" aria-label="Remove"><XIcon /></ActionButton>
//   <ActionButton asChild variant="outline" arrow><Link href="/x">Continue</Link></ActionButton>

export const focusRing =
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-dark";

export const actionButtonVariants = cva(
  [
    "group inline-flex shrink-0 cursor-pointer items-center justify-center gap-2.5 rounded-full",
    "font-heading text-[15px] font-semibold whitespace-nowrap",
    "transition-[background-color,border-color,color,box-shadow,translate] duration-300 ease-out active:scale-[0.98]",
    "disabled:pointer-events-none disabled:opacity-50",
    "[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
    focusRing,
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-primary text-on-primary shadow-[0_6px_16px_-6px_rgb(252_112_28/0.55)] hover:-translate-y-0.5 hover:bg-primary-dark hover:shadow-[0_10px_22px_-8px_rgb(252_112_28/0.7)]",
        dark: "bg-ink text-white shadow-[0_6px_16px_-8px_rgb(14_14_14/0.5)] hover:-translate-y-0.5 hover:bg-gray-1",
        outline: "border border-ink/15 bg-white text-ink hover:border-ink hover:bg-ink hover:text-white",
        ghost: "text-gray-1 hover:bg-gray-3 hover:text-ink",
      },
      size: {
        md: "h-12 px-6",
        icon: "size-11",
      },
      withChip: { true: "pr-1.5", false: "" },
    },
    compoundVariants: [{ size: "md", withChip: true, className: "pl-6" }],
    defaultVariants: { variant: "primary", size: "md", withChip: false },
  },
);

type Variant = NonNullable<VariantProps<typeof actionButtonVariants>["variant"]>;

/** The chip's colours: the opposite of the button, as on ArrowButton. */
const CHIP_TONE: Record<Variant, string> = {
  primary: "bg-ink text-white group-hover:bg-white group-hover:text-ink",
  dark: "bg-primary text-ink group-hover:bg-white",
  outline: "bg-primary text-ink",
  ghost: "bg-gray-3 text-ink group-hover:bg-white",
};

/** Two arrows: one flies out to the top right on hover while the other slides in. */
const FlyingArrow = (): JSX.Element => (
  <>
    <ArrowUpRight
      aria-hidden="true"
      strokeWidth={2.25}
      className="absolute transition-transform duration-500 group-hover:translate-x-5 group-hover:-translate-y-5"
    />
    <ArrowUpRight
      aria-hidden="true"
      strokeWidth={2.25}
      className="absolute -translate-x-5 translate-y-5 transition-transform duration-500 group-hover:translate-x-0 group-hover:translate-y-0"
    />
  </>
);

const Chip = ({ variant, children }: { variant: Variant; children: ReactNode }): JSX.Element => (
  <span
    aria-hidden="true"
    className={cn(
      "relative flex size-9 flex-none items-center justify-center overflow-hidden rounded-full transition-colors duration-500",
      CHIP_TONE[variant],
    )}
  >
    {children}
  </span>
);

type ActionButtonProps = ComponentProps<"button"> &
  Omit<VariantProps<typeof actionButtonVariants>, "withChip"> & {
    /** Render the child element (a Link) with the button's look. */
    asChild?: boolean;
    /** End with a round chip holding the flying arrow. */
    arrow?: boolean;
    /** End with a round chip holding this icon (a spinner while busy, a download icon...). */
    chip?: ReactNode;
  };

export function ActionButton({
  className,
  variant,
  size,
  asChild = false,
  arrow = false,
  chip,
  type = "button",
  children,
  ...props
}: ActionButtonProps): JSX.Element {
  const Comp = asChild ? Slot : "button";
  const chipContent = chip ?? (arrow ? <FlyingArrow /> : null);
  const tone: Variant = variant ?? "primary";

  return (
    <Comp
      className={cn(actionButtonVariants({ variant, size, withChip: chipContent !== null }), className)}
      {...(asChild ? {} : { type })}
      {...props}
    >
      <Slottable>{children}</Slottable>
      {chipContent !== null && <Chip variant={tone}>{chipContent}</Chip>}
    </Comp>
  );
}
