import type { CalcDocument } from '../engine.ts';

export interface JsonOptions { indent?: number }

export function json(document: CalcDocument, { indent = 2 }: JsonOptions = {}): string {
  return JSON.stringify(document, null, indent);
}
