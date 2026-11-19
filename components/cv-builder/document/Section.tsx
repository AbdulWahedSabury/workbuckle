// A section of the CV: its title in the template's heading style, then its content.
// Usage: <Section ctx={ctx} title={copy.skills} tone={tone}>…</Section>
import type { JSX, ReactNode } from "react";
import type { Ctx, Tone } from "@/components/cv-builder/document/sheet-context";

type TitleProps = { ctx: Ctx; title: string; tone: Tone };

/** A short upright bar in the mark colour, then the title. */
const BarTitle = ({ ctx, title, tone }: TitleProps): JSX.Element => {
  const { View, Text } = ctx.ui;
  const { s } = ctx;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 7 }}>
      <View style={{ width: 3, height: s.title + 2, marginRight: 7, backgroundColor: tone.mark }} />
      <Text style={{ flexGrow: 1, flexShrink: 1, fontSize: s.title, fontWeight: 800, color: tone.accent }}>
        {title}
      </Text>
    </View>
  );
};

/** A small upper-case, widely spaced label. */
const CapsTitle = ({ ctx, title, tone }: TitleProps): JSX.Element => {
  const { Text } = ctx.ui;
  return (
    <Text
      style={{
        fontSize: ctx.s.caps,
        fontWeight: 800,
        letterSpacing: 1.3,
        textTransform: "uppercase",
        color: tone.accent,
        marginBottom: 7,
      }}
    >
      {title}
    </Text>
  );
};

/** The title with a thin line under it ("rule") or a short mark-coloured bar under it ("underline"). */
const LinedTitle = ({ ctx, title, tone }: TitleProps): JSX.Element => {
  const { View, Text } = ctx.ui;
  const rule = ctx.spec.heading === "rule";
  return (
    <View
      style={{
        marginBottom: 7,
        ...(rule ? { paddingBottom: 3, borderBottomWidth: 0.75, borderBottomColor: tone.line } : {}),
      }}
    >
      <Text style={{ fontSize: ctx.s.title, fontWeight: 800, color: tone.accent }}>{title}</Text>
      {!rule && <View style={{ marginTop: 3, width: 22, height: 2, backgroundColor: tone.mark }} />}
    </View>
  );
};

const SectionTitle = (props: TitleProps): JSX.Element => {
  switch (props.ctx.spec.heading) {
    case "bar":
      return <BarTitle {...props} />;
    case "caps":
      return <CapsTitle {...props} />;
    default:
      return <LinedTitle {...props} />;
  }
};

export const Section = ({ children, ...props }: TitleProps & { children: ReactNode }): JSX.Element => {
  const { View } = props.ctx.ui;
  return (
    <View style={{ marginBottom: props.ctx.s.section }}>
      {/* Never leave a title alone at the bottom of a PDF page. */}
      <View minPresenceAhead={40}>
        <SectionTitle {...props} />
      </View>
      {children}
    </View>
  );
};
