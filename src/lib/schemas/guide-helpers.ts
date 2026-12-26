import { z } from "zod";

export const subscriptionRows = z.array(
  z.object({
    amount: z
      .string()
      .regex(/^(?:\d{1,7}(?:[.,]\d{1,2})?)?$/)
      .transform((value) => Math.round(Number(value.replace(",", ".")) * 100)),
    annual: z.boolean(),
  }),
);

export const noticeInput = z.object({
  end: z.iso.date(),
  days: z
    .string()
    .regex(/^[1-9]\d{0,2}$/)
    .transform(Number),
});
