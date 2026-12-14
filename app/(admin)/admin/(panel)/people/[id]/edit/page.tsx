import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PageHeader from "@/components/admin/PageHeader";
import PersonForm from "@/components/admin/PersonForm";
import { updatePerson } from "@/lib/admin/actions/candidates";
import { requireAdmin } from "@/lib/admin/auth";
import { getPerson, getPositionOptions } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Edit talent" };

export default async function EditPersonPage({ params }: PageProps<"/admin/people/[id]/edit">) {
  await requireAdmin();
  const { id } = await params;
  const [person, positionOptions] = await Promise.all([getPerson(id), getPositionOptions()]);
  if (!person) notFound();

  return (
    <>
      <PageHeader title="Edit talent" description={`${person.firstName} ${person.lastName}`} />
      <PersonForm
        action={updatePerson.bind(null, person.id)}
        positionOptions={positionOptions}
        cancelHref={`/admin/people/${person.id}`}
        person={{
          firstName: person.firstName,
          lastName: person.lastName,
          email: person.email,
          phone: person.phone,
          linkedin: person.linkedin,
          hasCv: Boolean(person.cvUrl),
          positionIds: person.positions.map(({ position }) => position.id),
        }}
      />
    </>
  );
}
