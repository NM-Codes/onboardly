export const MIN_PASSWORD_LENGTH: number;
export function hashPassword(pw: string): Promise<string>;
export function validateUsername(u: unknown): boolean;
export function sqlString(s: string): string;
export function upsertSql(username: string, hash: string): string;
