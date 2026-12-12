import { z } from "zod";

const MAX_ENDPOINT_LENGTH = 2048;
const MAX_KEY_LENGTH = 256;

export const subscribeBodySchema = z.object({
  endpoint: z.url().max(MAX_ENDPOINT_LENGTH),
  keys: z.object({ p256dh: z.string().min(1).max(MAX_KEY_LENGTH), auth: z.string().min(1).max(MAX_KEY_LENGTH) }),
});

export const unsubscribeBodySchema = z.object({ endpoint: z.url().max(MAX_ENDPOINT_LENGTH) });
