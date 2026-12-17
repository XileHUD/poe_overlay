/** Return player-facing text only. File paths and IPC errors belong in diagnostics. */
export function catalogHelp(error?: unknown): string {
  const reason = error instanceof Error ? error.message : error;
  if (reason === 'not_found' || reason === 'invalid_path') {
    return 'A local file is missing. Open Settings > Data and choose Reload Data.';
  }
  return 'Open Settings > Data and choose Reload Data.';
}
