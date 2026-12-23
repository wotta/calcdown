export type ErrorCode =
  | 'syntax' | 'unknown-name' | 'unknown-function' | 'unknown-unit' | 'type' | 'unit-mismatch' | 'argument'
  | 'division-by-zero' | 'not-finite' | 'invalid-date' | 'circular' | 'dependency' | 'duplicate' | 'reserved'
  | 'outside-table' | 'nothing-above' | 'too-complex' | 'internal';

export class CalcError extends Error {
  readonly code: ErrorCode;
  constructor(code: ErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export function fail(code: ErrorCode, message: string): never {
  throw new CalcError(code, message);
}

export function toCalcError(error: unknown): CalcError {
  if (error instanceof CalcError) return error;
  if (error instanceof RangeError) return new CalcError('too-complex', 'Formula is nested too deeply');
  return new CalcError('internal', 'Could not calculate this');
}
