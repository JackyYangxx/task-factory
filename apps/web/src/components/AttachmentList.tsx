import { FileText, Image as ImageIcon } from 'lucide-react';
import { attachmentUrl } from '../lib/api';
import type { Attachment } from '../lib/types';

function isImageAttachment(attachment: Attachment): boolean {
  return attachment.mimeType.startsWith('image/');
}

export function AttachmentList({ attachments }: { attachments?: Attachment[] | null }) {
  if (!attachments || attachments.length === 0) return null;

  const images = attachments.filter(isImageAttachment);

  return (
    <div className="flex flex-col gap-gutter-xs">
      <ul className="flex flex-wrap gap-2" aria-label="附件列表">
        {attachments.map((attachment) => {
          const url = attachmentUrl(attachment.id);
          const isImage = isImageAttachment(attachment);
          return (
            <li key={attachment.id}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                title={`下载 ${attachment.originalName}`}
                className="inline-flex items-center gap-1.5 max-w-full px-2 py-1 rounded border border-light-outline-variant dark:border-dark-outline-variant bg-light-surface-container-low dark:bg-dark-surface-container-high text-label-sm font-label text-light-on-surface dark:text-dark-on-surface hover:border-light-primary/50 dark:hover:border-dark-primary/50 cursor-pointer"
              >
                {isImage ? (
                  <ImageIcon
                    className="w-3.5 h-3.5 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  />
                ) : (
                  <FileText
                    className="w-3.5 h-3.5 shrink-0 text-light-on-surface-variant dark:text-dark-on-surface-variant"
                    aria-hidden="true"
                  />
                )}
                <span className="truncate max-w-[240px]">{attachment.originalName}</span>
              </a>
            </li>
          );
        })}
      </ul>
      {images.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {images.map((attachment) => {
            const url = attachmentUrl(attachment.id);
            return (
              <a
                key={attachment.id}
                href={url}
                target="_blank"
                rel="noreferrer"
                title={`查看 ${attachment.originalName}`}
                className="flex h-24 w-36 items-center justify-center rounded border border-light-outline-variant dark:border-dark-outline-variant overflow-hidden bg-light-surface-container-low dark:bg-dark-surface-container-high cursor-pointer"
              >
                <img
                  src={url}
                  alt={attachment.originalName}
                  loading="lazy"
                  decoding="async"
                  className="max-h-full max-w-full object-contain"
                />
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}
