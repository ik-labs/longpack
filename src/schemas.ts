import { z } from 'zod';

export const MessageSchema = z.object({
  role: z.enum(['system', 'user', 'assistant']),
  content: z.string(),
  timestamp: z.number().optional(),
});
export type Message = z.infer<typeof MessageSchema>;

export const MemoryItemSchema = z.object({
  id: z.string().optional(),
  content: z.string(),
  metadata: z.record(z.any()).default({}),
  pinned: z.boolean().default(false),
  salience: z.number().default(0),
  tags: z.array(z.string()).default([]),
  createdAt: z.number().optional(),
  updatedAt: z.number().optional(),
});
export type MemoryItem = z.infer<typeof MemoryItemSchema>;

export const PackRequestSchema = z.object({
  messages: z.array(MessageSchema),
  memoryHints: z.array(z.string()).optional(),
  maxContextTokens: z.number().optional(),
});
export type PackRequest = z.infer<typeof PackRequestSchema>;

export const PackedItemSchema = z.object({
  type: z.enum(['message', 'memory']),
  id: z.string().optional(),
  role: z.enum(['system', 'user', 'assistant']).optional(),
  content: z.string(),
  tokens: z.number(),
  score: z.number().optional(),
});
export type PackedItem = z.infer<typeof PackedItemSchema>;

export const PackResponseSchema = z.object({
  items: z.array(PackedItemSchema),
  totalTokens: z.number(),
  budget: z.number(),
});
export type PackResponse = z.infer<typeof PackResponseSchema>;

export const StoreMemorySchema = z.object({
  items: z.array(MemoryItemSchema),
});
export type StoreMemory = z.infer<typeof StoreMemorySchema>;

export const RetrieveMemorySchema = z.object({
  query: z.string().default(''),
  limit: z.number().default(10),
  tags: z.array(z.string()).optional(),
});
export type RetrieveMemory = z.infer<typeof RetrieveMemorySchema>;

export const UpdatePolicySchema = z.object({
  recency: z.number().optional(),
  pinned: z.number().optional(),
  salience: z.number().optional(),
  semantic: z.number().optional(),
  dedup: z.number().optional(),
});
export type UpdatePolicy = z.infer<typeof UpdatePolicySchema>;

export const AnswerRequestSchema = z.object({
  messages: z.array(MessageSchema),
  maxContextTokens: z.number().optional(),
  jsonSchema: z.record(z.any()).optional(),
});
export type AnswerRequest = z.infer<typeof AnswerRequestSchema>;

export const AnswerResponseSchema = z.object({
  answer: z.string().optional(),
  tool: z.enum(['model']).default('model'),
  artifacts: z.object({
    pack: z.any(),
    prompt: z.any(),
    validation: z.any(),
  }).optional(),
});
export type AnswerResponse = z.infer<typeof AnswerResponseSchema>;
