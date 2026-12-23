import { z } from 'zod';
import { normalizedEmailSchema } from './common';

export const portalAccessRequestSchema = z.object({
  email: normalizedEmailSchema,
});

export type PortalAccessRequestInput = z.infer<typeof portalAccessRequestSchema>;
