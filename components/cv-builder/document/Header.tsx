// The top of a CV: the name and job wanted, the contact line, and the photo (or initials).
import type { JSX } from "react";
import type { CvStyle } from "@/components/cv-builder/document/primitives";
import { contactItems, initials, type Ctx, type Tone } from "@/components/cv-builder/document/sheet-context";
import { fullName, type CvData } from "@/lib/cv-builder/model";

type Align = "start" | "center";

/** The photo, or the initials in a ring when there is none, for templates with a photo. */
export const Portrait = ({ ctx, cv, tone }: { ctx: Ctx; cv: CvData; tone: Tone }): JSX.Element | null => {
  // Named Photo here: it is the CV's own building block, not an HTML <img>.
  const { View, Text, Image: Photo } = ctx.ui;
  const { spec, s } = ctx;
  if (!spec.photo) return null;

  const frame: CvStyle = { width: s.photo, height: s.photo, borderRadius: s.photo / 2 };
  if (cv.personal.photo) return <Photo src={cv.personal.photo} style={{ ...frame, objectFit: "cover" }} />;

  const letters = initials(cv);
  if (!letters) return null;
  const ring = 1.5;
  return (
    <View
      style={{
        ...frame,
        alignItems: "center",
        justifyContent: "center",
        borderTopWidth: ring,
        borderRightWidth: ring,
        borderBottomWidth: ring,
        borderLeftWidth: ring,
        borderTopColor: tone.muted,
        borderRightColor: tone.muted,
        borderBottomColor: tone.muted,
        borderLeftColor: tone.muted,
      }}
    >
      <Text style={{ fontSize: 26, fontWeight: 800, color: tone.text }}>{letters}</Text>
    </View>
  );
};

type NameBlockProps = {
  ctx: Ctx;
  cv: CvData;
  tone: Tone;
  align: Align;
  /** Shown while the name is empty (the preview); empty for the PDF. */
  placeholder: string;
};

export const NameBlock = ({ ctx, cv, tone, align, placeholder }: NameBlockProps): JSX.Element => {
  const { View, Text } = ctx.ui;
  const { s } = ctx;
  const name = fullName(cv.personal);
  const headline = cv.personal.headline.trim();
  const textAlign = align === "center" ? "center" : "left";
  const large = ctx.spec.largeName === true;

  return (
    <View style={{ alignItems: align === "center" ? "center" : "flex-start" }}>
      <Text
        style={{
          fontSize: large ? s.name + 7 : s.name,
          fontWeight: 800,
          lineHeight: large ? 1.08 : 1.15,
          letterSpacing: large ? -0.5 : -0.2,
          color: name ? tone.text : tone.muted,
          textAlign,
        }}
      >
        {name || placeholder}
      </Text>
      {headline && (
        <Text
          style={{
            marginTop: large ? 5 : 3,
            fontSize: large ? s.headline + 1 : s.headline,
            fontWeight: 500,
            color: tone.muted,
            textAlign,
          }}
        >
          {headline}
        </Text>
      )}
    </View>
  );
};

/** Contact details on one line, separated by dots. */
export const ContactLine = ({
  ctx,
  cv,
  tone,
  align,
}: {
  ctx: Ctx;
  cv: CvData;
  tone: Tone;
  align: Align;
}): JSX.Element | null => {
  const { Text } = ctx.ui;
  const items = contactItems(cv);
  if (items.length === 0) return null;
  return (
    <Text style={{ marginTop: 8, fontSize: ctx.s.small, color: tone.text, textAlign: align === "center" ? "center" : "left" }}>
      {items.join("   ·   ")}
    </Text>
  );
};
