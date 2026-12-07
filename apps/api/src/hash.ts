import { createHash } from 'node:crypto';

/** 同输入同输出（铁律 5）：jdHash 只由这四项决定。 */
export function computeJdHash(parts: {
  jobTitle: string;
  company?: string;
  businessLine?: string;
  jdText: string;
}): string {
  const payload = [parts.jobTitle, parts.company ?? '', parts.businessLine ?? '', parts.jdText]
    .map((part) => part.trim())
    .join('\u0001');
  return createHash('sha256').update(payload, 'utf8').digest('hex').slice(0, 32);
}

export function newId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
