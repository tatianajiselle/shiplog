import type { z } from 'zod';

export class ShiplogError extends Error {
  readonly details: ReadonlyArray<string>;

  constructor(message: string, details: ReadonlyArray<string> = []) {
    super(message);
    this.name = 'ShiplogError';
    this.details = details;
  }

  format(): string {
    return [this.message, ...this.details.map((line) => `  - ${line}`)].join('\n');
  }
}

export function describeIssues(error: z.ZodError): Array<string> {
  return error.issues.map((issue) => {
    const path = issue.path.map(String).join('.');
    return path ? `${path}: ${issue.message}` : issue.message;
  });
}
