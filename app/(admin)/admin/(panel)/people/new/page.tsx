import type { Metadata } from "next";
import { connection } from "next/server";
import PageHeader from "@/components/admin/PageHeader";
import CandidateForm from "@/components/admin/CandidateForm";
import { requireAdmin } from "@/lib/admin/auth";
import { getPositionOptions } from "@/lib/admin/queries";
import { createCandidate } from "@/lib/admin/actions/candidates";

export const metadata: Metadata = { title: "New talent" };

/** Adds a person straight to the talent pool: no job, so createCandidate saves only the person. */
export default async function NewTalentPage() {
  await connection();
  await requireAdmin();
  const positions = await getPositionOptions();

  return (
    <>
      <PageHeader title="New talent" />
      <CandidateForm mode="talent" positions={positions} action={createCandidate} submitLabel="Add talent" />
    </>
  );
}
