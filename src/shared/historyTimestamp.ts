/** Merchant history and older saves use ISO dates, Unix seconds or milliseconds. */
export function canonicalTs(entry: { time?: unknown; listedAt?: unknown; date?: unknown; ts?: unknown }): number {
  let raw = entry?.time ?? entry?.listedAt ?? entry?.date ?? entry?.ts;
  if (typeof raw === 'string') {
    const text = raw.trim();
    if (!/^\d+(?:\.\d+)?$/.test(text)) {
      const parsed = Date.parse(text);
      return parsed > 0 ? parsed : 0;
    }
    raw = Number(text);
  }
  if (typeof raw !== 'number' || !(raw > 0) || raw > 8.64e15) return 0;
  return raw < 1e12 ? raw * 1000 : raw;
}
