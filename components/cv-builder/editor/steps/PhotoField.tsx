"use client";

// The optional CV photo: pick, change or remove. The file is shrunk and cropped in the browser
// (lib/cv-builder/photo.ts) and kept with the draft; only templates marked "With photo" print it.
import { useRef, useState, type JSX } from "react";
import { ImagePlusIcon, Trash2Icon } from "lucide-react";
import { useCvEditor } from "@/components/cv-builder/editor/CvEditorContext";
import { labelClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { setPersonal } from "@/lib/cv-builder/edit";
import { preparePhoto } from "@/lib/cv-builder/photo";
import { updateCvDraft } from "@/lib/cv-builder/storage";
import { cn } from "@/lib/utils";

export const PhotoField = ({ photo }: { photo: string | null }): JSX.Element => {
  const { fields } = useCvEditor().copy.editor;
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState(false);

  const pick = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    try {
      const dataUrl = await preparePhoto(file);
      setError(false);
      updateCvDraft((cv) => setPersonal(cv, "photo", dataUrl));
    } catch {
      setError(true);
    }
  };

  return (
    <div className="sm:col-span-2">
      <p className={labelClass}>{fields.photo}</p>
      <div className="mt-3 flex flex-wrap items-center gap-4">
        {photo && (
          // The visitor's own photo, from their device.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photo} alt="" className="size-16 rounded-full border border-ink/10 object-cover" />
        )}
        <input
          ref={input}
          id="cv-photo"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-describedby="cv-photo-hint"
          onChange={(event) => {
            void pick(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <ActionButton variant="outline" onClick={() => input.current?.click()}>
          <ImagePlusIcon aria-hidden="true" />
          {photo ? fields.photoChange : fields.photoAdd}
        </ActionButton>
        {photo && (
          <ActionButton variant="ghost" onClick={() => updateCvDraft((cv) => setPersonal(cv, "photo", null))}>
            <Trash2Icon aria-hidden="true" />
            {fields.photoRemove}
          </ActionButton>
        )}
      </div>
      <p id="cv-photo-hint" className={cn("mt-2", mutedTextClass)}>
        {fields.photoHint}
      </p>
      {error && (
        <p role="alert" className="mt-1 font-body text-base font-medium text-red-700">
          {fields.photoError}
        </p>
      )}
    </div>
  );
};
