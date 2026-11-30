import type { Diagnostic } from './types.ts';

export class Diagnostics {
  private readonly items: Diagnostic[] = [];

  error(d: Omit<Diagnostic, 'level'>): void {
    this.items.push({ ...d, level: 'error' });
  }

  warn(d: Omit<Diagnostic, 'level'>): void {
    this.items.push({ ...d, level: 'warning' });
  }

  list(): Diagnostic[] {
    return [...this.items];
  }

  hasErrors(): boolean {
    return this.items.some((d) => d.level === 'error');
  }

  /** One line per diagnostic: `error|warning file:line [CODE] message`; missing parts are omitted. */
  format(): string {
    return this.items.map(formatDiagnostic).join('\n');
  }
}

export function formatDiagnostic(d: Diagnostic): string {
  const parts: string[] = [d.level];
  if (d.file) parts.push(d.line === undefined ? d.file : `${d.file}:${d.line}`);
  if (d.code) parts.push(`[${d.code}]`);
  parts.push(d.message);
  return parts.join(' ');
}
