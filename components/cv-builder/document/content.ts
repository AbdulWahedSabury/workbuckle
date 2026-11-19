// The parts of a CV worth printing: entries and lines with no text are left out, so an empty CV
// is just the name. Shared by the sections and the sidebar planner.
import type { CvData } from "@/lib/cv-builder/model";

export type CvContent = {
  summary: string;
  jobs: CvData["experience"];
  schools: CvData["education"];
  certificates: CvData["certificates"];
  skills: string[];
  languages: CvData["languages"];
};

export const cvContent = (cv: CvData): CvContent => ({
  summary: cv.summary.trim(),
  jobs: cv.experience.filter((job) => job.role.trim() || job.employer.trim()),
  schools: cv.education.filter((school) => school.qualification.trim() || school.school.trim()),
  certificates: cv.certificates.filter((item) => item.name.trim()),
  skills: cv.skills.map((skill) => skill.trim()).filter(Boolean),
  languages: cv.languages.filter((language) => language.name.trim()),
});
