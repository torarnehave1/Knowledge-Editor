// Set by vite.config.ts at build time.
declare const __BUILD_COMMIT__: string;
declare const __BUILD_TIME__: string;

export const BUILD_COMMIT: string = __BUILD_COMMIT__;
export const BUILD_TIME: string = __BUILD_TIME__;

/** Short commit, e.g. "c7e9890"; "dev" on the dev server, which is not a deployed build. */
export const versionLabel = (): string =>
  import.meta.env.DEV ? 'dev' : BUILD_COMMIT ? BUILD_COMMIT.slice(0, 7) : 'unknown';

/** Build time in the reader's local time, e.g. "2 Dec 2026, 21:10". */
export const buildTimeLabel = (): string =>
  new Date(BUILD_TIME).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
