import { useMemo } from 'react';
import { marked } from 'marked';
import DOMPurify from 'dompurify';
import { cn } from '../lib/format';

export function Markdown({ content, className }: { content: string; className?: string }) {
  const html = useMemo(() => {
    const raw = marked.parse(content ?? '', { async: false, gfm: true, breaks: true });
    return DOMPurify.sanitize(typeof raw === 'string' ? raw : '');
  }, [content]);

  return (
    <div
      className={cn('prose-tf break-words', className)}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
