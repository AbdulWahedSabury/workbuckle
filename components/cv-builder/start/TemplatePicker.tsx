"use client";

// Every CV template as a card with a live thumbnail.
// Usage: <TemplatePicker copy={copy} /> on /tools/cv-builder/templates.
//
// - Thumbnails are the real templates (CvPreview, page 1), drawn with the visitor's own CV once it
//   has a name, and with the sample CV before that.
// - Choosing a template saves it on the draft (or starts a new draft with it) and opens the editor.
//   The visitor's details stay as they are, so the template can change at any time.
// - The thumbnail repeats the button's action for pointers; keyboards and screen readers use the
//   button, which names the template.
import type { JSX } from "react";
import { CheckIcon, ImageIcon } from "lucide-react";
import { CvPreview } from "@/components/cv-builder/document/CvPreview";
import { cardClass, mutedTextClass } from "@/components/cv-builder/ui/styles";
import { ActionButton } from "@/components/ui/ActionButton";
import { useRouter } from "@/i18n/navigation";
import { sampleCv, type CvBuilderCopy } from "@/lib/cv-builder/copy";
import { emptyCv, fullName, type CvData } from "@/lib/cv-builder/model";
import { CV_BUILDER_HREFS } from "@/lib/cv-builder/routes";
import { saveCvDraft, useCvDraft } from "@/lib/cv-builder/storage";
import { CV_TEMPLATES, isCvTemplateKey, type CvTemplateKey } from "@/lib/cv-builder/templates";
import { cn } from "@/lib/utils";

type TemplateItem = CvBuilderCopy["templates"]["items"][number] & { key: CvTemplateKey };

type TemplateCardProps = {
  item: TemplateItem;
  copy: CvBuilderCopy;
  shown: CvData;
  current: boolean;
  onChoose: () => void;
};

const TemplateCard = ({ item, copy, shown, current, onChoose }: TemplateCardProps): JSX.Element => {
  const { templates } = copy;
  return (
    <li
      className={cn(
        cardClass,
        "flex flex-col p-3 motion-safe:transition-[border-color,translate] motion-safe:duration-300 motion-safe:hover:-translate-y-1",
        current ? "border-primary ring-1 ring-primary" : "hover:border-ink/40",
      )}
    >
      <div aria-hidden="true" className="cursor-pointer overflow-hidden rounded-xl border border-ink/10" onClick={onChoose}>
        <CvPreview cv={shown} copy={copy.document} frame="page" />
      </div>
      <div className="flex flex-1 flex-col px-2 pt-4 pb-2">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 className="font-heading text-xl font-semibold text-ink">{item.name}</h2>
          {CV_TEMPLATES[item.key].photo && (
            <span className="inline-flex items-center gap-1.5 font-body text-xs font-bold tracking-wide text-gray-2 uppercase">
              <ImageIcon aria-hidden="true" className="size-3.5" />
              {templates.photo}
            </span>
          )}
        </div>
        <p className={cn("mt-1.5 flex-1", mutedTextClass)}>{item.text}</p>
        <ActionButton
          variant={current ? "outline" : "primary"}
          className="mt-4 self-start"
          aria-label={`${current ? templates.current : templates.choose}: ${item.name}`}
          arrow={!current}
          chip={current ? <CheckIcon /> : undefined}
          onClick={onChoose}
        >
          {current ? templates.current : templates.choose}
        </ActionButton>
      </div>
    </li>
  );
};

const isTemplateItem = (item: CvBuilderCopy["templates"]["items"][number]): item is TemplateItem =>
  isCvTemplateKey(item.key);

export const TemplatePicker = ({ copy }: { copy: CvBuilderCopy }): JSX.Element => {
  const router = useRouter();
  const draft = useCvDraft();
  const ownCv = draft && fullName(draft.personal) ? draft : null;

  const choose = (template: CvTemplateKey): void => {
    saveCvDraft(draft ? { ...draft, template } : emptyCv(template));
    router.push(CV_BUILDER_HREFS.edit);
  };

  return (
    <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {copy.templates.items.filter(isTemplateItem).map((item) => (
        <TemplateCard
          key={item.key}
          item={item}
          copy={copy}
          shown={ownCv ? { ...ownCv, template: item.key } : sampleCv(copy, item.key)}
          current={draft?.template === item.key}
          onChoose={() => choose(item.key)}
        />
      ))}
    </ul>
  );
};
