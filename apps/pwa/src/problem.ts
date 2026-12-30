import type {Changed} from './records.ts';

/** A call that did not succeed. Status 0 means that no usable answer came back. */
export class Problem extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | undefined;
  /** The latest saved record, with a version conflict. */
  readonly current: Changed | undefined;
  constructor(status: number, code: string, field?: string, current?: Changed) {
    super(code);
    this.status = status;
    this.code = code;
    this.field = field;
    this.current = current;
  }
  /** The request never left the device, so nothing can have been saved. */
  get unsent(): boolean {return this.code === 'not_sent'}
  /** The change may have been saved: only the same request, sent again, can tell. */
  get unknown(): boolean {return this.status < 400 || this.status >= 500 || this.status === 408 || this.status === 429}
}
