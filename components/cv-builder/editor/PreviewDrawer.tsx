"use client";

// The CV preview in a panel from the right, updating as the visitor types. A Radix Dialog: focus
// stays inside while it is open, Escape or the close button closes it and focus returns.
// The preview is only drawn while the panel is open.
import type { JSX } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { XIcon } from "lucide-react";
import { CvPreview } from "@/components/cv-builder/document/CvPreview";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { ActionButton } from "@/components/ui/ActionButton";
import type { CvData } from "@/lib/cv-builder/model";

type PreviewDrawerProps = { cv: CvData; open: boolean; onOpenChange: (open: boolean) => void };

export const PreviewDrawer = ({ cv, open, onOpenChange }: PreviewDrawerProps): JSX.Element => {
  const { copy } = useCvEditor();
  const { editor } = copy;
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-ink/50" />
        <Dialog.Content className="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-gray-3 shadow-xl outline-none sm:max-w-2xl">
          <div className="flex items-center justify-between gap-4 border-b border-ink/10 bg-white px-4 py-2">
            <Dialog.Title className="font-heading text-lg font-semibold text-ink">{editor.previewTitle}</Dialog.Title>
            <Dialog.Description className="sr-only">{editor.saved}</Dialog.Description>
            <Dialog.Close asChild>
              <ActionButton variant="ghost" size="icon" aria-label={editor.close}>
                <XIcon aria-hidden="true" className="size-5" />
              </ActionButton>
            </Dialog.Close>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">
            {open && <CvPreview cv={cv} copy={copy.document} namePlaceholder className="shadow-sm" />}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
