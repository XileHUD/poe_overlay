/**
 * historyChart.ts
 *
 * Trade history chart visualization:
 * - Cumulative earnings chart (canvas-based)
 * - Per-currency sales or all sales valued in the selected currency
 * - Time analytics bar chart (hourly/daily, trades/value)
 * - Adaptive axis scaling & responsive sizing
 * - Redraws coalesced to one per animation frame; unchanged frames are skipped
 */

import { canonicalTs, historyState, type HistoryEntryRaw } from './historyData';
import { historyVisible } from './historyView';
import { normalizeCurrency } from '../utils';
import { formatValue, refreshCombined, setCombinedTarget, type ChartCurrency, type CombinedSeries } from './historyCombined';

type TimeValueCurrency = "divine" | "exalted" | "chaos";
type PointKey = "d" | "e" | "a" | "c";

/** Chart points stored column-wise: timestamps (ms) and cumulative value per currency. */
interface ChartSeries {
  t: Float64Array;
  d: Float64Array;  // divine cumulative
  e: Float64Array;  // exalted cumulative
  a: Float64Array;  // annul cumulative
  c: Float64Array;  // chaos cumulative
}

interface ChartState {
  series: ChartSeries;
  current: ChartCurrency;
  combined: boolean;
  lastTotals: { divine: number; exalted: number; annul: number; chaos: number };
  // Time analytics state
  timeMode: "off" | "hourly" | "daily";
  timeMetric: "trades" | "value";
  timeValueCurrency: TimeValueCurrency;
}

/** Parsed fields of a history entry, cached per entry object. */
interface EntryMeta {
  rawTime: unknown;
  rawCur: unknown;
  rawAmt: unknown;
  t: number;
  id: string;
  cur: PointKey | null;
  amt: number;
}

type TimeBucket = Record<"trades" | PointKey, number>;

interface TimeAggregate {
  entries: HistoryEntryRaw[];
  length: number;
  seriesVersion: number;
  version: number;
  hourly: TimeBucket[];
  daily: TimeBucket[];
}

const _chartState: ChartState = {
  series: createSeries(0),
  current: "divine",
  combined: false,
  lastTotals: { divine: 0, exalted: 0, annul: 0, chaos: 0 },
  timeMode: "off",
  timeMetric: "trades",
  timeValueCurrency: "divine"
};

const POINT_KEYS: Record<string, PointKey> = { divine: "d", exalted: "e", annul: "a", chaos: "c" };
const SERIES_COLORS: Record<ChartCurrency, string> = { divine: "#d4af37", exalted: "#3f6aa1", annul: "#7b40b3", chaos: "#4a6a35" };
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MAX_DRAW_RETRIES = 20;

function createSeries(n: number): ChartSeries {
  const col = () => new Float64Array(n);
  return { t: col(), d: col(), e: col(), a: col(), c: col() };
}

const _metaCache = new WeakMap<object, EntryMeta>();
const _curCache = new Map<string, string>();
let combined: CombinedSeries | undefined;
const _date = new Date(0);

let _seriesVersion = 0;
let _timeAgg: TimeAggregate | null = null;
let _timeAggVersion = 0;

let _drawPending = false;
let _rafId: number | null = null;
let _retryTimer: ReturnType<typeof setTimeout> | null = null;
let _retries = 0;
let _lastCanvas: HTMLCanvasElement | null = null;
let _lastSignature = "";

function currentEntries(): HistoryEntryRaw[] {
  return Array.isArray(historyState.items) ? historyState.items : [];
}

function finite(raw: unknown): number {
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
}

function currencyKey(raw: unknown): string {
  const str = typeof raw === "string" ? raw : null;
  if (str !== null && _curCache.has(str)) return _curCache.get(str)!;
  const key = normalizeCurrency(raw);
  if (str !== null && _curCache.size < 256) _curCache.set(str, key);
  return key;
}

/** Parse an entry once; re-parse when its raw fields are mutated in place. */
function entryMeta(entry: any): EntryMeta {
  const rawTime = entry?.time ?? entry?.listedAt ?? entry?.date ?? entry?.ts ?? 0;
  const rawCur = entry?.price?.currency ?? entry?.currency ?? "";
  const rawAmt = entry?.price?.amount ?? entry?.amount ?? 0;
  const cacheable = entry !== null && typeof entry === "object";
  let meta = cacheable ? _metaCache.get(entry) : undefined;
  if (!meta || meta.rawTime !== rawTime || meta.rawCur !== rawCur || meta.rawAmt !== rawAmt) {
    const id = currencyKey(rawCur);
    const cur = Object.hasOwn(POINT_KEYS, id) ? POINT_KEYS[id] : null;
    meta = { rawTime, rawCur, rawAmt, t: canonicalTs(entry), id, cur, amt: finite(rawAmt) };
    if (cacheable) _metaCache.set(entry, meta);
  }
  return meta;
}

function seriesChanged(): void {
  _seriesVersion++;
  _timeAgg = null;
}

/**
 * Recompute the chart series from the current filtered view (historyState.items).
 * Creates cumulative data points sorted by time (stable for equal timestamps).
 * Adds a synthetic first point (1 minute before first trade at 0)
 * and a final point at current time matching view totals.
 * An empty view yields an empty chart; it never falls back to the full store.
 */
export function recomputeChartSeriesFromStore(): void {
  // Array#sort is stable (ties keep view order) and near-linear on already time-ordered views
  const metas = currentEntries().map(entryMeta).sort((x, y) => x.t - y.t);
  const s = createSeries(metas.length ? metas.length + 2 : 0);
  let len = 0, d = 0, e = 0, a = 0, c = 0;
  const put = (t: number) => {
    s.t[len] = t;
    s.d[len] = d;
    s.e[len] = e;
    s.a[len] = a;
    s.c[len] = c;
    len++;
  };

  if (metas.length) put(metas[0].t - 60_000);
  for (const m of metas) {
    if (m.cur === "d") d += m.amt;
    else if (m.cur === "e") e += m.amt;
    else if (m.cur === "a") a += m.amt;
    else if (m.cur === "c") c += m.amt;
    put(m.t);
  }
  // Final point at 'now' matching view totals (chart and header alignment)
  if (d || e || a || c) put(Date.now());

  const trim = (col: Float64Array) => col.subarray(0, len);
  _chartState.series = { t: trim(s.t), d: trim(s.d), e: trim(s.e), a: trim(s.a), c: trim(s.c) };
  _chartState.lastTotals = { divine: d, exalted: e, annul: a, chaos: c };
  seriesChanged();
  refreshCombined(metas, series => {
    combined = series;
    if (_chartState.combined && _chartState.timeMode === "off") {
      _lastSignature = "";
      drawHistoryChart();
    }
  }, _chartState.combined ? _chartState.current : "divine");
}

/**
 * Update chart with new totals from header.
 * Adds a new data point if totals have changed.
 * Limits chart to last 200 points.
 */
export function updateHistoryChartFromTotals(totals: Record<string, number>): void {
  if (!historyVisible()) return;

  const d = finite(totals?.divine), e = finite(totals?.exalted), a = finite(totals?.annul), c = finite(totals?.chaos);
  const s = _chartState.series;
  const last = _chartState.lastTotals;

  if (!currentEntries().length && !d && !e && !a && !c) {
    // Empty view: clear instead of drawing a synthetic zero line
    if (s.t.length || last.divine || last.exalted || last.annul || last.chaos) {
      _chartState.series = createSeries(0);
      _chartState.lastTotals = { divine: 0, exalted: 0, annul: 0, chaos: 0 };
      seriesChanged();
    }
  } else if (!s.t.length || d !== last.divine || e !== last.exalted || a !== last.annul || c !== last.chaos) {
    // Copy-on-append keeps the columns exact-size; header updates are infrequent
    const drop = s.t.length >= 200 ? 1 : 0;
    const append = (col: Float64Array, v: number) => {
      const out = new Float64Array(col.length + 1 - drop);
      out.set(col.subarray(drop));
      out[out.length - 1] = v;
      return out;
    };
    _chartState.series = { t: append(s.t, Date.now()), d: append(s.d, d), e: append(s.e, e), a: append(s.a, a), c: append(s.c, c) };
    _chartState.lastTotals = { divine: d, exalted: e, annul: a, chaos: c };
    seriesChanged();
  }

  drawHistoryChart();
}

/** Nice Y tick values (1, 2, 2.5, 5 x 10^n steps) strictly below maxVal. */
function niceYTicks(maxVal: number, decimal = false): number[] {
  if (!decimal && maxVal <= 1) return [1];
  const rawStep = maxVal / 4;
  const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const step = [1, 2, 2.5, 5, 10].map(f => f * pow10).find(s => rawStep <= s) ?? pow10;
  const ticks: number[] = [];
  if (Number.isFinite(step) && step > 0) {
    for (let v = step; v < maxVal; v += step) ticks.push(v);
  }
  return ticks.length ? ticks : [maxVal];
}

function drawAxes(ctx: CanvasRenderingContext2D, W: number, H: number, padL: number, padR: number, padT: number, padB: number): void {
  ctx.strokeStyle = "#444";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padL, padT);
  ctx.lineTo(padL, H - padB);
  ctx.lineTo(W - padR, H - padB);
  ctx.stroke();
}

function drawYGrid(ctx: CanvasRenderingContext2D, ticks: number[], Y: (v: number) => number, x0: number, x1: number): void {
  ctx.strokeStyle = "#2d2d2d";
  ctx.lineWidth = 1;
  ctx.setLineDash?.([3, 3]);
  for (const v of ticks) {
    ctx.beginPath();
    ctx.moveTo(x0, Y(v));
    ctx.lineTo(x1, Y(v));
    ctx.stroke();
  }
  ctx.setLineDash?.([]);
}

/**
 * Cumulative earnings line chart.
 * - Adaptive Y-axis scaling, X-axis labelled by trade count
 * - Color-coded by currency, recent points drawn as dots
 * - Flat runs are skipped losslessly; very dense series keep the
 *   first/min/max/last vertex of each half-pixel column
 */
function renderSeriesChart(ctx: CanvasRenderingContext2D, W: number, H: number): void {
  const decimal = _chartState.combined;
  if (decimal && !combined?.t.length) return;
  let T = decimal ? combined!.t : _chartState.series.t;
  let V = decimal ? combined!.v : _chartState.series[POINT_KEYS[_chartState.current]];
  if (!T.length) return;
  if (T.length === 1) {
    T = Float64Array.of(T[0] - 60_000, T[0]);
    V = Float64Array.of(V[0], V[0]);
  }

  const len = T.length;
  let maxVal = decimal ? 0 : 1;
  let totalTrades = 0; // trades that increased the cumulative value of this currency
  for (let i = 0; i < len; i++) {
    if (V[i] > maxVal) maxVal = V[i];
    if (i > 0 && V[i] > V[i - 1]) totalTrades++;
  }

  const topLabel = decimal ? formatValue(maxVal) : String(Math.round(maxVal));
  const padL = decimal ? Math.max(46, topLabel.length * 6 + 6) : 36;
  const padR = 8, padT = 8, padB = 22;
  const baseY = H - padB;
  const plotW = W - padL - padR;
  const t0 = T[0], t1 = T[len - 1] || t0 + 1;
  const X = (t: number) => padL + (plotW * (t - t0)) / Math.max(1, t1 - t0);
  const Y = (v: number) => baseY - ((H - padT - padB) * v) / maxVal;

  drawAxes(ctx, W, H, padL, padR, padT, padB);
  const yTicks = niceYTicks(maxVal, decimal);
  drawYGrid(ctx, yTicks, Y, padL, W - padR);

  // Y labels: 0, interior ticks kept >= 14px apart (bottom up, clear of the top label), max
  ctx.fillStyle = "#999";
  ctx.font = "10px Segoe UI, sans-serif";
  ctx.textAlign = "right";
  const minGap = 14, topY = padT + 10;
  ctx.fillText("0", padL - 4, baseY + 10);
  let lastY = Infinity;
  for (const v of yTicks) {
    const y = Y(v) + 3;
    if (Math.abs(y - topY) < minGap || (lastY !== Infinity && Math.abs(lastY - y) < minGap)) continue;
    ctx.fillText(decimal ? String(Number(v.toPrecision(5))) : String(v), padL - 4, y);
    lastY = y;
  }
  ctx.fillText(topLabel, padL - 4, topY);

  // X labels: 1, interior trade indices on a nice step (>= 24px apart), total
  if (totalTrades > 0) {
    const rawStep = Math.ceil(totalTrades / 5);
    const pow10 = Math.pow(10, Math.floor(Math.log10(rawStep)));
    const xStep = [1, 2, 5, 10].map(f => f * pow10).find(s => rawStep <= s) ?? rawStep;
    const minXGap = 24;
    ctx.fillStyle = "#777";
    ctx.font = "9px Segoe UI, sans-serif";
    ctx.textAlign = "left";
    let lastX = padL + 2;
    ctx.fillText("1", lastX, baseY + 12);

    ctx.textAlign = "center";
    for (let i = xStep; i < totalTrades; i += xStep) {
      const x = X(T[Math.min(i, len - 1)]);
      if (x - lastX < minXGap) continue;
      ctx.beginPath();
      ctx.strokeStyle = "#2d2d2d";
      ctx.setLineDash?.([2, 3]);
      ctx.moveTo(x, padT);
      ctx.lineTo(x, baseY);
      ctx.stroke();
      ctx.setLineDash?.([]);
      ctx.fillText(String(i), x, baseY + 12);
      lastX = x;
    }

    const endX = W - padR - 2;
    ctx.textAlign = "right";
    if (endX - lastX >= minXGap * 0.6) ctx.fillText(String(totalTrades), endX, baseY + 12);
  }

  // Line
  const color = SERIES_COLORS[_chartState.current];
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();

  let prevT = T[0], prevV = V[0];
  let ex = X(prevT), ey = Y(prevV);
  ctx.moveTo(ex, ey);
  const emit = (x: number, y: number) => {
    if (x !== ex || y !== ey) ctx.lineTo((ex = x), (ey = y));
  };

  const dense = plotW > 0 && len > Math.max(1024, Math.ceil(plotW * 4));
  let col = 0, count = 0, minFirst = true;
  let fx = 0, fy = 0, lx = 0, ly = 0, minX = 0, minY = 0, maxX = 0, maxY = 0;
  const flush = () => {
    if (!count) return;
    emit(fx, fy);
    if (count > 1) {
      if (minFirst) { emit(minX, minY); emit(maxX, maxY); } else { emit(maxX, maxY); emit(minX, minY); }
      emit(lx, ly);
    }
    count = 0;
  };

  for (let i = 1; i < len - 1; i++) {
    const t = T[i], v = V[i];
    // Interior point of a horizontal run adds nothing to the path
    if (v === prevV && v === V[i + 1] && t >= prevT && t <= T[i + 1]) continue;
    prevT = t;
    prevV = v;
    const x = X(t), y = Y(v);
    if (!dense) {
      if (decimal) ctx.lineTo(x, Y(V[i - 1]));
      ctx.lineTo(x, y);
      continue;
    }
    const c = Math.floor((x - padL) * 2);
    if (count && c === col) {
      if (y < minY) { minX = x; minY = y; minFirst = false; }
      if (y > maxY) { maxX = x; maxY = y; minFirst = true; }
      lx = x; ly = y; count++;
    } else {
      flush();
      col = c; count = 1; minFirst = true;
      fx = minX = maxX = lx = x;
      fy = minY = maxY = ly = y;
    }
  }
  flush();
  ctx.lineTo(X(T[len - 1]), Y(V[len - 1]));
  ctx.stroke();

  // Recent data points as dots
  ctx.fillStyle = color;
  for (let i = Math.max(0, len - 6); i < len; i++) {
    ctx.beginPath();
    ctx.arc(X(T[i]), Y(V[i]), 2, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * Aggregate the current view by hour of day (0-23) and day of week (0=Sunday)
 * in one pass. Cached until the view or series changes.
 */
function timeAggregate(): TimeAggregate {
  const entries = currentEntries();
  const cached = _timeAgg;
  if (cached && cached.entries === entries && cached.length === entries.length && cached.seriesVersion === _seriesVersion) {
    return cached;
  }

  const bucket = (): TimeBucket => ({ trades: 0, d: 0, e: 0, a: 0, c: 0 });
  const hourly = Array.from({ length: 24 }, bucket);
  const daily = Array.from({ length: 7 }, bucket);

  for (const entry of entries) {
    const { t, cur, amt } = entryMeta(entry);
    if (!t) continue;
    _date.setTime(t);
    const hb = hourly[_date.getHours()], db = daily[_date.getDay()];
    if (!hb || !db) continue; // timestamp outside the Date range
    hb.trades++;
    db.trades++;
    if (cur) {
      hb[cur] += amt;
      db[cur] += amt;
    }
  }

  return (_timeAgg = { entries, length: entries.length, seriesVersion: _seriesVersion, version: ++_timeAggVersion, hourly, daily });
}

/** Time analytics bar chart (trades or value per hour/day). */
function renderTimeAnalyticsChart(ctx: CanvasRenderingContext2D, W: number, H: number, agg: TimeAggregate): void {
  const isHourly = _chartState.timeMode === "hourly";
  const isTrades = _chartState.timeMetric === "trades";
  const data = isHourly ? agg.hourly : agg.daily;
  const metric = isTrades ? "trades" : POINT_KEYS[_chartState.timeValueCurrency];
  const values = data.map(b => b[metric]);
  const maxVal = values.reduce((m, v) => (v > m ? v : m), 1);

  const padL = 36, padR = 8, padT = 20, padB = 30;
  const baseY = H - padB;
  const chartH = baseY - padT;
  const barSpacing = 2;
  const barWidth = Math.max(8, (W - padL - padR - (data.length - 1) * barSpacing) / data.length);
  const stride = barWidth + barSpacing;
  const Y = (v: number) => baseY - (chartH * v) / maxVal;

  drawAxes(ctx, W, H, padL, padR, padT, padB);
  const yTicks = niceYTicks(maxVal);
  drawYGrid(ctx, yTicks, Y, padL, W - padR);

  ctx.fillStyle = "#999";
  ctx.font = "10px Segoe UI, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("0", padL - 4, baseY + 10);
  for (const v of yTicks) ctx.fillText(String(Math.round(v)), padL - 4, Y(v) + 3);
  ctx.fillText(String(Math.round(maxVal)), padL - 4, padT + 10);

  ctx.fillStyle = isTrades ? "#3f6aa1" : SERIES_COLORS[_chartState.timeValueCurrency];
  values.forEach((v, i) => {
    const barHeight = chartH * (v / maxVal);
    ctx.fillRect(padL + i * stride, baseY - barHeight, barWidth, barHeight);
  });

  ctx.fillStyle = "#999";
  ctx.font = "9px Segoe UI, sans-serif";
  ctx.textAlign = "center";
  for (let i = 0; i < data.length; i += isHourly ? 3 : 1) {
    ctx.fillText(isHourly ? `${i}h` : DAY_NAMES[i], padL + i * stride + barWidth / 2, baseY + 14);
  }
}

function clearRetry(): void {
  if (_retryTimer !== null) clearTimeout(_retryTimer);
  _retryTimer = null;
  _retries = 0;
}

/** Retry (up to 20 x 50ms, one timer at a time) while the chart has no layout yet. */
function scheduleRetry(): void {
  if (_retryTimer !== null || _retries >= MAX_DRAW_RETRIES) return;
  _retries++;
  _retryTimer = setTimeout(() => {
    _retryTimer = null;
    drawHistoryChart();
  }, 50);
}

function renderChartNow(): void {
  if (!historyVisible()) {
    _lastSignature = "";
    return clearRetry();
  }

  const canvas = document.getElementById("historyChart") as HTMLCanvasElement | null;
  const ctx = canvas?.getContext("2d");
  if (!canvas || !ctx || canvas.offsetParent === null) {
    _lastSignature = "";
    return clearRetry();
  }

  const chartWrap = document.getElementById("historyChartWrap") as HTMLElement | null;
  const W = Math.floor(canvas.clientWidth || chartWrap?.clientWidth || 0);
  const H = Math.floor(canvas.clientHeight || 0);
  if (!chartWrap || chartWrap.offsetParent === null || W <= 0 || H <= 0) {
    _lastSignature = "";
    return scheduleRetry();
  }
  clearRetry();

  const dpr = window.devicePixelRatio || 1;
  const backingWidth = Math.round(W * dpr);
  const backingHeight = Math.round(H * dpr);
  const agg = _chartState.timeMode !== "off" ? timeAggregate() : null;
  const signature = agg
    ? `time:${_chartState.timeMode}:${_chartState.timeMetric}:${_chartState.timeValueCurrency}:${agg.version}`
    : `series:${_chartState.current}:${_chartState.combined}:${_seriesVersion}`;
  const fullSignature = `${backingWidth}x${backingHeight}@${dpr}|${signature}`;

  // Skip repaint when nothing visible changed since the last paint on this canvas
  if (
    canvas === _lastCanvas &&
    fullSignature === _lastSignature &&
    canvas.width === backingWidth &&
    canvas.height === backingHeight
  ) {
    return;
  }

  if (canvas.width !== backingWidth) canvas.width = backingWidth;
  if (canvas.height !== backingHeight) canvas.height = backingHeight;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, W, H);

  if (agg) renderTimeAnalyticsChart(ctx, W, H, agg);
  else renderSeriesChart(ctx, W, H);

  _lastCanvas = canvas;
  _lastSignature = fullSignature;
}

/**
 * Draw the cumulative earnings chart (or the time analytics chart in time mode).
 * Repeated calls within one frame coalesce into a single requestAnimationFrame paint.
 */
export function drawHistoryChart(): void {
  if (!historyVisible()) {
    // Leaving the history view: drop pending work and force a repaint on return
    if (_rafId !== null && typeof window.cancelAnimationFrame === "function") window.cancelAnimationFrame(_rafId);
    _rafId = null;
    _drawPending = false;
    _lastSignature = "";
    clearRetry();
    return;
  }
  if (_drawPending) return;
  if (typeof window.requestAnimationFrame !== "function") return renderChartNow();

  _drawPending = true;
  const id: unknown = window.requestAnimationFrame(() => {
    if (!_drawPending) return; // cancelled
    _drawPending = false;
    _rafId = null;
    renderChartNow();
  });
  // A synchronous rAF has already run the callback and cleared the flag
  if (_drawPending && typeof id === "number") _rafId = id;
}

/** Currency selection and summing are independent of each other and of time mode. */
export function setChartCurrency(cur: ChartCurrency, combined = _chartState.combined): void {
  _chartState.current = cur;
  _chartState.combined = combined;
  setCombinedTarget(combined ? cur : "divine");
  drawHistoryChart();
}

/**
 * Enable time analytics mode
 */
export function enableTimeMode(period: "hourly" | "daily", metric: "trades" | "value", currency?: TimeValueCurrency): void {
  _chartState.timeMode = period;
  _chartState.timeMetric = metric;
  if (currency) _chartState.timeValueCurrency = currency;
  drawHistoryChart();
}

/**
 * Disable time analytics mode and return to currency chart
 */
export function disableTimeMode(): void {
  _chartState.timeMode = "off";
  drawHistoryChart();
}

/**
 * Update time mode settings and redraw
 */
export function updateTimeMode(period?: "hourly" | "daily", metric?: "trades" | "value", currency?: TimeValueCurrency): void {
  if (period) _chartState.timeMode = period;
  if (metric) _chartState.timeMetric = metric;
  if (currency) _chartState.timeValueCurrency = currency;
  if (_chartState.timeMode !== "off") drawHistoryChart();
}
