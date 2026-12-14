"use client";

import { useState } from "react";
import Link from "next/link";
import MultiSelectField from "./MultiSelectField";

/**
 * The positions a person is suited for, inside a person form: submits one
 * `positionId` per choice. Keeps its own state, so choices survive a failed submit.
 */
export default function PositionsField({
  options,
  defaultValue = [],
  error,
}: {
  options: readonly { value: string; label: string }[];
  defaultValue?: readonly string[];
  error?: string[];
}) {
  const [chosen, setChosen] = useState<string[]>(() => [...defaultValue]);

  return (
    <MultiSelectField
      name="positionId"
      label="Positions"
      options={options}
      value={chosen}
      onChange={setChosen}
      placeholder={options.length ? "Search positions…" : "No positions yet"}
      disabled={!options.length}
      error={error}
      hint={
        options.length ? (
          "Used to filter the talent pool. Assigning them to a job adds its position automatically."
        ) : (
          <>
            No positions yet.{" "}
            <Link href="/admin/positions/new" className="font-medium text-ink hover:underline">
              Add one
            </Link>
            .
          </>
        )
      }
    />
  );
}
