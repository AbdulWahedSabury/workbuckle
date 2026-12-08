// One component per page layout. CvSheet picks one from the template spec.
// - SidebarLayout: a coloured column on one side, the main column flowing beside it
// - BannerLayout: a coloured band across the top holding the name, contact and photo
// - SplitLayout: name on the left, contact details stacked on the right
// - SingleLayout: name and contact line, then every section
import type { JSX } from "react";
import type { CvContent } from "@/components/cv-builder/document/content";
import { ContactLine, NameBlock, Portrait } from "@/components/cv-builder/document/Header";
import type { CvStyle } from "@/components/cv-builder/document/primitives";
import { MAIN_SHORT_SECTIONS, MainBody, SideSection } from "@/components/cv-builder/document/sections";
import {
  contactItems,
  pageTone,
  surfaceOf,
  surfaceTone,
  type Ctx,
} from "@/components/cv-builder/document/sheet-context";
import { planSidebar } from "@/components/cv-builder/document/sidebar-plan";
import type { CvData } from "@/lib/cv-builder/model";

export type LayoutProps = {
  ctx: Ctx;
  cv: CvData;
  content: CvContent;
  /** The name shown while the name is empty. */
  placeholder: string;
};

/** The page padding every layout but the sidebar uses. */
const pageStyle = (ctx: Ctx): CvStyle => ({
  paddingTop: ctx.s.page,
  paddingBottom: ctx.s.page,
  paddingLeft: ctx.s.page,
  paddingRight: ctx.s.page,
  fontSize: ctx.s.body,
  lineHeight: 1.45,
});

/** The sidebar's coloured background, repeated on every PDF page. */
const SidebarBackground = ({ ctx }: { ctx: Ctx }): JSX.Element => {
  const { View } = ctx.ui;
  const { spec, s } = ctx;
  const onRight = spec.side === "right";
  const { background, edge } = surfaceOf(spec);
  const edgeStyle: CvStyle = !edge
    ? {}
    : onRight
      ? { borderLeftWidth: 0.75, borderLeftColor: edge }
      : { borderRightWidth: 0.75, borderRightColor: edge };
  return (
    <View
      fixed
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        ...(onRight ? { right: 0 } : { left: 0 }),
        width: s.sidebar,
        backgroundColor: background,
        ...edgeStyle,
      }}
    />
  );
};

export const SidebarLayout = ({ ctx, cv, content, placeholder }: LayoutProps): JSX.Element => {
  const { Page, View } = ctx.ui;
  const { spec, s } = ctx;
  const page = pageTone(spec);
  const side = surfaceTone(spec);
  const plan = planSidebar(cv, content, ctx.copy, spec);
  const onRight = spec.side === "right";

  // The main column flows beside the sidebar, so it breaks across pages like any single-column CV.
  // The sidebar's colour repeats on every page; its content sits on page 1.
  return (
    <Page
      style={{
        ...pageStyle(ctx),
        paddingLeft: onRight ? s.page : s.sidebar + 26,
        paddingRight: onRight ? s.sidebar + 26 : s.page,
      }}
    >
      <SidebarBackground ctx={ctx} />
      <View
        style={{
          position: "absolute",
          top: s.page,
          ...(onRight ? { right: 0 } : { left: 0 }),
          width: s.sidebar,
          paddingLeft: 22,
          paddingRight: 18,
        }}
      >
        {spec.photo && (
          <View style={{ marginBottom: 18 }}>
            <Portrait ctx={ctx} cv={cv} tone={side} />
          </View>
        )}
        {plan.side.map((section) => (
          <SideSection key={section} section={section} cv={cv} ctx={ctx} content={content} tone={side} />
        ))}
      </View>
      <View style={{ marginBottom: s.section + 4 }}>
        <NameBlock ctx={ctx} cv={cv} tone={page} align="start" placeholder={placeholder} />
      </View>
      <MainBody ctx={ctx} content={content} tone={page} extra={plan.main} />
    </Page>
  );
};

export const BannerLayout = ({ ctx, cv, content, placeholder }: LayoutProps): JSX.Element => {
  const { Page, View } = ctx.ui;
  const { s } = ctx;
  const band = surfaceTone(ctx.spec);
  return (
    <Page style={pageStyle(ctx)}>
      <View
        style={{
          // Out to the page edges: the band runs the full width at the very top of page 1.
          marginTop: -s.page,
          marginLeft: -s.page,
          marginRight: -s.page,
          marginBottom: s.section + 4,
          paddingTop: s.page - 6,
          paddingBottom: 24,
          paddingLeft: s.page,
          paddingRight: s.page,
          backgroundColor: surfaceOf(ctx.spec).background,
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <View style={{ flexGrow: 1, flexShrink: 1, paddingRight: 16 }}>
          <NameBlock ctx={ctx} cv={cv} tone={band} align="start" placeholder={placeholder} />
          <ContactLine ctx={ctx} cv={cv} tone={band} align="start" />
        </View>
        <Portrait ctx={ctx} cv={cv} tone={band} />
      </View>
      <MainBody ctx={ctx} content={content} tone={pageTone(ctx.spec)} extra={MAIN_SHORT_SECTIONS} />
    </Page>
  );
};

export const SplitLayout = ({ ctx, cv, content, placeholder }: LayoutProps): JSX.Element => {
  const { Page, View, Text } = ctx.ui;
  const { s } = ctx;
  const page = pageTone(ctx.spec);
  const contact = contactItems(cv);
  return (
    <Page style={pageStyle(ctx)}>
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: s.section + 4,
          paddingBottom: 14,
          borderBottomWidth: 0.75,
          borderBottomColor: page.line,
        }}
      >
        <View style={{ flexGrow: 1, flexShrink: 1, paddingRight: 16 }}>
          <NameBlock ctx={ctx} cv={cv} tone={page} align="start" placeholder={placeholder} />
        </View>
        {contact.length > 0 && (
          <View style={{ flexShrink: 0, width: 190 }}>
            {contact.map((item, index) => (
              <Text key={index} style={{ fontSize: s.small, color: page.text, textAlign: "right", marginBottom: 1.5 }}>
                {item}
              </Text>
            ))}
          </View>
        )}
      </View>
      <MainBody ctx={ctx} content={content} tone={page} extra={MAIN_SHORT_SECTIONS} />
    </Page>
  );
};

export const SingleLayout = ({ ctx, cv, content, placeholder }: LayoutProps): JSX.Element => {
  const { Page, View } = ctx.ui;
  const { spec, s } = ctx;
  const page = pageTone(spec);
  return (
    <Page style={pageStyle(ctx)}>
      <View style={{ marginBottom: s.section + 4, alignItems: spec.align === "center" ? "center" : "flex-start" }}>
        <NameBlock ctx={ctx} cv={cv} tone={page} align={spec.align} placeholder={placeholder} />
        <ContactLine ctx={ctx} cv={cv} tone={page} align={spec.align} />
      </View>
      <MainBody ctx={ctx} content={content} tone={page} extra={MAIN_SHORT_SECTIONS} />
    </Page>
  );
};
