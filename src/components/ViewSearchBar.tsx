import { useEffect, useRef } from 'react';
import { ChevronDown, ChevronUp, Filter, Search, X } from 'lucide-react';
import type { Node } from '../types';

/** Returns true if a node's label, info, type, or bibliography contains the query (case-insensitive). */
export function nodeMatchesViewQuery(node: Node, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  if (node.label && node.label.toLowerCase().includes(q)) return true;
  if (node.info && node.info.toLowerCase().includes(q)) return true;
  if (node.type && node.type.toLowerCase().includes(q)) return true;
  if (Array.isArray(node.bibl) && node.bibl.length > 0) {
    try {
      if (JSON.stringify(node.bibl).toLowerCase().includes(q)) return true;
    } catch {
      // ignore non-serializable bibl entries
    }
  }
  return false;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION']);

/** Collects DOM Ranges for every case-insensitive occurrence of `query` inside `root`. */
export function collectSearchRanges(root: HTMLElement, rawQuery: string): Range[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return [];
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(textNode) {
      const parent = textNode.parentElement;
      if (!parent) return NodeFilter.FILTER_REJECT;
      if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
      if (parent.closest('[data-view-search-ignore="true"]')) return NodeFilter.FILTER_REJECT;
      if (!textNode.nodeValue || !textNode.nodeValue.trim()) return NodeFilter.FILTER_SKIP;
      return NodeFilter.FILTER_ACCEPT;
    },
  });

  let current = walker.nextNode();
  while (current) {
    const text = current.nodeValue || '';
    const lower = text.toLowerCase();
    let idx = 0;
    while (idx <= lower.length - q.length) {
      const hit = lower.indexOf(q, idx);
      if (hit === -1) break;
      const range = document.createRange();
      range.setStart(current, hit);
      range.setEnd(current, hit + q.length);
      ranges.push(range);
      idx = hit + q.length;
    }
    current = walker.nextNode();
  }
  return ranges;
}

/** Applies CSS Custom Highlight API highlights for all ranges + the active match range. */
export function applyViewHighlights(ranges: Range[], activeIndex: number) {
  const cssHighlights = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> })?.highlights;
  const HighlightCtor = (globalThis as unknown as { Highlight?: new (...r: Range[]) => unknown }).Highlight;
  if (!cssHighlights || !HighlightCtor) return;

  cssHighlights.delete('view-search');
  cssHighlights.delete('view-search-active');

  if (ranges.length === 0) return;

  const others = activeIndex >= 0 && activeIndex < ranges.length
    ? ranges.filter((_, i) => i !== activeIndex)
    : ranges;
  if (others.length > 0) {
    cssHighlights.set('view-search', new HighlightCtor(...others));
  }
  if (activeIndex >= 0 && activeIndex < ranges.length) {
    cssHighlights.set('view-search-active', new HighlightCtor(ranges[activeIndex]));
  }
}

export function clearViewHighlights() {
  const cssHighlights = (globalThis.CSS as unknown as { highlights?: Map<string, unknown> })?.highlights;
  if (!cssHighlights) return;
  cssHighlights.delete('view-search');
  cssHighlights.delete('view-search-active');
}

export function scrollRangeIntoView(range: Range | undefined) {
  if (!range) return;
  const rect = range.getBoundingClientRect();
  if (rect.width > 0 || rect.height > 0) {
    window.scrollTo({
      top: Math.max(0, window.scrollY + rect.top - window.innerHeight * 0.32),
      behavior: 'smooth',
    });
  } else {
    const el = range.startContainer instanceof Element
      ? range.startContainer
      : range.startContainer.parentElement;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
}

interface ViewSearchBarProps {
  query: string;
  onQueryChange: (q: string) => void;
  filterSections: boolean;
  onToggleFilterSections: () => void;
  matchCount: number;
  activeMatchIndex: number;
  matchedSectionCount: number;
  totalSectionCount: number;
  onPrev: () => void;
  onNext: () => void;
}

export function ViewSearchBar({
  query,
  onQueryChange,
  filterSections,
  onToggleFilterSections,
  matchCount,
  activeMatchIndex,
  matchedSectionCount,
  totalSectionCount,
  onPrev,
  onNext,
}: ViewSearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const hasQuery = query.trim().length > 0;

  // Press "/" outside an editable field to focus the in-view search bar.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
        return;
      }
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      data-view-search-ignore="true"
      className="print:hidden sticky top-3 z-20 mb-6"
    >
      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-900/95 backdrop-blur px-3.5 py-2 shadow-sm">
        <Search size={16} className="flex-none text-zinc-400" aria-hidden="true" />
        <input
          ref={inputRef}
          type="search"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && hasQuery) {
              e.preventDefault();
              if (e.shiftKey) onPrev();
              else onNext();
            } else if (e.key === 'Escape') {
              if (query) {
                e.preventDefault();
                onQueryChange('');
              } else {
                inputRef.current?.blur();
              }
            }
          }}
          placeholder="Search terms in this view... (press /)"
          aria-label="Search terms in this view"
          className="flex-1 min-w-[180px] bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none"
        />

        {hasQuery && (
          <div className="flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
            <span
              data-testid="view-search-count"
              className={matchCount === 0 ? 'font-medium text-amber-600 dark:text-amber-400' : 'tabular-nums font-medium'}
            >
              {matchCount > 0 ? `${activeMatchIndex + 1} / ${matchCount}` : '0 matches'}
            </span>
            <span className="text-zinc-300 dark:text-zinc-700">·</span>
            <span className="tabular-nums">
              {matchedSectionCount}/{totalSectionCount} sections
            </span>
            <button
              type="button"
              onClick={onPrev}
              disabled={matchCount === 0}
              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 transition-colors cursor-pointer"
              title="Previous match (Shift+Enter)"
              aria-label="Previous match"
            >
              <ChevronUp size={15} />
            </button>
            <button
              type="button"
              onClick={onNext}
              disabled={matchCount === 0}
              className="p-1 rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800 disabled:opacity-30 transition-colors cursor-pointer"
              title="Next match (Enter)"
              aria-label="Next match"
            >
              <ChevronDown size={15} />
            </button>
            <button
              type="button"
              onClick={onToggleFilterSections}
              className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium transition-colors cursor-pointer ${
                filterSections
                  ? 'border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                  : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
              }`}
              title={filterSections ? 'Showing only matching sections (click to show all)' : 'Showing all sections (click to filter)'}
              aria-pressed={filterSections}
            >
              <Filter size={12} />
              {filterSections ? 'Filtered' : 'All'}
            </button>
            <button
              type="button"
              onClick={() => {
                onQueryChange('');
                inputRef.current?.focus();
              }}
              className="p-1 rounded-md text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
              title="Clear search (Esc)"
              aria-label="Clear search"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
