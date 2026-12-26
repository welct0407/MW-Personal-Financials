/** An answer other than success, thrown from anywhere in a request. The code is safe to log; the details are not. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, unknown>;
  constructor(status: number, code: string, details: Record<string, unknown> = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
export const invalid = (field: string): Refusal => new Refusal(400, 'invalid_request', {field});
