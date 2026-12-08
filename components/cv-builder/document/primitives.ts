// The four building blocks CvSheet draws a CV with. Two sets implement them:
// - HTML (html-primitives.tsx) for the live preview and the template thumbnails
// - PDF (render-pdf.tsx, @react-pdf/renderer) for the download
// so one template definition gives a preview and a PDF that match.
//
// Rules for code that uses them:
// - Numbers are PDF points; the preview draws them as CSS pixels on a 595 × 842 page, then scales.
// - Only the style keys in CvStyle: each one means the same thing in CSS and in @react-pdf.
//   (No shorthand padding/margin strings, no gap, no paddingHorizontal.)
// - Never put a Text inside a Text: @react-pdf would join them into one line, HTML would not.
// - Every View is a flex column unless it says flexDirection "row", as in @react-pdf.
import type { JSX, ReactNode } from "react";

type Align = "flex-start" | "center" | "flex-end" | "stretch";

export type CvStyle = {
  flexDirection?: "row" | "column";
  flexGrow?: number;
  flexShrink?: number;
  flexWrap?: "wrap" | "nowrap";
  alignItems?: Align;
  alignSelf?: Align;
  justifyContent?: "flex-start" | "center" | "flex-end" | "space-between";
  position?: "relative" | "absolute";
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
  width?: number | string;
  height?: number;
  minHeight?: number;
  marginTop?: number;
  marginRight?: number;
  marginBottom?: number;
  marginLeft?: number;
  paddingTop?: number;
  paddingRight?: number;
  paddingBottom?: number;
  paddingLeft?: number;
  backgroundColor?: string;
  color?: string;
  fontSize?: number;
  fontWeight?: 400 | 500 | 700 | 800;
  lineHeight?: number;
  letterSpacing?: number;
  textTransform?: "uppercase" | "none";
  textAlign?: "left" | "center" | "right";
  borderTopWidth?: number;
  borderBottomWidth?: number;
  borderLeftWidth?: number;
  borderRightWidth?: number;
  borderTopColor?: string;
  borderBottomColor?: string;
  borderLeftColor?: string;
  borderRightColor?: string;
  borderRadius?: number;
  objectFit?: "cover";
};

export type CvPrimitives = {
  /** One A4 page in the PDF (it flows onto more pages); one tall sheet in the preview. */
  Page: (props: { style?: CvStyle; children: ReactNode }) => JSX.Element;
  View: (props: {
    style?: CvStyle;
    /** PDF: repeat on every page (backgrounds). */
    fixed?: boolean;
    /** PDF: false keeps the block on one page. */
    wrap?: boolean;
    /** PDF: start a new page unless this much room (points) is left after the block. */
    minPresenceAhead?: number;
    children?: ReactNode;
  }) => JSX.Element;
  Text: (props: { style?: CvStyle; children?: ReactNode }) => JSX.Element;
  /** A photo as a data URL. Decorative in the preview. */
  Image: (props: { src: string; style?: CvStyle }) => JSX.Element;
};

/** The font family both renderers use (public/fonts/cv, declared in app/globals.css for HTML). */
export const CV_FONT_FAMILY = "Manrope CV";
