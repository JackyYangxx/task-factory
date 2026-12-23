// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { Markdown } from '../components/Markdown';
import { AttachmentList } from '../components/AttachmentList';

afterEach(() => {
  cleanup();
});

describe('Markdown rendering and sanitization', () => {
  it('renders Markdown headings, emphasis and uploaded image links', () => {
    const { container } = render(
      <Markdown
        content={'## 技术方案\n\n- **重点** 内容\n\n![架构图](/api/v1/attachments/att-1)'}
      />,
    );
    expect(screen.getByRole('heading', { name: '技术方案' })).toBeInTheDocument();
    expect(screen.getByText('重点')).toBeInTheDocument();
    const img = container.querySelector('img');
    expect(img).toHaveAttribute('src', '/api/v1/attachments/att-1');
    expect(img).toHaveAttribute('alt', '架构图');
  });

  it('strips script tags, inline event handlers and javascript urls', () => {
    const { container } = render(
      <Markdown
        content={
          '<script>window.__xss = true</script>\n\n<img src="x" onerror="alert(1)">\n\n[bad](javascript:alert(1))'
        }
      />,
    );
    expect(container.querySelector('script')).toBeNull();
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('onerror')).toBeNull();
    const link = container.querySelector('a');
    expect(link?.getAttribute('href') ?? '').not.toContain('javascript:');
    const script = container.querySelector('script');
    expect(script?.textContent ?? '').not.toContain('__xss');
  });
});

describe('AttachmentList', () => {
  it('renders nothing when there are no attachments', () => {
    const { container } = render(<AttachmentList attachments={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('renders download links for files and inline previews for images', () => {
    render(
      <AttachmentList
        attachments={[
          {
            id: 'att-pdf',
            taskId: 'TF-101',
            originalName: '报告.pdf',
            mimeType: 'application/pdf',
            size: 10,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
          {
            id: 'att-png',
            taskId: 'TF-101',
            originalName: '截图.png',
            mimeType: 'image/png',
            size: 20,
            createdAt: '2026-01-01T00:00:00.000Z',
          },
        ]}
      />,
    );
    expect(screen.getByTitle('下载 报告.pdf')).toHaveAttribute(
      'href',
      '/api/v1/attachments/att-pdf',
    );
    expect(screen.getByTitle('查看 截图.png')).toHaveAttribute(
      'href',
      '/api/v1/attachments/att-png',
    );
    const img = screen.getByAltText('截图.png');
    expect(img).toHaveAttribute('src', '/api/v1/attachments/att-png');
    expect(screen.getByRole('list', { name: '附件列表' })).toBeInTheDocument();
  });
});
