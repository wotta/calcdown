export type ErrorCode =
  | 'syntax' | 'unknown-name' | 'unknown-function' | 'unknown-unit' | 'type' | 'unit-mismatch' | 'argument'
  | 'division-by-zero' | 'not-finite' | 'invalid-date' | 'circular' | 'dependency' | 'duplicate' | 'reserved'
  | 'function' | 'outside-table' | 'nothing-above' | 'too-complex' | 'internal';

// Not an Error on purpose: those record a stack trace, which is slow when thousands of formulas depend on a broken one.
export class CalcError {
  readonly code: ErrorCode;
  readonly message: string;
  constructor(code: ErrorCode, message: string) {
    this.code = code;
    this.message = message;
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
