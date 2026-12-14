import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PageHeader from "@/components/admin/PageHeader";
import JobForm from "@/components/admin/JobForm";
import { updateJob } from "@/lib/admin/actions/jobs";
import { requireAdmin } from "@/lib/admin/auth";
import { getJob, getJobFormOptions } from "@/lib/admin/queries";
import { translationFormValues } from "@/lib/admin/translations";
import { JOB_TRANSLATABLE_FIELDS } from "@/schemas/AdminSchemas";

export const metadata: Metadata = { title: "Edit job" };

export default async function EditJobPage({ params }: PageProps<"/admin/jobs/[id]/edit">) {
  await requireAdmin();
  const { id } = await params;
  const job = await getJob(id);
  if (!job) notFound();
  const options = await getJobFormOptions(job.jobCategoryId);

  return (
    <>
      <PageHeader title="Edit job" description={job.title} />
      <JobForm
        action={updateJob.bind(null, job.id)}
        initialJob={{
          title: job.title,
          salary: job.salary,
          salaryMin: job.salaryMin?.toString() ?? "",
          salaryMax: job.salaryMax?.toString() ?? "",
          salaryCurrency: job.salaryCurrency ?? "",
          salaryPeriod: job.salaryPeriod ?? "",
          experience: job.experience,
          totalPositions: String(job.totalPositions),
          clientId: job.clientId,
          cityId: job.cityId,
          jobTypeId: job.jobTypeId,
          jobCategoryId: job.jobCategoryId,
          // Jobs saved before positions existed have none: the admin picks one now.
          positionId: job.positionId ?? "",
          campaignId: job.campaignId ?? "",
          description: job.description,
          responsibilities: job.responsibilities,
          requirements: job.requirements,
          benefits: job.benefits,
          status: job.status,
          translations: translationFormValues(job.translations, JOB_TRANSLATABLE_FIELDS),
        }}
        options={options}
        filledPositions={job.filledPositions}
        submitLabel="Save changes"
      />
    </>
  );
}
