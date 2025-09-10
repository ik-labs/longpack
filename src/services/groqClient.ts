import OpenAI from 'openai';
import { z } from 'zod';
import Ajv, { ValidateFunction } from 'ajv';
import { config } from '../config';

function modelForProfile(): string {
  if (config.modelName && config.modelName.trim().length > 0) return config.modelName;
  // Default both profiles to gpt-oss for compatibility unless overridden
  return 'openai/gpt-oss-20b';
}

export function getGroqClient() {
  const client = new OpenAI({ baseURL: config.groq.baseURL, apiKey: config.groq.apiKey });
  return client;
}

const ajv = new Ajv({ allErrors: true, strict: false });

export async function callJSON<T>({
  system,
  user,
  zodSchema,
  jsonSchema,
}: {
  system: string;
  user: string;
  zodSchema?: z.ZodTypeAny;
  jsonSchema?: Record<string, any>;
}): Promise<{ parsed: T; raw: string; repaired: boolean; validator: 'ajv' | 'zod' | 'none' }>{
  const client = getGroqClient();
  const model = modelForProfile();

  // First try: ask for JSON object (response_format). If model/endpoint doesn't support, fallback without it.
  let text: string | null = null;
  try {
    const first = await client.chat.completions.create({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
      response_format: { type: 'json_object' as any },
    } as any);
    text = first.choices?.[0]?.message?.content || '{}';
  } catch (e: any) {
    const msg = String(e?.message || e);
    // If model not found, surface a clear error
    if (msg.includes('does not exist') || e?.status === 404) {
      throw new Error(`Model not found: ${model}. Set MODEL_NAME=openai/gpt-oss-20b in .env or use MODEL_PROFILE=demo.`);
    }
    // Fallback call without response_format
    const strictSystem = `${system}\n\nCRITICAL: Return ONLY a valid JSON object. No markdown, no prose.`;
    const second = await client.chat.completions.create({
      model,
      temperature: 0.2,
      messages: [
        { role: 'system', content: strictSystem },
        { role: 'user', content: user },
      ],
    } as any);
    text = second.choices?.[0]?.message?.content || '{}';
  }

  if (text == null) text = '{}';
  const attempt = safeParseJSON(text);

  // Validate using JSON Schema if provided
  if (jsonSchema) {
    let validate: ValidateFunction;
    try { validate = ajv.compile(jsonSchema); } catch (_) { validate = ((() => false) as any); }
    if (validate(attempt)) return { parsed: attempt as T, raw: text, repaired: false, validator: 'ajv' };
  } else if (zodSchema) {
    const parsed = zodSchema.safeParse(attempt);
    if (parsed.success) return { parsed: parsed.data as T, raw: text, repaired: false, validator: 'zod' };
  }

  // Single repair loop
  const schemaText = jsonSchema ? JSON.stringify(jsonSchema, null, 2) : (zodSchema ? zodSchema.toString() : 'N/A');
  const schemaLabel = jsonSchema ? 'JSON Schema' : 'Zod Schema';
  const repairPrompt = `The following JSON does not match the schema. Fix it and return ONLY valid JSON.\n\n${schemaLabel}:\n${schemaText}\n\nJSON:\n${text}`;
  const second = await client.chat.completions.create({
    model,
    temperature: 0,
    messages: [
      { role: 'system', content: 'You are a strict JSON transformer. Only output valid JSON, nothing else.' },
      { role: 'user', content: repairPrompt },
    ],
    response_format: { type: 'json_object' as any },
  } as any);

  const text2 = second.choices?.[0]?.message?.content || '{}';
  const attempt2 = safeParseJSON(text2);
  if (jsonSchema) {
    let validate: ValidateFunction;
    try { validate = ajv.compile(jsonSchema); } catch (_) { validate = ((() => false) as any); }
    if (validate(attempt2)) return { parsed: attempt2 as T, raw: text2, repaired: true, validator: 'ajv' };
  } else if (zodSchema) {
    const parsed2 = zodSchema.safeParse(attempt2);
    if (parsed2.success) return { parsed: parsed2.data as T, raw: text2, repaired: true, validator: 'zod' };
  }
  // fallback: return best-effort raw and cast
  return { parsed: attempt2 as T, raw: text2, repaired: true, validator: 'none' };
}

function safeParseJSON(txt: string): any {
  try {
    return JSON.parse(txt);
  } catch {
    // try to find JSON substring
    const start = txt.indexOf('{');
    const end = txt.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try { return JSON.parse(txt.slice(start, end + 1)); } catch {}
    }
    return {};
  }
}
