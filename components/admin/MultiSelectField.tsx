"use client";

import { useEffect, useId, useState } from "react";
import { Check, ChevronDown, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { FieldShell, type BaseProps } from "./fields";

type Option = { value: string; label: string };

/** Case- and accent-insensitive form used for matching. */
function normalize(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

/**
 * A searchable select that picks any number of options (WAI-ARIA combobox with a
 * multi-select listbox). Chosen options show as removable chips; the list stays
 * open while picking. Controlled: the parent owns `value`. Also submits one
 * hidden input per chosen value under `name`, for plain form posts.
 */
export default function MultiSelectField({
  options,
  value,
  onChange,
  placeholder = "Search…",
  disabled,
  ...base
}: BaseProps & {
  options: readonly Option[];
  value: readonly string[];
  onChange: (value: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}) {
  const listId = useId();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const chosen = new Set(value);
  const needle = normalize(query.trim());
  const items = needle ? options.filter((o) => normalize(o.label).includes(needle)) : options;
  const chips = options.filter((o) => chosen.has(o.value));

  function toggle(option: Option) {
    onChange(chosen.has(option.value) ? value.filter((v) => v !== option.value) : [...value, option.value]);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return setOpen(true);
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((i) => (items.length ? (i + step + items.length) % items.length : 0));
    } else if (event.key === "Enter" && open) {
      // Pick the highlighted option instead of submitting the form.
      event.preventDefault();
      if (items[active]) toggle(items[active]);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    } else if (event.key === "Backspace" && !query && value.length) {
      onChange(value.slice(0, -1));
    }
  }

  const activeId = open && items[active] ? `${listId}-${active}` : undefined;
  const hasError = Boolean(base.error?.length);

  // Keep the keyboard-highlighted option visible in a long list.
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView({ block: "nearest" });
  }, [activeId]);

  return (
    <FieldShell {...base}>
      {value.map((v) => (
        <input key={v} type="hidden" name={base.name} value={v} />
      ))}
      <div className="relative">
        <div
          className={cn(
            "flex min-h-12 w-full flex-wrap items-center gap-1.5 rounded-xl border border-transparent bg-gray-3 py-2 pr-10 pl-2 transition-[border-color,box-shadow,background-color] hover:border-ink/10 focus-within:border-primary focus-within:bg-white focus-within:ring-4 focus-within:ring-primary/15",
            hasError && "border-red-500 bg-red-50/40",
            disabled && "pointer-events-none opacity-60"
          )}
        >
          {chips.map((option) => (
            <span key={option.value} className="inline-flex items-center gap-1 rounded-full border border-line bg-white py-0.5 pr-1 pl-2.5 text-xs font-medium text-ink">
              {option.label}
              <button
                type="button"
                aria-label={`Remove ${option.label}`}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => toggle(option)}
                className="flex size-5 items-center justify-center rounded-full text-gray-2 hover:bg-ink/5 hover:text-ink"
              >
                <X className="size-3" aria-hidden="true" />
              </button>
            </span>
          ))}
          <input
            id={base.name}
            type="text"
            role="combobox"
            autoComplete="off"
            disabled={disabled}
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-invalid={hasError || undefined}
            aria-describedby={hasError ? `${base.name}-error` : undefined}
            placeholder={chips.length ? "" : placeholder}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onClick={() => setOpen(true)}
            onBlur={() => {
              setQuery("");
              setOpen(false);
            }}
            onKeyDown={onKeyDown}
            className="h-8 min-w-24 flex-1 bg-transparent px-2 text-sm text-ink outline-none placeholder:text-gray-2/70"
          />
        </div>
        <ChevronDown
          aria-hidden="true"
          className={cn("pointer-events-none absolute top-4 right-3 size-4 text-gray-2 transition-transform", open && "rotate-180")}
        />

        {open && (
          <ul
            id={listId}
            role="listbox"
            aria-multiselectable="true"
            aria-label={base.label}
            className="absolute inset-x-0 top-full z-20 mt-2 max-h-64 overflow-y-auto rounded-xl border border-line bg-white p-1 shadow-lg"
          >
            {items.length ? (
              items.map((option, index) => {
                const isSelected = chosen.has(option.value);
                return (
                  <li
                    key={option.value}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    // mousedown, not click: it fires before the input's blur closes the list.
                    onMouseDown={(event) => {
                      event.preventDefault();
                      toggle(option);
                    }}
                    onMouseEnter={() => setActive(index)}
                    className={cn(
                      "flex cursor-pointer items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm text-ink",
                      index === active && "bg-gray-3",
                      isSelected && "font-semibold"
                    )}
                  >
                    <span className="truncate">{option.label}</span>
                    {isSelected && <Check className="size-4 shrink-0 text-primary-dark" aria-hidden="true" />}
                  </li>
                );
              })
            ) : (
              <li role="presentation" className="px-3 py-2 text-sm text-gray-2">
                {needle ? <>No matches for &ldquo;{query.trim()}&rdquo;</> : "No options"}
              </li>
            )}
          </ul>
        )}
      </div>
    </FieldShell>
  );
}
