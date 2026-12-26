export type Severity = 'INFO' | 'WARNING' | 'ERROR';
/** One structured line for Cloud Logging. Never pass secrets, tokens, names, notes or amounts. */
export function log(severity: Severity, event: string, fields: Record<string, unknown> = {}): void {
  try { console.log(JSON.stringify({...fields, severity, event})); } catch {/* Logging never alters a response. */}
}
