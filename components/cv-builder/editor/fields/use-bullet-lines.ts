"use client";

// The editing behaviour behind BulletEditor: the text as lines, and what typing, Enter, Backspace
// and the arrow keys do to them.
// - Enter splits the line at the cursor; on the last filled line it moves to the new-line row.
// - Backspace at the start of a line joins it to the one above.
// - Pasting several lines adds a bullet for each.
// - Arrow up and down at the edges of a line move between lines.
// - Nothing is saved past the field's limit.
import { useEffect, useRef, type KeyboardEvent } from "react";

type Focus = { row: number; at: number };

/** Drops empty lines at the end, so the last row is always the one empty "new line". */
const tidy = (lines: string[]): string => {
  const kept = [...lines];
  while (kept.length > 0 && kept[kept.length - 1].trim() === "") kept.pop();
  return kept.join("\n");
};

export function useBulletLines(value: string, max: number, onChange: (value: string) => void) {
  const lines = value === "" ? [] : value.split("\n");
  const inputs = useRef<(HTMLTextAreaElement | null)[]>([]);
  /** Where the cursor goes after the next render. */
  const pendingFocus = useRef<Focus | null>(null);

  const focusRow = ({ row, at }: Focus): void => {
    const input = inputs.current[row];
    if (!input) return;
    input.focus();
    const position = Math.min(at, input.value.length);
    input.setSelectionRange(position, position);
  };

  useEffect(() => {
    if (!pendingFocus.current) return;
    focusRow(pendingFocus.current);
    pendingFocus.current = null;
  });

  const commit = (next: string[], focus?: Focus): void => {
    const text = tidy(next);
    if (text.length > max) return;
    if (focus) pendingFocus.current = focus;
    onChange(text);
  };

  const change = (row: number, text: string): void => {
    const parts = text.split(/\r?\n/);
    const next = [...lines];
    next.splice(row, row < lines.length ? 1 : 0, ...parts);
    const last = parts.length - 1;
    commit(next, last > 0 ? { row: row + last, at: parts[last].length } : undefined);
  };

  const enter = (row: number, input: HTMLTextAreaElement): void => {
    if (row >= lines.length) return;
    const before = input.value.slice(0, input.selectionStart);
    const after = input.value.slice(input.selectionEnd);
    if (row === lines.length - 1 && after === "") return focusRow({ row: row + 1, at: 0 });
    const next = [...lines];
    next.splice(row, 1, before, after);
    commit(next, { row: row + 1, at: 0 });
  };

  const joinUp = (row: number): void => {
    const above = lines[row - 1] ?? "";
    if (row >= lines.length) return focusRow({ row: row - 1, at: above.length });
    const next = [...lines];
    next.splice(row - 1, 2, above + lines[row]);
    commit(next, { row: row - 1, at: above.length });
  };

  const keyDown = (row: number, event: KeyboardEvent<HTMLTextAreaElement>): void => {
    const input = event.currentTarget;
    const { selectionStart: start, selectionEnd: end } = input;
    const atStart = start === 0 && end === 0;
    let handled = true;
    if (event.key === "Enter" && !event.shiftKey) enter(row, input);
    else if (event.key === "Backspace" && atStart && row > 0) joinUp(row);
    else if (event.key === "ArrowUp" && start === 0 && row > 0) focusRow({ row: row - 1, at: Number.MAX_SAFE_INTEGER });
    else if (event.key === "ArrowDown" && end === input.value.length && row < lines.length) focusRow({ row: row + 1, at: 0 });
    else handled = false;
    if (handled) event.preventDefault();
  };

  const remove = (row: number): void => {
    const next = lines.filter((_, index) => index !== row);
    commit(next, { row: Math.min(row, next.length), at: 0 });
  };

  /** Every filled line, then the empty row where a new bullet starts. */
  const rows = [...lines, ""];

  return { rows, newRow: lines.length, inputs, change, keyDown, remove };
}
