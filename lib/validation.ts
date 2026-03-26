import { z } from "zod";

export const createInstanceSchema = z.object({
  name: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[a-z0-9][a-z0-9-]+$/, "Use lowercase letters, numbers, and hyphens only."),
  subdomain: z
    .string()
    .min(4)
    .max(128)
    .regex(/^[a-z0-9.-]+$/, "Use lowercase letters, numbers, dots, and hyphens only."),
  notes: z.string().max(500).optional().transform((value) => value?.trim() || "")
});

export const saveConfigSchema = z.object({
  content: z.string().min(2),
  summary: z.string().max(200).optional().transform((value) => value?.trim() || ""),
  redeploy: z.boolean().optional().default(false)
});

export const restoreConfigSchema = z.object({
  revisionId: z.string().min(1),
  redeploy: z.boolean().optional().default(false)
});

export const onboardingUpdateSchema = z.object({
  status: z.enum(["not_started", "needs_manual_onboarding", "in_progress", "blocked", "completed", "failed", "configured"]),
  note: z.string().max(1000).nullable().optional().transform((value) => value?.trim() || "")
});

export const saveMemorySchema = z.object({
  enabled: z.boolean().default(true),
  provider: z.string().min(2).max(40),
  model: z.string().min(2).max(120),
  extraPaths: z.array(z.string().min(1).max(200)).max(12).default(["notes", "docs"]),
  sessionTranscriptSearch: z.boolean().default(true),
  sessionHookMessages: z.number().int().min(1).max(200).default(20),
  autoRecall: z.boolean().default(true),
  autoCapture: z.boolean().default(true),
  topK: z.number().int().min(1).max(50).default(5),
  searchThreshold: z.number().min(0).max(1).default(0.3),
  redeploy: z.boolean().optional().default(false)
});

export const forgetMemorySchema = z
  .object({
    memoryId: z.string().min(1).optional().transform((value) => value?.trim() || ""),
    query: z.string().min(1).optional().transform((value) => value?.trim() || ""),
  })
  .refine((value) => Boolean(value.memoryId || value.query), {
    message: "Provide a memoryId or a query.",
    path: ["memoryId"],
  });
