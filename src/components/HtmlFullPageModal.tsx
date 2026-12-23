import { useEffect, useRef } from 'react';
import { Minimize2, Printer } from 'lucide-react';
import { Node } from '../types';

// WYSIWYG: if the html-node is a contact-form marker, inject the SSOT
// component script into the iframe (sandbox allows scripts + same-origin)
// so the real form mounts in the editor preview — the user sees exactly what
// will publish. No-op for html without the marker.
export function withContactScript(html?: string | null): string {
  const h = html || '';
  if (h.indexOf('data-vegvisr-contact') === -1 || h.indexOf('/components/contact-form.js') !== -1) return h;
  return h + '<script src="https://api.vegvisr.org/components/contact-form.js" defer></script>';
}

interface HtmlFullPageModalProps {
  node: Node | null;
  onClose: () => void;
}

export function HtmlFullPageModal({ node, onClose }: HtmlFullPageModalProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!node) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [node, onClose]);

  if (!node) return null;

  const title = (node.label || '').replace(/<[^>]*>?/gm, '').trim() || 'HTML Full-Page View';

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    } else {
      window.print();
    }
  };

  return (
    <div
      data-html-fullpage={node.id}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[100] bg-white dark:bg-zinc-950 flex flex-col"
    >
      <div className="print:hidden flex items-center justify-between gap-3 px-4 py-2.5 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 flex-none">
        <span className="font-semibold text-sm text-zinc-900 dark:text-zinc-100 truncate">
          {title}
        </span>
        <div className="flex items-center gap-1.5 flex-none">
          <button
            type="button"
            data-action="fullpage-print"
            onClick={handlePrint}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 transition-colors cursor-pointer"
            title="Print this HTML page"
            aria-label={`Print ${title}`}
          >
            <Printer size={15} />
            Print
          </button>
          <button
            type="button"
            data-action="fullpage-close"
            onClick={onClose}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 transition-colors cursor-pointer"
            title="Exit full-page view (Esc)"
            aria-label="Exit full-page view"
          >
            <Minimize2 size={15} />
            Exit full view
          </button>
        </div>
      </div>
      <iframe
        ref={iframeRef}
        srcDoc={withContactScript(node.info)}
        title={title}
        className="flex-1 w-full h-full border-none bg-white"
        sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin allow-downloads"
        allow="microphone; display-capture; clipboard-write"
      />
    </div>
  );
}
