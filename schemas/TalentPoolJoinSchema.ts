import { z } from "zod";
import { personSchema } from "./AdminSchemas";

/**
 * "Join our talent pool" on /tools: the person's contact details plus, optionally, the
 * position they want. The CV is checked separately with cvFileSchema.
 */
export const talentPoolJoinSchema = personSchema.extend({
  positionId: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().uuid("Choose a position from the list.").optional()
  ),
});

export type TalentPoolJoinFields = z.infer<typeof talentPoolJoinSchema>;

/** A position a visitor can pick on the form. */
export interface TalentPoolPositionOption {
  id: string;
  name: string;
}
