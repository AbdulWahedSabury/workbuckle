// Turns a CV into a PDF file, in the visitor's browser. Nothing is uploaded: @react-pdf/renderer
// lays out CvSheet with the PDF building blocks below and returns the file as a Blob.
// Usage (load it only when needed, it is large):
//   const { renderCvPdf } = await import("@/components/cv-builder/document/render-pdf");
//   const blob = await renderCvPdf(cv, copy.document);
//
// - Text is real, selectable text in Manrope (public/fonts/cv, SIL Open Font Licence), which covers
//   Latin, Greek and Cyrillic, so names in those alphabets print correctly.
// - A4, flowing onto as many pages as the CV needs. Jobs, schools and certificates never split
//   across two pages, and a section title never sits alone at the bottom of a page.
// - The file's title and author are the visitor's name (shown by PDF readers and ATS tools).
// - @react-pdf lays out with WebAssembly, which the CSP allows with 'wasm-unsafe-eval'
//   (next.config.ts).
import type { JSX } from "react";
import { Document, Font, Image as PdfImage, Page, Text, View, pdf } from "@react-pdf/renderer";
import { CvSheet } from "@/components/cv-builder/document/CvSheet";
import { CV_FONT_FAMILY, type CvPrimitives } from "@/components/cv-builder/document/primitives";
import type { CvDocumentCopy } from "@/lib/cv-builder/copy";
import { fullName, type CvData } from "@/lib/cv-builder/model";
import { CV_COLOURS } from "@/lib/cv-builder/templates";

/** Where the font files are served from. Tests pass a file path instead. */
const CV_FONT_BASE = "/fonts/cv";

let registeredBase: string | null = null;

/** Registers Manrope (400, 500, 700, 800) once per base, and turns off automatic hyphens. */
const registerCvFonts = (base: string): void => {
  if (registeredBase === base) return;
  Font.register({
    family: CV_FONT_FAMILY,
    fonts: [
      { src: `${base}/Manrope-Regular.ttf`, fontWeight: 400 },
      { src: `${base}/Manrope-Medium.ttf`, fontWeight: 500 },
      { src: `${base}/Manrope-Bold.ttf`, fontWeight: 700 },
      { src: `${base}/Manrope-ExtraBold.ttf`, fontWeight: 800 },
    ],
  });
  // Words stay whole. Very long ones (an email or a link) may break every 12 characters, so they
  // wrap inside a narrow column instead of running off the page.
  Font.registerHyphenationCallback((word) => (word.length > 24 ? (word.match(/.{1,12}/gu) ?? [word]) : [word]));
  registeredBase = base;
};

/** The PDF versions of the building blocks (see primitives.ts). */
const pdfPrimitives: CvPrimitives = {
  Page: ({ style, children }) => (
    <Page
      size="A4"
      style={{ fontFamily: CV_FONT_FAMILY, color: CV_COLOURS.ink, backgroundColor: CV_COLOURS.paper, ...style }}
    >
      {children}
    </Page>
  ),
  // Only the props that are set: @react-pdf checks whether a prop is present ('fixed' in props),
  // not its value, so fixed={undefined} would repeat a block on every page.
  View: ({ style, fixed, wrap, minPresenceAhead, children }) => (
    <View
      style={style}
      {...(fixed ? { fixed: true } : {})}
      {...(wrap === undefined ? {} : { wrap })}
      {...(minPresenceAhead === undefined ? {} : { minPresenceAhead })}
    >
      {children}
    </View>
  ),
  Text: ({ style, children }) => <Text style={style}>{children}</Text>,
  Image: ({ src, style }) => <PdfImage src={src} style={style} />,
};

const CvPdfDocument = ({ cv, copy }: { cv: CvData; copy: CvDocumentCopy }): JSX.Element => {
  const name = fullName(cv.personal);
  return (
    <Document
      title={name ? `${name} CV` : "CV"}
      author={name || undefined}
      creator="Work Buckle CV Builder"
      producer="Work Buckle CV Builder"
    >
      <CvSheet cv={cv} copy={copy} ui={pdfPrimitives} />
    </Document>
  );
};

/** The CV as a PDF file. */
export const renderCvPdf = async (
  cv: CvData,
  copy: CvDocumentCopy,
  fontBase: string = CV_FONT_BASE,
): Promise<Blob> => {
  registerCvFonts(fontBase);
  return pdf(<CvPdfDocument cv={cv} copy={copy} />).toBlob();
};
