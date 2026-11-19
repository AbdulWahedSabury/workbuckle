"use client";

// What every part of the CV editor needs besides the CV itself: the words, the page language and
// a way to jump to another step. Given once by CvEditor, so the steps take only the CV.
// Usage:
//   <CvEditorProvider value={{ copy, locale, goTo }}> … </CvEditorProvider>
//   const { copy, locale, goTo } = useCvEditor();
import { createContext, useContext, type JSX, type ReactNode } from "react";
import type { CvBuilderCopy, CvStepKey } from "@/lib/cv-builder/copy";
import type { Locale } from "@/types/locale";

export type CvEditorContextValue = {
  copy: CvBuilderCopy;
  locale: Locale;
  goTo: (step: CvStepKey) => void;
};

const CvEditorContext = createContext<CvEditorContextValue | null>(null);

export const CvEditorProvider = ({
  value,
  children,
}: {
  value: CvEditorContextValue;
  children: ReactNode;
}): JSX.Element => <CvEditorContext.Provider value={value}>{children}</CvEditorContext.Provider>;

export const useCvEditor = (): CvEditorContextValue => {
  const value = useContext(CvEditorContext);
  if (!value) throw new Error("useCvEditor must be used inside CvEditorProvider");
  return value;
};
