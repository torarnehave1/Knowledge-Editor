import { sortNodesByOrder } from './utils/nodeOrder';
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Edit2, Trash2, MoreHorizontal, ChevronUp, ChevronDown, ChevronRight, Eye, EyeOff, Code, Plus, Save, Loader2, Database, List, Check, AlertCircle, X, Search, Activity, RotateCcw, Globe, History, Star, ImageOff, Rocket, CheckCircle2, Printer, FileDown, Maximize2 } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

import { Node, NodeType, User, GraphListItem } from './types';
import { VALID_NODE_TYPES } from './constants';
import { ScreenRecorder } from 'vegvisr-ui-kit';
import Sidebar from './components/Sidebar';
import { MobileHeader, MobileBottomNav, Sheet, SheetAction } from './components/MobileChrome';
import NodeEditor from './components/NodeEditor';
import NodeRenderer from './components/NodeRenderer';
import { HtmlFullPageModal } from './components/HtmlFullPageModal';
import {
  ViewSearchBar,
  applyViewHighlights,
  clearViewHighlights,
  collectSearchRanges,
  nodeMatchesViewQuery,
  scrollRangeIntoView,
} from './components/ViewSearchBar';
import { useApprovedTypes } from './lib/vegvisrNode';
import FrontPageView from './components/FrontPageView';
import MilestoneView from './components/MilestoneView';
import { checkMilestonePlan } from './lib/milestonePlan';

// Media nodes render from `path`, not `info` — no "add content" placeholder.
// kurs-steg: a video step has its video in `path` and an empty info, like realtime-video.
const MEDIA_NODE_TYPES = ['realtime-video', 'album-video', 'kurs-steg', 'cloudflare-video', 'youtube-video', 'instagram-post', 'audio', 'audio-visualizer'];

import ReorderModal from './components/ReorderModal';
import SEOModal from './components/SEOModal';
import { VersionHistoryModal } from './components/VersionHistoryModal';
import { TranslationModal } from './components/TranslationModal';
import { AgentModal } from './components/AgentModal';
import { AgentChat } from './components/AgentChat';
import { Login } from './components/Login';
import { ViewPasswordGate, isGraphPasswordProtected, hasGraphPasswordSession } from './components/ViewPasswordGate';
import { useStore } from './store/useStore';
import { GraphThumbnail } from './components/GraphThumbnail';
import { LogOut } from 'lucide-react';
import printLogoUrl from './assets/vegr-ai-logo.png';

// The print header logo (index.css @page) is fetched only when printing starts; load it now so the
// print dialog's first preview already has it.
if (typeof Image !== 'undefined') new Image().src = printLogoUrl;

// An Image section carries its picture as markdown in `info`, so "has an image"
// means the content references one — an empty one is a blank card otherwise.
const hasImageContent = (info?: string | null) =>
  !!info && (/!\[[^\]]*\]\([^)]+\)/.test(info) || /<img[^>]+src=["'][^"']+["']/i.test(info));

// A graph card's node types as [type, count] pairs. getknowgraphsummaries sends the counts in
// nodeTypeCounts (2026-11-13), which the card prefers; searchGraphs sends only a list of type
// names (count null, shown as the name alone). Before 2026-11-13 the list was read as a map, so the
// area-filtered portfolio showed "0: fulltext", "1: image".
const nodeTypeEntries = (types: GraphListItem['nodeTypes']): Array<[string, number | null]> => {
  if (!types) return [];
  if (Array.isArray(types)) return types.filter(Boolean).map((t) => [String(t), null]);
  return Object.entries(types);
};

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// A node is closed when its metadata says so (set in the editor or via the MCP's
// update_node). Open is the default, so nodes without metadata look as before.
const isNodeCollapsed = (node: Node) => node.metadata?.collapsed === true;

export default function App() {
  // Types drawn by their own approved renderer: an empty info is not an empty section for them.
  const approvedTypes = useApprovedTypes(useStore((st) => st.graphWorld));
  const params = new URLSearchParams(window.location.search);
  const graphId = params.get('graphId');
  const isViewMode = window.location.pathname === '/view' && !!graphId;
  // /view?graphId=…&nodeId=… shows that one node only, without the graph title: for embedding a node elsewhere (the vegr.ai chat).
  const onlyNodeId = isViewMode ? params.get('nodeId') : null;

  const {
    doc,
    setDoc,
    viewMode,
    setViewMode,
    jsonValue,
    setJsonValue,
    isGenerating,
    isLoading,
    graphList,
    trashList,
    metaAreas,
    selectedMetaArea,
    setSelectedMetaArea,
    selectedNodeType,
    setSelectedNodeType,
    searchQuery,
    setSearchQuery,
    isNewGraphModalOpen,
    setIsNewGraphModalOpen,
    isReorderModalOpen,
    setIsReorderModalOpen,
    isSEOModalOpen,
    setIsSEOModalOpen,
    isVersionHistoryModalOpen,
    setIsVersionHistoryModalOpen,
    newGraphTitle,
    setNewGraphTitle,
    newGraphMetaArea,
    setNewGraphMetaArea,
    deleteConfirmationId,
    setDeleteConfirmationId,
    editingNodeId,
    setEditingNodeId,
    isTrashView,
    setIsTrashView,
    error,
    setError,
    currentGraphId,
    saveStatus,
    fetchGraphs,
    fetchTrash,
    loadGraph,
    saveGraph,
    togglePublicationState,
    createNewGraph,
    deleteGraph,
    restoreGraph,
    defaultGraphId,
    setDefaultGraph,
    moveNode,
    setNodes,
    saveNode,
    deleteNode,
    toggleNodeVisibility,
    toggleNodeCollapsed,
    user,
    logout,
    checkAuth,
    fetchAvailableModels
  } = useStore();

  // Scroll restoration: remember the scroll position per graph and view mode
  // (sessionStorage) so a refresh brings the same node back into view.
  const scrollRef = useRef<HTMLDivElement>(null);
  const scrollSaveTick = useRef(false);

  const handleContentScroll = () => {
    if (scrollSaveTick.current) return;
    scrollSaveTick.current = true;
    requestAnimationFrame(() => {
      scrollSaveTick.current = false;
      if (currentGraphId && scrollRef.current) {
        sessionStorage.setItem(`scroll-${currentGraphId}-${viewMode}`, String(scrollRef.current.scrollTop));
      }
    });
  };

  useEffect(() => {
    if (!currentGraphId || isLoading) return;
    const saved = sessionStorage.getItem(`scroll-${currentGraphId}-${viewMode}`);
    if (!saved) return;
    // Content renders after the doc arrives; give layout a beat before restoring.
    const timer = setTimeout(() => {
      if (scrollRef.current) scrollRef.current.scrollTop = parseInt(saved, 10);
    }, 120);
    return () => clearTimeout(timer);
  }, [currentGraphId, viewMode, isLoading]);

  const getMetaArea = (graph: any): string => {
    const area = graph.metaArea || graph.metadata?.metaArea || '';
    if (typeof area === 'string') return area;
    if (area && typeof area === 'object') {
      return (area as any).name || (area as any).label || (area as any).title || String(area);
    }
    return String(area || '');
  };

  useEffect(() => {
    if (!isViewMode) {
      checkAuth();
      fetchAvailableModels();
    } else if (params.get('magic')) {
      // A sign-in link that returns to /view (a private graph, e.g. one stored in a World):
      // finish the sign-in here; checkAuth keeps the path and loads the graph.
      checkAuth();
    }
  }, [checkAuth, fetchAvailableModels, isViewMode]);

  // /view?graphId=…&embed=1 inside the vegr.ai chat panel: this page is a frame on another site and cannot
  // see the login of an ordinary tab. The vegr.ai parent reads the graph with the person's own login and hands
  // the content (never the token) over with postMessage; it is drawn by the same code as any /view. If the
  // parent does not answer in a few seconds the graph is loaded as usual (public graphs).
  const embedded = isViewMode && params.get('embed') === '1' && window.parent !== window;
  const [embedWait, setEmbedWait] = useState(embedded);
  useEffect(() => {
    if (!embedded || !graphId) return;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== 'https://vegr.ai' && e.origin !== 'https://www.vegr.ai') return;
      const m = e.data;
      if (!m || m.graphId !== graphId) return;
      if (m.type === 'vegr-graph' && m.graph && typeof m.graph === 'object') {
        const g = m.graph;
        g.nodes = sortNodesByOrder(Array.isArray(g.nodes) ? g.nodes : []);
        g.edges = Array.isArray(g.edges) ? g.edges : [];
        if (!g.metadata) g.metadata = { title: 'Untitled Graph', description: '' };
        useStore.setState({ doc: g, currentGraphId: graphId, isLoading: false, error: null, graphWorld: m.world || null });
        setEmbedWait(false);
      } else if (m.type === 'vegr-graph-error') {
        useStore.setState({ error: `Failed to fetch graph (${m.status || 0})`, currentGraphId: graphId, isLoading: false });
        setEmbedWait(false);
      }
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'vegr-graph-request', graphId }, '*');
    const t = window.setTimeout(() => setEmbedWait(false), 4000);
    return () => { window.removeEventListener('message', onMessage); window.clearTimeout(t); };
  }, [embedded, graphId]);

  useEffect(() => {
    if (isViewMode && graphId && currentGraphId !== graphId && !embedWait) {
      loadGraph(graphId);
    }
  }, [isViewMode, graphId, currentGraphId, loadGraph, embedWait]);

  // /view refused because nobody is signed in: keep the sign-in form up until the user IS signed
  // in. Asking for the link clears the store's error, and without this the page fell back to the
  // built-in demo document (2026-10-16).
  const [viewNeedsLogin, setViewNeedsLogin] = useState(false);
  // /view: readers can open (and close again) a node the owner stored as collapsed. Local
  // only — a reader never changes the graph, and nothing stored can hide content from them.
  const [viewToggled, setViewToggled] = useState<Set<string>>(() => new Set());
  // /view: print one node only (Tor Arne, 2026-12-03) — the whole-document print breaks pages
  // where the browser decides; this prints a single section on its own pages.
  const [printNodeId, setPrintNodeId] = useState<string | null>(null);
  // Full-page overlay for html-node (Tor Arne, 2026-12-23): opens an html-node edge-to-edge
  // from both /view and the Editor page (Edit & Preview).
  const [fullPageNode, setFullPageNode] = useState<Node | null>(null);
  // /view in-page term search (Tor Arne, 2026-12-29): filters sections and highlights matches.
  // Supports ?q=<term> in the URL so links from Garnet chat open pre-filtered and highlighted.
  const [viewSearchQuery, setViewSearchQuery] = useState(() => (isViewMode ? params.get('q') || '' : ''));
  const [viewSearchFilterSections, setViewSearchFilterSections] = useState(true);
  const [viewMatchCount, setViewMatchCount] = useState(0);
  const [viewActiveMatch, setViewActiveMatch] = useState(0);
  const viewContentRef = useRef<HTMLDivElement>(null);
  const viewSearchRangesRef = useRef<Range[]>([]);

  useEffect(() => {
    if (!isViewMode || onlyNodeId) {
      clearViewHighlights();
      return;
    }
    const q = viewSearchQuery.trim();
    if (!q || !viewContentRef.current) {
      viewSearchRangesRef.current = [];
      setViewMatchCount(0);
      setViewActiveMatch(0);
      clearViewHighlights();
      return;
    }
    // Wait one frame so newly filtered/expanded nodes have painted into the DOM.
    const raf = window.requestAnimationFrame(() => {
      if (!viewContentRef.current) return;
      const ranges = collectSearchRanges(viewContentRef.current, q);
      viewSearchRangesRef.current = ranges;
      setViewMatchCount(ranges.length);
      const nextIdx = ranges.length > 0 ? 0 : -1;
      setViewActiveMatch(nextIdx >= 0 ? nextIdx : 0);
      applyViewHighlights(ranges, nextIdx);
    });
    return () => {
      window.cancelAnimationFrame(raf);
      clearViewHighlights();
    };
  }, [isViewMode, onlyNodeId, viewSearchQuery, viewSearchFilterSections, doc.nodes, viewToggled, currentGraphId]);

  const jumpToViewMatch = (delta: number) => {
    const ranges = viewSearchRangesRef.current;
    if (ranges.length === 0) return;
    const nextIdx = (viewActiveMatch + delta + ranges.length) % ranges.length;
    setViewActiveMatch(nextIdx);
    applyViewHighlights(ranges, nextIdx);
    scrollRangeIntoView(ranges[nextIdx]);
  };
  const toggleInView = (id: string) =>
    setViewToggled(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  useEffect(() => {
    if (isViewMode && error && /\((401|403)\)/.test(error) && !localStorage.getItem('emailVerificationToken')) {
      setViewNeedsLogin(true);
    }
  }, [isViewMode, error]);

  useEffect(() => {
    if (viewMode === 'json') {
      setJsonValue(JSON.stringify(doc, null, 2));
    }
  }, [viewMode, doc, setJsonValue]);

  // The search box holds its own text; the list is searched only on Enter (owner decision
  // 2026-11-22). Searching on every keystroke sent S, SK, SKU… — each a full scan of all graphs —
  // and with the paged list load in the same 10 s window D1 answered "overloaded" (500/503).
  // Enter on an empty box returns to the full list. searchQuery set elsewhere shows in the box.
  const [searchInput, setSearchInput] = useState(searchQuery);
  useEffect(() => { setSearchInput(searchQuery); }, [searchQuery]);

  // The graph list depends on the view and its filters only. It used to share the effect above,
  // so every change to the open graph (doc) — e.g. the graph finishing loading while the list was
  // shown — fetched all 9 list pages again (seen live 2026-11-16: 18 requests per opening).
  useEffect(() => {
    if (viewMode !== 'graphs') return;
    if (isTrashView) {
      fetchTrash();
    } else {
      fetchGraphs();
    }
  }, [viewMode, selectedMetaArea, selectedNodeType, searchQuery, isTrashView, fetchGraphs, fetchTrash]);

  const handleApplyJson = () => {
    setError(null);
    try {
      const parsed = JSON.parse(jsonValue);
      setDoc(parsed);
      setViewMode('preview');
    } catch (e) {
      setError('Invalid JSON format. Please check your syntax.');
    }
  };

  const formatJson = () => {
    setError(null);
    try {
      const parsed = JSON.parse(jsonValue);
      setJsonValue(JSON.stringify(parsed, null, 2));
    } catch (e) {
      setError('Cannot format invalid JSON');
    }
  };

  const stripTags = (text: string) => {
    if (!text) return '';
    return text.replace(/!\[YOUTUBE.*?\]|\[END YOUTUBE\]|\[COMMENTARY.*?\]|\[END COMMENTARY\]|\[QUOTE.*?\]|\[END QUOTE\]|\[SECTION.*?\]|\[END SECTION\]|\[FANCY.*?\]|\[END FANCY\]/gi, '').trim();
  };

  const editingNode = doc.nodes.find(n => n.id === editingNodeId);

  // Mobile: move/delete live in a per-section action sheet (no hover on touch).
  const [nodeMenuId, setNodeMenuId] = useState<string | null>(null);
  const nodeMenuIndex = doc.nodes.findIndex(n => n.id === nodeMenuId);
  const nodeMenuNode = nodeMenuIndex >= 0 ? doc.nodes[nodeMenuIndex] : null;

  // /view of a password-protected graph shows the password form until it is unlocked.
  const [passwordUnlocked, setPasswordUnlocked] = useState(() => !!graphId && hasGraphPasswordSession(graphId));
  const viewLocked = isViewMode && !passwordUnlocked && isGraphPasswordProtected(doc.metadata);

  // /view?graphId=…&layout=forside shows the graph as a front page (FrontPageView). Only once the
  // graph is loaded and unlocked — sign-in, loading, error and password states stay as below.
  const layoutParam = (params.get('layout') || '').toLowerCase();
  const frontPageReady =
    isViewMode &&
    (layoutParam === 'forside' || layoutParam === 'frontpage') &&
    !(viewNeedsLogin && !localStorage.getItem('emailVerificationToken')) &&
    !isLoading &&
    currentGraphId === graphId &&
    !error &&
    !viewLocked;
  if (frontPageReady) {
    // Every node, hidden ones too: the front page plan is a hidden json-node. FrontPageView
    // itself shows only visible nodes.
    return <FrontPageView metadata={doc.metadata} nodes={doc.nodes} />;
  }

  // /view?graphId=…&layout=milepael draws a milestone plan (MilestoneView), only with the
  // parameter (Tor Arne, 2026-11-27). A graph that is not a plan, or one with more than one start
  // or end or edges in a ring, falls back to the standard view below, which then says why.
  const milestoneReady =
    isViewMode &&
    (layoutParam === 'milepael' || layoutParam === 'milepæl') &&
    !(viewNeedsLogin && !localStorage.getItem('emailVerificationToken')) &&
    !isLoading &&
    currentGraphId === graphId &&
    !error &&
    !viewLocked;
  const milestoneCheck = milestoneReady ? checkMilestonePlan(doc.nodes, doc.edges || []) : null;
  if (milestoneReady && milestoneCheck === null) {
    return <MilestoneView metadata={doc.metadata} nodes={doc.nodes} edges={doc.edges || []} />;
  }
  const milestoneProblem = milestoneReady
    ? milestoneCheck === 'none'
      ? 'Grafen er ikke en milepælsplan (den har ingen node av typen milepael-start), så den vises på vanlig måte.'
      : `Milepælsplanen kan ikke tegnes: ${milestoneCheck} Grafen vises derfor på vanlig måte.`
    : null;

  if (isViewMode) {
    // Print button on /view (Tor Arne, 2026-12-02): the browser's print dialog, which also saves
    // as PDF; the file is named after the graph title. Not in the vegr.ai chat frame (embed=1) or
    // on a single-node view (nodeId), which are parts of another page.
    const canPrintView = !embedded && !onlyNodeId && !isLoading && !error && !viewLocked && currentGraphId === graphId && doc.nodes.length > 0;
    const printView = () => {
      const prevTitle = document.title;
      document.title = (doc.metadata?.title || 'Document').replace(/[\\/:*?"<>|]+/g, '-').trim();
      const restore = () => {
        window.removeEventListener('afterprint', restore);
        document.title = prevTitle;
      };
      window.addEventListener('afterprint', restore);
      window.print();
    };
    // Print one node: the others and the document header get print:hidden while it prints, the
    // node prints open even if stored collapsed, and the PDF is named "<graph title> - <node>".
    const printNode = (node: { id: string; label?: string }) => {
      const prevTitle = document.title;
      const name = `${doc.metadata?.title || 'Document'} - ${stripTags(node.label || '') || 'Node'}`;
      document.title = name.replace(/[\\/:*?"<>|]+/g, '-').trim();
      const restore = () => {
        window.removeEventListener('afterprint', restore);
        document.title = prevTitle;
        setPrintNodeId(null);
      };
      window.addEventListener('afterprint', restore);
      setPrintNodeId(node.id);
      // Let React render the print-only state before the dialog takes its snapshot.
      window.setTimeout(() => window.print(), 50);
    };
    return (
      <div className="print-root min-h-screen bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-y-auto p-8">
        {canPrintView && (
          <button
            onClick={printView}
            className="print:hidden fixed top-4 right-4 z-20 flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800 border border-zinc-200 dark:border-zinc-800 shadow-sm transition-all"
            title="Print, or save as PDF from the dialog"
            aria-label="Print"
          >
            <Printer size={16} />
            Print
          </button>
        )}
        <div className="max-w-4xl mx-auto space-y-8">
          {viewNeedsLogin && !localStorage.getItem('emailVerificationToken') ? (
            // Refused because nobody is signed in: a private graph (or one stored in a World)
            // is never shown anonymously. Offer sign-in; the link comes back to this /view address.
            // Before the spinner: sending the link sets isLoading, and the form must keep its state.
            <Login privateGraph />
          ) : isLoading || (!error && currentGraphId !== graphId) ? (
            // Only the graph named in the address is ever shown — never the built-in demo document.
            <div className="flex flex-col items-center justify-center py-20 gap-4">
              <Loader2 size={40} className="text-indigo-600 animate-spin" />
              <p className="text-zinc-500 font-medium">Loading content...</p>
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-red-500">
              <AlertCircle size={40} />
              <p className="font-medium">{error}</p>
            </div>
          ) : viewLocked ? (
            <ViewPasswordGate
              graphId={graphId!}
              title={doc.metadata?.title}
              passwordHash={doc.metadata?.passwordHash || ''}
              onUnlocked={() => setPasswordUnlocked(true)}
            />
          ) : (
            <>
              {milestoneProblem && (
                <div role="status" className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/40 px-5 py-4 text-sm text-amber-900 dark:text-amber-200">
                  <AlertCircle size={18} className="flex-none mt-0.5" />
                  <p>{milestoneProblem}</p>
                </div>
              )}
              {!onlyNodeId && (
              <header className={cn("mb-8 text-center", printNodeId && "print:hidden")}>
                <h1 className="text-4xl font-bold mb-4">{doc.metadata?.title || 'Knowledge Graph'}</h1>
                {doc.metadata?.metaArea && (
                  <span className="px-3 py-1 bg-indigo-100 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-full text-xs font-bold uppercase tracking-widest">
                    {doc.metadata.metaArea}
                  </span>
                )}
              </header>
              )}
              {(() => {
                const visibleNodes = doc.nodes.filter(node => (onlyNodeId ? node.id === onlyNodeId : node.visible));
                const trimmedViewQuery = viewSearchQuery.trim();
                const matchedIds = trimmedViewQuery
                  ? new Set(visibleNodes.filter(n => nodeMatchesViewQuery(n, trimmedViewQuery)).map(n => n.id))
                  : null;
                const displayNodes = matchedIds && viewSearchFilterSections
                  ? visibleNodes.filter(n => matchedIds.has(n.id))
                  : visibleNodes;
                return (
                  <>
                    {!onlyNodeId && visibleNodes.length > 0 && (
                      <ViewSearchBar
                        query={viewSearchQuery}
                        onQueryChange={setViewSearchQuery}
                        filterSections={viewSearchFilterSections}
                        onToggleFilterSections={() => setViewSearchFilterSections(v => !v)}
                        matchCount={viewMatchCount}
                        activeMatchIndex={viewActiveMatch}
                        matchedSectionCount={matchedIds ? matchedIds.size : visibleNodes.length}
                        totalSectionCount={visibleNodes.length}
                        onPrev={() => jumpToViewMatch(-1)}
                        onNext={() => jumpToViewMatch(1)}
                      />
                    )}
                    <div ref={viewContentRef} className="space-y-8">
                      {displayNodes.length === 0 && trimmedViewQuery ? (
                        <div className="rounded-3xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-10 text-center text-sm text-zinc-500 dark:text-zinc-400">
                          No sections match <span className="font-semibold text-zinc-900 dark:text-zinc-100">"{trimmedViewQuery}"</span>.
                        </div>
                      ) : (
                        displayNodes.map((node) => {
                          const printingThis = printNodeId === node.id;
                          const matchedThis = !!matchedIds && matchedIds.has(node.id);
                          const closed = !printingThis && !matchedThis && isNodeCollapsed(node) !== viewToggled.has(node.id);
                          const printBtn = canPrintView && (
                            <button
                              type="button"
                              data-action="print-node"
                              data-view-search-ignore="true"
                              onClick={() => printNode(node)}
                              className="print:hidden flex-none p-2 rounded-lg text-zinc-400 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Print this section only, or save it as PDF"
                              aria-label={`Print ${stripTags(node.label) || 'section'}`}
                            >
                              <Printer size={16} />
                            </button>
                          );
                          const fullViewBtn = node.type === 'html-node' && !!node.info && (
                            <button
                              type="button"
                              data-action="fullview-html"
                              data-view-search-ignore="true"
                              onClick={() => setFullPageNode(node)}
                              className="print:hidden flex-none p-2 rounded-lg text-zinc-400 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="View HTML page full screen"
                              aria-label={`Full-page view of ${stripTags(node.label) || 'HTML section'}`}
                            >
                              <Maximize2 size={16} />
                            </button>
                          );
                          const cardActions = (printBtn || fullViewBtn) && (
                            <div data-view-search-ignore="true" className="print:hidden flex flex-none items-center gap-1 ml-auto">
                              {printBtn}
                              {fullViewBtn}
                            </div>
                          );
                          return (
                          <div key={node.id} className={cn("print:border-0 print:shadow-none print:rounded-none print:p-0 print:pb-[8mm] bg-white dark:bg-zinc-900 rounded-3xl border border-zinc-200 dark:border-zinc-800 p-8 shadow-sm", printNodeId && !printingThis && "print:hidden")}>
                            {isNodeCollapsed(node) ? (
                              <div className={cn("flex items-center gap-3", !closed && "mb-6")}>
                                <button
                                  onClick={() => toggleInView(node.id)}
                                  className="flex-1 min-w-0 flex items-center gap-3 text-left"
                                  aria-expanded={!closed}
                                >
                                  <ChevronRight size={18} className={cn("print:hidden flex-none text-zinc-400 transition-transform", !closed && "rotate-90")} />
                                  <h3 className="font-bold text-zinc-900 dark:text-zinc-100 tracking-tight">{stripTags(node.label) || 'Untitled Node'}</h3>
                                </button>
                                {cardActions}
                              </div>
                            ) : (
                              <div className="flex items-center gap-3 mb-6">
                                <h3 className="font-bold text-zinc-900 dark:text-zinc-100 tracking-tight">{stripTags(node.label) || 'Untitled Node'}</h3>
                                {cardActions}
                              </div>
                            )}
                            {!closed && <NodeRenderer node={node} />}
                          </div>
                          );
                        })
                      )}
                    </div>
                  </>
                );
              })()}
            </>
          )}
        </div>
        <HtmlFullPageModal node={fullPageNode} onClose={() => setFullPageNode(null)} />
      </div>
    );
  }

  // Print / Save as PDF (Tor Arne, 2026-12-02): both use the browser's print dialog on the
  // Preview of the document; index.css hides the app chrome in print. "Save as PDF" names the
  // file after the graph title (the browser takes the PDF filename from document.title). From the
  // Editor it switches to Preview for the print and back afterwards.
  const printDocument = (asPdf: boolean) => {
    const prevMode = viewMode;
    const prevTitle = document.title;
    if (asPdf) document.title = (doc.metadata?.title || 'Document').replace(/[\\/:*?"<>|]+/g, '-').trim();
    const restore = () => {
      window.removeEventListener('afterprint', restore);
      document.title = prevTitle;
      if (prevMode !== 'preview') setViewMode(prevMode);
    };
    window.addEventListener('afterprint', restore);
    if (prevMode !== 'preview') setViewMode('preview');
    // Let the preview render and the section fade-in animations finish before the dialog opens.
    window.setTimeout(() => window.print(), prevMode === 'preview' ? 50 : 700);
  };

  if (!user) {
    return <Login />;
  }

  return (
    <div className="print-root flex flex-col h-dvh max-md:font-ui bg-white dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 overflow-hidden">
      <div className="print:hidden flex-shrink-0 hidden md:flex items-center justify-end border-b border-slate-800 bg-slate-900 px-4 py-2 text-slate-100 z-50">
        <ScreenRecorder />
      </div>
      <div className="print-root flex flex-1 overflow-hidden">
        <div className="contents print:hidden"><Sidebar /></div>

        <main className="print-root flex-1 flex flex-col overflow-hidden min-w-0">
        <div className="contents print:hidden"><MobileHeader /></div>
        <header className="print:hidden h-16 border-b border-zinc-200 dark:border-zinc-800 hidden md:flex items-center justify-between px-8 bg-white dark:bg-zinc-950 z-10">
          <div className="flex items-center gap-4">
            <div className="flex bg-zinc-100 dark:bg-zinc-900 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
              <button
                onClick={() => setViewMode('edit')}
                className={cn(
                  "flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium transition-all",
                  viewMode === 'edit' ? "bg-white dark:bg-zinc-800 shadow-sm text-zinc-900 dark:text-zinc-100" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                )}
              >
                <Code size={16} />
                Editor
              </button>
              <button
                onClick={() => setViewMode('preview')}
                className={cn(
                  "flex items-center gap-2 px-4 py-1.5 rounded-lg text-sm font-medium transition-all group",
                  viewMode === 'preview' 
                    ? "bg-white dark:bg-zinc-800 shadow-sm text-indigo-600 dark:text-indigo-400 ring-1 ring-zinc-200 dark:ring-zinc-700" 
                    : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                )}
              >
                <Eye size={18} className={cn(viewMode === 'preview' ? "text-indigo-600 dark:text-indigo-400" : "text-zinc-400 group-hover:text-zinc-600")} />
                Preview
              </button>
            </div>

            {currentGraphId && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-zinc-50 dark:bg-zinc-900/50 rounded-lg border border-zinc-200 dark:border-zinc-800">
                <Activity size={14} className="text-indigo-500" />
                <span className="text-xs font-bold text-zinc-600 dark:text-zinc-400 truncate max-w-[200px]">
                  {doc.metadata?.title || 'Untitled Graph'}
                </span>
              </div>
            )}

            {error && (
              <div className="flex items-center gap-2 px-3 py-1.5 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 rounded-lg text-xs font-bold border border-red-100 dark:border-red-900/50 animate-in fade-in slide-in-from-left-2">
                <AlertCircle size={14} />
                {error}
                <button onClick={() => setError(null)} className="ml-2 hover:text-red-800 dark:hover:text-red-200">
                  <X size={14} />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2">
            {user && (
              <div className="flex items-center gap-2 mr-1 pr-3 border-r border-zinc-200 dark:border-zinc-800">
                <span className="text-sm text-zinc-500 dark:text-zinc-400 font-medium hidden sm:inline">
                  {user.email}
                </span>
                <button
                  onClick={logout}
                  className="p-2 text-zinc-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-all"
                  title="Logout"
                >
                  <LogOut size={18} />
                </button>
              </div>
            )}
            {viewMode === 'graphs' && currentGraphId && (
              <button
                onClick={() => setViewMode('edit')}
                className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-lg hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition-all border border-indigo-100 dark:border-indigo-800/50"
                title="Active Graph — return to editor"
              >
                <Activity size={18} />
              </button>
            )}
            {viewMode === 'edit' && currentGraphId && (
              <button
                onClick={() => setIsVersionHistoryModalOpen(true)}
                className={cn(
                  "p-2 rounded-lg transition-all",
                  isVersionHistoryModalOpen
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                )}
                title="History"
              >
                <History size={18} />
              </button>
            )}
            {viewMode === 'edit' && (
              <button
                onClick={() => setIsReorderModalOpen(true)}
                className={cn(
                  "p-2 rounded-lg transition-all",
                  isReorderModalOpen
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                )}
                title="Reorder Nodes"
              >
                <RotateCcw size={18} className="rotate-180" />
              </button>
            )}
            {viewMode === 'edit' && currentGraphId && (
              <button
                onClick={() => setIsSEOModalOpen(true)}
                className={cn(
                  "p-2 rounded-lg transition-all",
                  isSEOModalOpen
                    ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                )}
                title="SEO Page"
              >
                <Globe size={18} />
              </button>
            )}
            {viewMode === 'edit' && currentGraphId && user?.role === 'Superadmin' && (
              <button
                onClick={() => togglePublicationState()}
                className={cn(
                  "p-2 rounded-lg transition-all",
                  doc.metadata?.publicationState === 'published'
                    ? "bg-emerald-50 dark:bg-emerald-900/30 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-100 dark:hover:bg-emerald-900/50"
                    : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                )}
                title={doc.metadata?.publicationState === 'published' ? 'Published — click to unpublish' : 'Publish — make visible to all users'}
              >
                {doc.metadata?.publicationState === 'published' ? <CheckCircle2 size={18} /> : <Rocket size={18} />}
              </button>
            )}
            {(viewMode === 'edit' || viewMode === 'preview') && doc.nodes.length > 0 && (
              <>
                <button
                  onClick={() => printDocument(false)}
                  className="p-2 rounded-lg transition-all bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                  title="Print"
                  aria-label="Print"
                >
                  <Printer size={18} />
                </button>
                <button
                  onClick={() => printDocument(true)}
                  className="p-2 rounded-lg transition-all bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
                  title="Save as PDF — choose “Save as PDF” as the destination in the dialog"
                  aria-label="Save as PDF"
                >
                  <FileDown size={18} />
                </button>
              </>
            )}
            <button
              onClick={() => setViewMode('graphs')}
              className={cn(
                "p-2 rounded-lg transition-all",
                viewMode === 'graphs'
                  ? "bg-indigo-600 text-white shadow-lg shadow-indigo-500/20"
                  : "bg-zinc-100 dark:bg-zinc-900 text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200 dark:hover:bg-zinc-800"
              )}
              title="My Graphs"
            >
              <Database size={18} />
            </button>
            <button
              onClick={() => saveGraph()}
              disabled={saveStatus === 'saving'}
              className={cn(
                "p-2.5 rounded-lg transition-all shadow-lg active:scale-95",
                saveStatus === 'success' ? "bg-emerald-500 text-white" :
                saveStatus === 'error' ? "bg-red-500 text-white" :
                "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200"
              )}
              title={
                saveStatus === 'saving' ? 'Saving...' :
                saveStatus === 'success' ? 'Saved' :
                saveStatus === 'error' ? 'Error saving' :
                !currentGraphId ? 'Save as New Graph' : 'Save Document'
              }
            >
              {saveStatus === 'saving' ? <Loader2 size={18} className="animate-spin" /> :
               saveStatus === 'success' ? <Check size={18} /> :
               saveStatus === 'error' ? <AlertCircle size={18} /> :
               <Save size={18} />}
            </button>
          </div>
        </header>

        <div ref={scrollRef} onScroll={handleContentScroll} className={cn(
          "print-root flex-1 overflow-y-auto bg-zinc-50 dark:bg-zinc-950/50 p-4 md:p-8",
          viewMode === 'edit' && "md:pl-20" // Add padding to make room for side buttons
        )}>
          <div className="max-w-6xl mx-auto space-y-4 md:space-y-8">
            {viewMode === 'graphs' ? (
              <div className="bg-white dark:bg-zinc-900 rounded-2xl md:rounded-3xl p-4 md:p-8 md:shadow-2xl border border-zinc-200 dark:border-zinc-800">
                <div className="flex flex-col lg:flex-row justify-between lg:items-center gap-4 md:gap-6 mb-6 md:mb-8">
                  <div className="flex flex-wrap items-center gap-6">
                    <div className="hidden md:flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400">
                        <List size={24} />
                      </div>
                      <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Knowledge Graphs</h2>
                    </div>
                    
                    <div className="flex bg-zinc-100 dark:bg-zinc-800 p-1 rounded-xl border border-zinc-200 dark:border-zinc-800">
                      <button
                        onClick={() => setIsTrashView(false)}
                        className={cn(
                          "px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                          !isTrashView ? "bg-white dark:bg-zinc-700 shadow-sm text-indigo-600 dark:text-indigo-400" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                        )}
                      >
                        Active
                      </button>
                      <button
                        onClick={() => setIsTrashView(true)}
                        className={cn(
                          "px-4 py-1.5 rounded-lg text-xs font-bold uppercase tracking-widest transition-all",
                          isTrashView ? "bg-white dark:bg-zinc-700 shadow-sm text-red-600 dark:text-red-400" : "text-zinc-500 hover:text-zinc-700 dark:hover:text-zinc-300"
                        )}
                      >
                        Trash
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    {!isTrashView && (
                      <>
                        <div className="relative w-full sm:w-auto">
                          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                          <input 
                            type="text"
                            placeholder="Search + Enter"
                            value={searchInput}
                            onChange={(e) => setSearchInput(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') setSearchQuery(searchInput.trim()); }}
                            className="bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold py-1.5 pl-9 pr-3 rounded-lg border-none focus:ring-2 focus:ring-indigo-500 outline-none w-full sm:w-48 max-md:text-base max-md:py-2.5"
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Filter:</span>
                          <select 
                            value={selectedMetaArea}
                            onChange={(e) => setSelectedMetaArea(e.target.value)}
                            className="bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold py-1.5 px-3 rounded-lg border-none focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer max-w-[180px] truncate"
                          >
                            <option value="All">All Areas</option>
                            {(() => {
                              const combined = new Map<string, number>();
                              
                              // Add from API
                              if (Array.isArray(metaAreas)) {
                                metaAreas.forEach(item => {
                                  combined.set(item.name, (combined.get(item.name) || 0) + item.count);
                                });
                              }
                              
                              // Add from graph list (ensure we don't miss any)
                              graphList.forEach(graph => {
                                const area = getMetaArea(graph);
                                if (area) {
                                  // If it wasn't in the API list, it has at least 1 count from this list
                                  if (!combined.has(area)) {
                                    combined.set(area, 1);
                                  }
                                }
                              });

                              return Array.from(combined.entries())
                                .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                                .map(([name, count]) => (
                                  <option key={name} value={name}>
                                    {name} ({count})
                                  </option>
                                ));
                            })()}
                          </select>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-zinc-400 uppercase tracking-widest">Type:</span>
                          <select 
                            value={selectedNodeType}
                            onChange={(e) => setSelectedNodeType(e.target.value)}
                            className="bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold py-1.5 px-3 rounded-lg border-none focus:ring-2 focus:ring-indigo-500 outline-none cursor-pointer max-w-[150px] truncate"
                          >
                            <option value="All">All Types</option>
                            {VALID_NODE_TYPES.map(item => (
                              <option key={item.type} value={item.type}>
                                {item.type} ({item.count})
                              </option>
                            ))}
                          </select>
                        </div>
                      </>
                    )}
                    <button 
                      onClick={() => setViewMode('edit')}
                      className="hidden md:block p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition-colors"
                    >
                      <X size={24} className="text-zinc-400" />
                    </button>
                  </div>
                </div>

                {isLoading ? (
                  <div className="flex flex-col items-center justify-center py-20 gap-4">
                    <Loader2 size={40} className="text-indigo-600 animate-spin" />
                    <p className="text-zinc-500 font-medium">Fetching your graphs...</p>
                  </div>
                ) : isTrashView ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {trashList.map(item => (
                      <div
                        key={item.trashId}
                        className="flex flex-col items-start p-6 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900/50 text-left"
                      >
                        <div className="flex justify-between w-full items-start mb-1">
                          <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest">{item.id}</span>
                          <span className="text-[10px] font-bold text-red-500 uppercase tracking-widest">Trashed</span>
                        </div>
                        <h3 className="text-lg font-bold text-zinc-700 dark:text-zinc-300 mb-2">{item.title || 'Untitled Graph'}</h3>
                        <p className="text-xs text-zinc-500 mb-4">Deleted on: {new Date(item.deletedAt).toLocaleString()}</p>
                        
                        <div className="mt-auto w-full flex gap-2">
                          <button
                            onClick={() => restoreGraph(item.trashId)}
                            className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 rounded-xl text-xs font-bold hover:bg-emerald-500/20 transition-all border border-emerald-500/20"
                          >
                            <Plus size={14} />
                            RESTORE
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteConfirmationId(item.id);
                            }}
                            className="flex items-center justify-center p-2 bg-red-500/10 text-red-600 dark:text-red-400 rounded-xl hover:bg-red-500/20 transition-all border border-red-500/20 shadow-sm active:scale-95"
                            title="Delete Permanently"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                    {trashList.length === 0 && (
                      <div className="col-span-full py-20 text-center text-zinc-400">
                        <Trash2 size={48} className="mx-auto mb-4 opacity-20" />
                        <p>Trash is empty.</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {graphList.map(graph => (
                      <div
                        key={graph.id}
                        onClick={() => loadGraph(graph.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            loadGraph(graph.id);
                          }
                        }}
                        className={cn(
                          "flex flex-col items-start p-4 md:p-6 rounded-2xl border transition-all text-left group cursor-pointer outline-none focus:ring-2 focus:ring-indigo-500 min-w-0",
                          currentGraphId === graph.id 
                            ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/20" 
                            : "border-zinc-200 dark:border-zinc-800 hover:border-indigo-400 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                        )}
                      >
                        <GraphThumbnail
                          graphId={graph.id}
                          thumbnail={graph.thumbnail}
                          currentDoc={currentGraphId === graph.id ? doc : null}
                        />
                        <div className="flex justify-between w-full items-center md:items-start gap-2 mb-1">
                          <span className="text-xs font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest truncate min-w-0">{graph.id}</span>
                          <div className="flex items-center gap-1 md:gap-2 flex-none">
                            {getMetaArea(graph) && (
                              <span className="text-[10px] font-bold bg-zinc-100 dark:bg-zinc-800 text-zinc-500 px-2 py-0.5 rounded-full uppercase tracking-tighter">
                                {getMetaArea(graph)}
                              </span>
                            )}
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteConfirmationId(graph.id);
                              }}
                              className="p-[15px] md:p-1.5 hover:bg-red-50 dark:hover:bg-red-950/30 text-zinc-400 hover:text-red-500 rounded-lg transition-colors"
                              title="Delete Graph"
                            >
                              <Trash2 size={14} />
                            </button>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                setDefaultGraph(defaultGraphId === graph.id ? null : graph.id);
                              }}
                              className={cn(
                                "p-[15px] md:p-1.5 rounded-lg transition-all active:scale-90",
                                defaultGraphId === graph.id 
                                  ? "bg-amber-100 dark:bg-amber-900/30 text-amber-500" 
                                  : "hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-amber-500"
                              )}
                              title={defaultGraphId === graph.id ? "Remove as Default" : "Set as Default"}
                            >
                              <Star size={14} fill={defaultGraphId === graph.id ? "currentColor" : "none"} />
                            </button>
                          </div>
                        </div>
                        <h3 className="text-lg font-bold text-zinc-900 dark:text-white group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors mb-2">{graph.title}</h3>
                        
                        {/* Categories */}
                        {graph.categories && graph.categories.length > 0 && (
                          <div className="flex flex-wrap gap-1 mb-3">
                            {graph.categories.map(cat => (
                              <span key={cat} className="text-[9px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 px-1.5 py-0.5 rounded border border-indigo-100 dark:border-indigo-800/50 uppercase tracking-tighter">
                                {cat}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Node Types Summary */}
                        {nodeTypeEntries(graph.nodeTypeCounts && Object.keys(graph.nodeTypeCounts).length ? graph.nodeTypeCounts : graph.nodeTypes).length > 0 && (
                          <div className="flex flex-wrap gap-x-3 gap-y-1 mt-auto pt-3 border-t border-zinc-100 dark:border-zinc-800 w-full">
                            {nodeTypeEntries(graph.nodeTypeCounts && Object.keys(graph.nodeTypeCounts).length ? graph.nodeTypeCounts : graph.nodeTypes).map(([type, count]) => (
                              <div key={type} className="flex items-center gap-1">
                                <span className={cn(
                                  "w-1.5 h-1.5 rounded-full",
                                  type === 'title' ? "bg-indigo-500" :
                                  type === 'notes' ? "bg-amber-500" :
                                  type === 'fulltext' ? "bg-purple-500" :
                                  type === 'image' ? "bg-emerald-500" : "bg-zinc-400"
                                )} />
                                <span className="text-[10px] font-medium text-zinc-500 dark:text-zinc-400 capitalize">
                                  {type}{count !== null && <>: <span className="font-bold text-zinc-700 dark:text-zinc-300">{count}</span></>}
                                </span>
                              </div>
                            ))}
                            {graph.nodeCount !== undefined && (
                              <div className="ml-auto text-[10px] font-bold text-zinc-400 uppercase tracking-widest">
                                {graph.nodeCount} Total
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    ))}
                    {graphList.length === 0 && (
                      <div className="col-span-full py-20 text-center text-zinc-400">
                        <Database size={48} className="mx-auto mb-4 opacity-20" />
                        <p>{searchQuery.trim() ? <>No graphs found for “{searchQuery.trim()}”.</> : 'No graphs found with the selected filter.'}</p>
                        {/* An empty search suggests meta areas (owner decision 2026-11-22): the
                            areas whose name holds the word, else the largest ones. From the list
                            already loaded for the Filter menu, so it costs no extra request. */}
                        {searchQuery.trim() && Array.isArray(metaAreas) && metaAreas.length > 0 && (() => {
                          const norm = (s: string) => s.toLowerCase().replace(/#/g, '').trim();
                          const q = norm(searchQuery);
                          const byCount = [...metaAreas].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
                          const matching = byCount.filter((a) => norm(a.name).includes(q) || (norm(a.name) && q.includes(norm(a.name))));
                          const shown = (matching.length ? matching : byCount).slice(0, 8);
                          return (
                            <div className="mt-6">
                              <p className="text-xs font-bold uppercase tracking-widest mb-3">
                                {matching.length ? 'Meta areas that match' : 'Try a meta area'}
                              </p>
                              <div className="flex flex-wrap justify-center gap-2">
                                {shown.map((a) => (
                                  <button
                                    key={a.name}
                                    onClick={() => { setSearchQuery(''); setSelectedMetaArea(a.name); }}
                                    className="px-3 py-1.5 rounded-lg bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-900"
                                  >
                                    {a.name} <span className="text-zinc-400">{a.count}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ) : viewMode === 'json' ? (
              <div className="bg-zinc-900 text-zinc-100 p-4 md:p-8 rounded-2xl md:rounded-3xl font-mono text-sm shadow-2xl border border-zinc-800 flex flex-col h-[calc(100dvh-230px)] md:h-[calc(100vh-200px)]">
                <div className="flex flex-wrap justify-between items-center gap-3 mb-4 md:mb-6">
                  <div className="flex items-center gap-3">
                    <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400">
                      <Code size={18} />
                    </div>
                    <span className="text-zinc-100 font-bold uppercase tracking-widest text-xs">Knowledge Graph JSON</span>
                  </div>
                  <div className="flex gap-4 items-center">
                    <button 
                      onClick={formatJson}
                      className="px-3 py-1.5 rounded-lg bg-zinc-800 text-zinc-400 hover:text-white text-[10px] font-bold uppercase tracking-widest transition-colors border border-zinc-700"
                    >
                      Format
                    </button>
                    <div className="h-4 w-[1px] bg-zinc-800 mx-1" />
                    <button 
                      onClick={() => setViewMode('edit')} 
                      className="text-zinc-400 hover:text-white text-[10px] font-bold uppercase tracking-widest transition-colors"
                    >
                      Cancel
                    </button>
                    <button 
                      onClick={handleApplyJson} 
                      className="px-4 py-2 rounded-xl bg-emerald-500 text-white hover:bg-emerald-400 text-[10px] font-bold uppercase tracking-widest transition-all shadow-lg shadow-emerald-500/20 active:scale-95"
                    >
                      Apply & Preview
                    </button>
                  </div>
                </div>
                <textarea
                  value={jsonValue}
                  onChange={(e) => setJsonValue(e.target.value)}
                  className="flex-1 bg-zinc-950 text-zinc-300 p-4 rounded-xl border border-zinc-800 focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500 outline-none resize-none font-mono text-xs leading-relaxed"
                  spellCheck={false}
                />
              </div>
            ) : (
              <AnimatePresence mode="popLayout">
                {doc.nodes
                  .filter(node => viewMode === 'edit' || node.visible)
                  .map((node, index) => (
                    <motion.div
                    key={node.id}
                    layout
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95 }}
                    className={cn(
                      "print-node group relative bg-white dark:bg-zinc-900 rounded-2xl md:rounded-3xl border transition-all duration-300",
                      editingNodeId === node.id ? "border-indigo-500 ring-4 ring-indigo-500/10 shadow-2xl" : "border-zinc-200 dark:border-zinc-800 hover:border-zinc-300 dark:hover:border-zinc-700 shadow-sm"
                    )}
                  >
                    {viewMode === 'edit' && (
                      <div className="absolute -left-12 top-1/2 -translate-y-1/2 hidden md:flex flex-col gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                        <button onClick={() => moveNode(index, 'up')} className="p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"><ChevronUp size={18} /></button>
                        <button onClick={() => moveNode(index, 'down')} className="p-1.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-lg text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200"><ChevronDown size={18} /></button>
                      </div>
                    )}

                    <div className="p-4 md:p-8">
                      <div className={cn(
                        "flex justify-between items-center md:items-start gap-2 max-md:-mr-2 max-md:-mt-1",
                        isNodeCollapsed(node) ? "mb-0" : "mb-3 md:mb-6"
                      )}>
                        <div className="flex items-center gap-2 md:gap-3 min-w-0">
                          <button
                            onClick={() => toggleNodeCollapsed(node.id)}
                            className="print:hidden flex-none p-1.5 -ml-1.5 rounded-lg text-zinc-400 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
                            title={isNodeCollapsed(node) ? "Expand section" : "Collapse section"}
                            aria-label={isNodeCollapsed(node) ? "Expand section" : "Collapse section"}
                            aria-expanded={!isNodeCollapsed(node)}
                          >
                            <ChevronRight size={18} className={cn("transition-transform", !isNodeCollapsed(node) && "rotate-90")} />
                          </button>
                          <span className="print:hidden flex-none px-3 py-1 bg-zinc-100 dark:bg-zinc-800 text-zinc-500 dark:text-zinc-400 rounded-full text-[10px] font-bold uppercase tracking-widest border border-zinc-200/50 dark:border-zinc-700/50">{node.type}</span>
                          <h3 className="font-bold text-zinc-900 dark:text-zinc-100 tracking-tight max-md:truncate">{stripTags(node.label) || 'Untitled Node'}</h3>
                        </div>
                        <div className="print:hidden flex flex-none items-center gap-1 md:gap-2">
                          {node.type === 'html-node' && !!node.info && (
                            <>
                              <button
                                type="button"
                                data-action="print-node"
                                onClick={() => printDocument(false)}
                                className="p-[13px] md:p-2 rounded-xl text-zinc-400 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                title="Print document"
                                aria-label={`Print ${stripTags(node.label) || 'HTML section'}`}
                              >
                                <Printer size={18} />
                              </button>
                              <button
                                type="button"
                                data-action="fullview-html"
                                onClick={() => setFullPageNode(node)}
                                className="p-[13px] md:p-2 rounded-xl text-zinc-400 hover:text-indigo-600 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors cursor-pointer"
                                title="View HTML page full screen"
                                aria-label={`Full-page view of ${stripTags(node.label) || 'HTML section'}`}
                              >
                                <Maximize2 size={18} />
                              </button>
                            </>
                          )}
                          {viewMode === 'edit' && (
                            <div className="flex flex-none md:gap-2 md:opacity-0 md:group-hover:opacity-100 transition-opacity">
                              <button
                                onClick={() => toggleNodeVisibility(node.id)}
                                className={cn(
                                  "p-[13px] md:p-2 rounded-xl transition-colors",
                                  node.visible ? "text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/30" : "text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800"
                                )}
                                title={node.visible ? "Visible in Preview" : "Hidden in Preview"}
                                aria-label={node.visible ? "Visible in Preview" : "Hidden in Preview"}
                              >
                                {node.visible ? <Eye size={18} /> : <EyeOff size={18} />}
                              </button>
                              <button
                                onClick={() => setEditingNodeId(node.id)}
                                className="p-[13px] md:p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-xl text-zinc-500 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                                aria-label="Edit section"
                              >
                                <Edit2 size={18} />
                              </button>
                              <button
                                onClick={() => deleteNode(node.id)}
                                className="hidden md:block p-2 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-xl text-zinc-500 hover:text-red-600 transition-colors"
                              >
                                <Trash2 size={18} />
                              </button>
                              <button
                                onClick={() => setNodeMenuId(node.id)}
                                className="md:hidden p-[13px] rounded-xl text-zinc-500 active:bg-zinc-100 dark:active:bg-zinc-800"
                                aria-label="Section actions: move, delete"
                              >
                                <MoreHorizontal size={18} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>

                      {!isNodeCollapsed(node) && (
                      <div className="relative max-md:overflow-x-auto">
                        <NodeRenderer node={node} editable={viewMode === 'edit'} />
                        {node.type === 'image' && !hasImageContent(node.info) ? (
                          <div className="py-10 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-zinc-400 gap-1">
                            <ImageOff size={24} className="mb-1 opacity-50" />
                            <p className="text-sm font-medium">Image section — no image yet</p>
                            <p className="text-xs">Open this section and drop, paste or choose an image.</p>
                          </div>
                        ) : (
                          viewMode === 'edit' && !node.info && !MEDIA_NODE_TYPES.includes(node.type) && !approvedTypes.has(node.type) && (
                            // The whole empty box opens the section editor. Before 2026-10-27 it only
                            // said "Click edit" and the edit icon appeared on hover alone, so an empty
                            // section (e.g. a new html-node) looked impossible to edit.
                            <button
                              type="button"
                              onClick={() => setEditingNodeId(node.id)}
                              className="w-full py-12 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-2xl flex flex-col items-center justify-center text-zinc-400 hover:border-indigo-300 hover:text-indigo-600 dark:hover:border-indigo-700 dark:hover:text-indigo-400 transition-colors cursor-pointer"
                            >
                              <Plus size={24} className="mb-2 opacity-50" />
                              <span className="text-sm font-medium">{node.type === 'html-node' ? 'Click to add HTML' : 'Click to add content'}</span>
                            </button>
                          )
                        )}
                      </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
            )}
          </div>
        </div>
        <div className="contents print:hidden"><MobileBottomNav /></div>
      </main>

      <Sheet
        open={!!nodeMenuNode}
        onClose={() => setNodeMenuId(null)}
        title="Section"
        subtitle={nodeMenuNode ? stripTags(nodeMenuNode.label) || 'Untitled Node' : undefined}
      >
        <SheetAction icon={ChevronUp} label="Move up" disabled={nodeMenuIndex <= 0} onClick={() => moveNode(nodeMenuIndex, 'up')} />
        <SheetAction icon={ChevronDown} label="Move down" disabled={nodeMenuIndex >= doc.nodes.length - 1} onClick={() => moveNode(nodeMenuIndex, 'down')} />
        <SheetAction
          icon={Trash2}
          label="Delete section"
          danger
          onClick={() => {
            if (nodeMenuNode) deleteNode(nodeMenuNode.id);
            setNodeMenuId(null);
          }}
        />
      </Sheet>

      {/* Reorder Modal */}
      <ReorderModal />

      {/* SEO Modal */}
      <SEOModal />

      {/* Version History Modal */}
      <VersionHistoryModal />

      {/* Translation Modal */}
      <TranslationModal />

      <div className="contents print:hidden">
        <AgentModal />
        <AgentChat />
      </div>

      {/* Slide-over Editor */}
      <AnimatePresence>
        {editingNodeId && editingNode && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setEditingNodeId(null)}
              className="fixed inset-0 bg-black/40 backdrop-blur-sm z-40"
            />
            <motion.div
              initial={{ x: '100%' }}
              animate={{ x: 0 }}
              exit={{ x: '100%' }}
              transition={{ type: 'spring', damping: 25, stiffness: 200 }}
              className="fixed right-0 top-0 bottom-0 w-full max-w-2xl bg-white dark:bg-zinc-950 z-50 shadow-2xl border-l border-zinc-200 dark:border-zinc-800"
            >
              <NodeEditor />
              {isGenerating && (
                <div className="absolute inset-0 bg-white/50 dark:bg-zinc-950/50 backdrop-blur-[2px] flex items-center justify-center z-[60]">
                  <div className="flex flex-col items-center gap-4">
                    <div className="w-12 h-12 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                    <p className="text-sm font-bold text-indigo-600 animate-pulse uppercase tracking-widest">AI is thinking...</p>
                  </div>
                </div>
              )}
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* New Graph Modal */}
      <AnimatePresence>
        {isNewGraphModalOpen && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl p-8 w-full max-w-md shadow-2xl border border-zinc-200 dark:border-zinc-800"
            >
              <div className="flex justify-between items-center mb-6">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-indigo-500/20 text-indigo-400">
                    <Database size={20} />
                  </div>
                  <h2 className="text-xl font-bold text-zinc-900 dark:text-white">Create New Graph</h2>
                </div>
                <button 
                  onClick={() => setIsNewGraphModalOpen(false)}
                  className="p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded-full transition-colors"
                >
                  <X size={20} className="text-zinc-400" />
                </button>
              </div>

              <div className="space-y-6">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Graph Title</label>
                  <input 
                    type="text"
                    autoFocus
                    value={newGraphTitle}
                    onChange={(e) => setNewGraphTitle(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && createNewGraph()}
                    placeholder="e.g. History of Rome"
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-500 uppercase tracking-widest mb-2">Meta Area</label>
                  <input 
                    type="text"
                    value={newGraphMetaArea}
                    onChange={(e) => setNewGraphMetaArea(e.target.value)}
                    placeholder="e.g. History"
                    className="w-full bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-800 rounded-xl px-4 py-3 text-sm focus:ring-2 focus:ring-indigo-500 outline-none transition-all"
                  />
                </div>

                <div className="flex gap-3 pt-4">
                  <button 
                    onClick={() => setIsNewGraphModalOpen(false)}
                    className="flex-1 px-4 py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-xs font-bold uppercase tracking-widest hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-all"
                  >
                    Cancel
                  </button>
                  <button 
                    onClick={createNewGraph}
                    disabled={!newGraphTitle.trim()}
                    className="flex-1 px-4 py-3 rounded-xl bg-indigo-600 text-white text-xs font-bold uppercase tracking-widest hover:bg-indigo-500 transition-all shadow-lg shadow-indigo-500/20 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95"
                  >
                    Create Graph
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {/* Delete Confirmation Modal */}
        {deleteConfirmationId && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-zinc-950/60 backdrop-blur-sm">
            <motion.div 
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              className="bg-white dark:bg-zinc-900 rounded-3xl p-8 w-full max-w-md shadow-2xl border border-zinc-200 dark:border-zinc-800"
            >
              <div className="flex items-center gap-3 mb-6">
                <div className="p-2 rounded-lg bg-red-500/20 text-red-500">
                  <Trash2 size={24} />
                </div>
                <h2 className="text-xl font-bold text-zinc-900 dark:text-white">
                  {isTrashView ? 'Delete Permanently?' : 'Move to Trash?'}
                </h2>
              </div>
              
              <p className="text-zinc-500 dark:text-zinc-400 mb-8">
                {isTrashView 
                  ? 'Are you sure you want to permanently delete this knowledge graph? This action cannot be undone.'
                  : 'Are you sure you want to move this knowledge graph to the trash? It will be automatically deleted after 30 days.'}
              </p>

              <div className="flex gap-3">
                <button 
                  onClick={() => setDeleteConfirmationId(null)}
                  className="flex-1 px-4 py-3 rounded-xl bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-400 text-xs font-bold uppercase tracking-widest hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-all"
                >
                  Cancel
                </button>
                <button 
                  onClick={deleteGraph}
                  className={cn(
                    "flex-1 px-4 py-3 rounded-xl text-white text-xs font-bold uppercase tracking-widest transition-all shadow-lg active:scale-95",
                    isTrashView ? "bg-red-600 hover:bg-red-500 shadow-red-500/20" : "bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 hover:bg-zinc-800 dark:hover:bg-zinc-200 shadow-zinc-500/20"
                  )}
                >
                  {isTrashView ? 'Delete Permanently' : 'Move to Trash'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
      </div>
      <HtmlFullPageModal node={fullPageNode} onClose={() => setFullPageNode(null)} />
    </div>
  );
}
