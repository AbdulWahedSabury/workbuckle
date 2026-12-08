// HTML versions of the CV building blocks (see primitives.ts), for the live preview and the
// template thumbnails. They copy @react-pdf's defaults, so CvSheet looks the same in both: every
// View is a flex column, borders are solid lines only where a width is set, and text keeps the
// line breaks the visitor typed.
// Usage: <CvSheet ui={htmlPrimitives} … /> inside CvPreview, which scales the page to fit.
import type { CSSProperties } from "react";
import { CV_FONT_FAMILY, type CvPrimitives, type CvStyle } from "@/components/cv-builder/document/primitives";
import { A4, CV_COLOURS } from "@/lib/cv-builder/templates";

/** @react-pdf's defaults: flex column, no borders until a width is set. */
const box: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  minWidth: 0,
  boxSizing: "border-box",
  borderStyle: "solid",
  borderTopWidth: 0,
  borderRightWidth: 0,
  borderBottomWidth: 0,
  borderLeftWidth: 0,
};

/** Every CvStyle key is also a valid CSS property with the same meaning. */
const css = (style?: CvStyle): CSSProperties => ({ ...style });

export const htmlPrimitives: CvPrimitives = {
  Page: ({ style, children }) => (
    <div
      style={{
        ...box,
        position: "relative",
        width: A4.width,
        minHeight: A4.height,
        backgroundColor: CV_COLOURS.paper,
        color: CV_COLOURS.ink,
        fontFamily: `"${CV_FONT_FAMILY}", sans-serif`,
        ...css(style),
      }}
    >
      {children}
    </div>
  ),
  View: ({ style, children }) => <div style={{ ...box, ...css(style) }}>{children}</div>,
  Text: ({ style, children }) => (
    <div style={{ margin: 0, whiteSpace: "pre-wrap", overflowWrap: "anywhere", ...css(style) }}>{children}</div>
  ),
  Image: ({ src, style }) => (
    // A data URL from the visitor's own device: next/image cannot optimise it, and it never leaves
    // the browser.
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" style={{ display: "block", ...css(style) }} />
  ),
};
