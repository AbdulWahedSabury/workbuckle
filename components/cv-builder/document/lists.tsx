// The CV's small lists: bullet points, certificates, languages, and plain lines for a sidebar.
import type { JSX } from "react";
import type { Ctx, Tone } from "@/components/cv-builder/document/sheet-context";
import { levelLabel } from "@/lib/cv-builder/copy";
import { joinParts, type CvCertificate, type CvLanguage } from "@/lib/cv-builder/model";

export const Bullets = ({ ctx, items, tone }: { ctx: Ctx; items: string[]; tone: Tone }): JSX.Element => {
  const { View, Text } = ctx.ui;
  return (
    <View style={{ marginTop: 3 }}>
      {items.map((item, index) => (
        <View key={index} style={{ flexDirection: "row", marginBottom: 1.5 }}>
          <Text style={{ width: 9, color: tone.muted }}>•</Text>
          <Text style={{ flexGrow: 1, flexShrink: 1 }}>{item}</Text>
        </View>
      ))}
    </View>
  );
};

/** Certificates as lines: name, then issuer and year. */
export const CertificateList = ({
  ctx,
  items,
  tone,
}: {
  ctx: Ctx;
  items: CvCertificate[];
  tone: Tone;
}): JSX.Element => {
  const { View, Text } = ctx.ui;
  return (
    <View>
      {items.map((item) => {
        const detail = joinParts([item.issuer, item.year]);
        return (
          <View key={item.id} wrap={false} style={{ marginBottom: 4 }}>
            <Text style={{ fontWeight: 700, color: tone.text }}>{item.name}</Text>
            {detail && <Text style={{ fontSize: ctx.s.small, color: tone.muted }}>{detail}</Text>}
          </View>
        );
      })}
    </View>
  );
};

/** Languages with their levels: in a row on the page, stacked in a sidebar. */
export const LanguageList = ({
  ctx,
  items,
  tone,
  stacked,
}: {
  ctx: Ctx;
  items: CvLanguage[];
  tone: Tone;
  stacked: boolean;
}): JSX.Element => {
  const { View, Text } = ctx.ui;
  return (
    <View>
      {items.map((language) => (
        <View key={language.id} style={stacked ? { marginBottom: 4 } : { flexDirection: "row", marginBottom: 2 }}>
          <Text style={{ fontWeight: 700, color: tone.text, ...(stacked ? {} : { width: 110 }) }}>
            {language.name}
          </Text>
          <Text style={{ color: tone.muted, ...(stacked ? { fontSize: ctx.s.small } : {}) }}>
            {levelLabel(ctx.copy, language.level)}
          </Text>
        </View>
      ))}
    </View>
  );
};

/** A plain list of short lines in a sidebar: contact details or skills. */
export const LineList = ({ ctx, items, tone }: { ctx: Ctx; items: string[]; tone: Tone }): JSX.Element => {
  const { View, Text } = ctx.ui;
  return (
    <View>
      {items.map((item, index) => (
        <Text key={index} style={{ fontSize: ctx.s.small, color: tone.text, marginBottom: 2.5 }}>
          {item}
        </Text>
      ))}
    </View>
  );
};
