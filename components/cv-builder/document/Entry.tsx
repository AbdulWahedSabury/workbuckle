// A job or a school on the CV: title and dates, the place under it, then bullets.
// In "gutter" templates the dates sit in a narrow column on the left, beside a timeline line.
import type { JSX } from "react";
import { Bullets } from "@/components/cv-builder/document/lists";
import type { Ctx, Tone } from "@/components/cv-builder/document/sheet-context";

type EntryProps = {
  ctx: Ctx;
  title: string;
  place: string;
  dates: string;
  bullets: string[];
  tone: Tone;
};

/** The title, place and bullets: the same in both date styles. */
const EntryBody = ({ ctx, title, place, bullets, tone }: Omit<EntryProps, "dates">): JSX.Element => {
  const { Text } = ctx.ui;
  return (
    <>
      <Text style={{ fontWeight: 700, fontSize: ctx.s.body + 0.6 }}>{title}</Text>
      {place && <Text style={{ fontWeight: 500, color: tone.muted }}>{place}</Text>}
      {bullets.length > 0 && <Bullets ctx={ctx} items={bullets} tone={tone} />}
    </>
  );
};

const GutterEntry = ({ dates, ...props }: EntryProps): JSX.Element => {
  const { View, Text } = props.ctx.ui;
  const { s } = props.ctx;
  return (
    <View wrap={false} style={{ flexDirection: "row" }}>
      <Text
        style={{
          width: s.gutter,
          flexShrink: 0,
          paddingTop: 1,
          paddingRight: 8,
          fontSize: s.small,
          fontWeight: 500,
          color: props.tone.muted,
        }}
      >
        {dates}
      </Text>
      <View
        style={{
          flexGrow: 1,
          flexShrink: 1,
          paddingLeft: 10,
          paddingBottom: s.entry,
          borderLeftWidth: 0.75,
          borderLeftColor: props.tone.line,
        }}
      >
        <EntryBody {...props} />
      </View>
    </View>
  );
};

const InlineEntry = ({ ctx, title, place, dates, bullets, tone }: EntryProps): JSX.Element => {
  const { View, Text } = ctx.ui;
  const { s } = ctx;
  return (
    <View wrap={false} style={{ marginBottom: s.entry }}>
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <Text style={{ flexGrow: 1, flexShrink: 1, fontWeight: 700, fontSize: s.body + 0.6 }}>{title}</Text>
        {dates && (
          <Text style={{ flexShrink: 0, marginLeft: 10, fontSize: s.small, color: tone.muted, textAlign: "right" }}>
            {dates}
          </Text>
        )}
      </View>
      {place && <Text style={{ fontWeight: 500, color: tone.muted }}>{place}</Text>}
      {bullets.length > 0 && <Bullets ctx={ctx} items={bullets} tone={tone} />}
    </View>
  );
};

export const Entry = (props: EntryProps): JSX.Element =>
  props.ctx.spec.dates === "gutter" ? <GutterEntry {...props} /> : <InlineEntry {...props} />;
