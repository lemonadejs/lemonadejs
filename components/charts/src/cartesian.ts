/**
 * <Chart /> cartesian renderers — everything drawn on the shared
 * category/value axis frame: bars/stacked/line/combo (and the histogram
 * + streamgraph variants inside bars()), waterfall, candlestick/ohlc,
 * boxplot, arearange/columnrange/dumbbell, lollipop.
 */
import { css, html, type View } from 'lemonadejs';
import { PALETTES, fillVar, fontPx, fontSpec, isStrokeMarker, markerStroke, outline, showLabels, type Model, type NormKind, type NormPoint, type NormSeries, type RenderCtx } from './model';
import { DEFAULT_CHART_FONT, fixedScale, lerpColor, measureMaxWidth, measureTextWidth, niceExtent, niceScale, parseX, polyPath, smoothPath, stepPath, textOn, timeTicks } from './helpers';
import { fit } from './trend';

/** What the renderers assume until the chart font is read (index.ts). */
const DEFAULT_FONT_METRICS = { fontSize: 16, fontFamily: DEFAULT_CHART_FONT, rootFontSize: 16 };

/** The value-axis gutters, sized from the measured tick text: the left one
 *  (--lm-chart-gutter, 44px in CSS) and the right one (--lm-chart-gutter-r,
 *  40px). A gutter is only written when its ticks need more than the CSS
 *  default (or the labels carry their own size); hidden left ticks shrink
 *  the left gutter to the right-hand spacing. `right` is the right gutter
 *  in px, for the inline grid inset. */
export const gutterVars = (m: Model, ctx: RenderCtx, leftShown: boolean, leftLabels: string[],
    rightShown = false, rightLabels: string[] = [], minLeft = 0): { style: string | false; right: number } => {
    const vars: Record<string, string> = {};
    const fm = ctx.fontMetrics.value || DEFAULT_FONT_METRICS;
    // the tick sits 8px off the plot edge; 4px more keeps it off the title
    const need = (labels: string[], key: 'ylabels' | 'y2labels'): number => {
        const spec = fontSpec(m.fonts, key, fm, key === 'y2labels' ? 'ylabels' : undefined);
        return Math.ceil(measureMaxWidth(labels, spec.font, spec.px)) + 12;
    };
    let left = leftShown ? 44 : 10;
    if (!leftShown) vars['--lm-chart-gutter'] = 'var(--lm-chart-pad-r)';
    else if (leftLabels.length) {
        // yaxis.fit: the gutter is as wide as its longest tick, plus the room
        // the plot has on its right — the axis and the plot, together, sit
        // centred in the chart. Default: 44px at least (charts stacked in a
        // column keep their plots aligned whatever their ticks).
        const w = need(leftLabels, 'ylabels');
        if (m.yfit) {
            left = Math.max(28, w + 8);
            vars['--lm-chart-gutter'] = left + 'px';
        } else {
            left = Math.max(44, w);
            if (w > 44 || fontPx(m.fonts, 'ylabels', 0) > 0) vars['--lm-chart-gutter'] = left + 'px';
        }
    }
    // room for what reaches further left (the first angled category label)
    if (minLeft > left) vars['--lm-chart-gutter'] = minLeft + 'px';
    let right = 40;
    if (rightShown && rightLabels.length) {
        const w = need(rightLabels, 'y2labels');
        if (w > 40 || fontPx(m.fonts, 'y2labels', 0) > 0) { right = Math.max(40, w); vars['--lm-chart-gutter-r'] = right + 'px'; }
    }
    return { style: Object.keys(vars).length ? css(vars) : false, right };
};

/** A value label pinned above one point, placed in % like the markers
 *  (line/area/stacked area/scatter; independent of the markers). */
export const pointLabel = (x: number, y: number, text: string, dim: string | false): View =>
    html`<span class="lm-chart-point-label" data-dim="${dim}"
        style="${css({ left: x.toFixed(2) + '%', top: y.toFixed(2) + '%' })}">${text}</span>`;

/** The line of a series: `bordercolor` when set (as on bars, the outline
 *  colour), else its `color`. `color` stays the fill (markers, areas). */
export const lineColor = (s: NormSeries): string => s.bordercolor || s.color;

/** Per-series stroke overrides on top of the stylesheet (width in px). */
export const strokeStyle = (s: NormSeries): string =>
    css(s.width ? { stroke: lineColor(s), 'stroke-width': s.width } : { stroke: lineColor(s) });

/** A marker: filled with `color`; with `bordercolor` its ring takes that
 *  colour (`borderwidth` px) instead of the surface; the stylesheet draws a
 *  9px dot (radius 4.5) unless `markersize` overrides it. */
export const markerStyle = (s: NormSeries, extra: Record<string, string | number>): string => {
    const size = s.markersize != null ? { width: s.markersize * 2, height: s.markersize * 2 } : {};
    // stroked shapes (x/plus/dash/star): no fill, the stylesheet draws the
    // lines from these two variables
    if (isStrokeMarker(s.marker)) {
        const st = markerStroke(s);
        return css({ ...extra, '--lm-mk-c': st.color, '--lm-mk-w': st.width + 'px', ...size });
    }
    const ring = s.bordercolor ? { borderColor: s.bordercolor, borderWidth: s.borderwidth } : {};
    return css({ ...extra, background: s.color, ...ring, ...size });
};

/**
 * The trendline of a series as a path in the 0..100 plot space. `pts` are
 * the data points in value space and `toXY` maps a value pair to the plot.
 */
export const trendPath = (s: NormSeries, pts: Array<{ x: number; y: number }>, toXY: (x: number, y: number) => [number, number], dim: string | false): View | false => {
    const t = s.trendline;
    const line = t ? fit(pts, t) : null;
    if (!t || !line) return false;
    return html`<path class="lm-chart-line lm-chart-trend" d="${polyPath(line.map(([x, y]) => toXY(x, y)))}"
        style="${css({ stroke: t.color || lineColor(s), 'stroke-width': t.width || 1.5 })}"
        data-dashed="${t.dashed === false ? false : 'dashed'}" data-dim="${dim}" />`;
};

/* ----- bar / stacked / line / combo (shared axis; HTML + CSS) ----- */
interface Scale {
    lo: number; hi: number; range: number; baseV: number; basePct: number;
    ticks: number[];
    /** value → 0..1 fraction up the axis (handles log). */
    frac: (v: number) => number;
    /** the axis is reversed (frac and ticks already carry it) */
    rev: boolean;
    /** true when ticks represent 0..100% shares */
    percent: boolean;
}

export const bars = (mFull: Model, ctx0: RenderCtx): View => {
    // zoom: slice the data to the active category window (bar/line only).
    // Either drag-select (zoom) or the navigator strip can drive the window.
    const rangeType = ['bar', 'stackedbar', 'line', 'stackedarea', 'streamgraph', 'histogram'].includes(mFull.type);
    const zoomable = ctx0.zoom() && rangeType; // drag-select on the plot
    const zr = (zoomable || (ctx0.navigator() && rangeType)) ? ctx0.zoomRange.value : null;
    const fullN = mFull.categories.length || (mFull.series[0] ? mFull.series[0].points.length : 0);
    const mz: Model = zr
        ? { ...mFull, categories: mFull.categories.slice(zr[0], zr[1] + 1), series: mFull.series.map((s) => ({ ...s, points: s.points.slice(zr[0], zr[1] + 1) })) }
        : mFull;
    // events report the index in the full data, not in the zoom window
    const ctx: RenderCtx = zr ? { ...ctx0, fire: (p, si, i) => ctx0.fire(p, si, zr[0] + i) } : ctx0;

    // population pyramid (`mirror`, horizontal only): series[0] grows
    // leftward — negate its values here and read ABSOLUTE numbers in every
    // tick/label/tooltip via the local fmt below (the usual recipe,
    // minus making the user supply negative data themselves)
    const mirror = mz.mirror && mz.horizontal && mz.series.length >= 2;
    const m: Model = mirror
        ? { ...mz, series: mz.series.map((s, si) => (si === 0
            ? { ...s, points: s.points.map((p) => (p.gap ? p : { ...p, value: -p.value })) } : s)) }
        : mz;
    const fmt = mirror ? (v: number): string => ctx.fmt(Math.abs(v)) : ctx.fmt;

    const stacked = m.type === 'stackedbar';
    // a series' labelcolor; 'auto' reads against the bar when the label sits
    // inside it (a stacked segment): white on a dark fill, near-black on a
    // light one. Outside a bar the chart's own label colour applies.
    const labelInk = (s: NormSeries, fill: string): string =>
        (s.labelcolor === 'auto' ? (stacked ? textOn(fill) : '') : s.labelcolor);
    // streamgraph = stacked area with a centred (silhouette) baseline
    const stream = m.type === 'streamgraph';
    const stackedArea = m.type === 'stackedarea' || stream;
    const percent = (stacked || stackedArea) && !stream && m.stackmode === 'percent';
    const n = m.categories.length || (m.series[0] ? m.series[0].points.length : 0);

    // Series are keyed by name; hidden ones drop out and the scale rescales
    const vis = m.series.filter((s) => !ctx.isHidden(s.name));
    const sIndex = (s: NormSeries): number => m.series.indexOf(s);

    // zoom drag handlers (operate on the .lm-chart-cols box)
    const fracOf = (e: MouseEvent): number => {
        const r = (e.currentTarget as Element).getBoundingClientRect();
        return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    };
    const startDrag = (e: MouseEvent): void => { ctx.zsel.value = { a: fracOf(e), b: fracOf(e) }; };
    const moveDrag = (e: MouseEvent): void => { if (ctx.zsel.value) ctx.zsel.value = { a: ctx.zsel.value.a, b: fracOf(e) }; };
    const endDrag = (): void => {
        const sel = ctx.zsel.value;
        ctx.zsel.value = null;
        if (!sel) return;
        const lo = Math.min(sel.a, sel.b);
        const hi = Math.max(sel.a, sel.b);
        if (hi - lo < 0.04) return; // ignore a click/tiny drag
        const curStart = zr ? zr[0] : 0;
        const viewN = (zr ? zr[1] : fullN - 1) - curStart + 1;
        const i0 = Math.max(0, Math.min(curStart + Math.floor(lo * viewN), fullN - 1));
        const i1 = Math.max(i0, Math.min(curStart + Math.ceil(hi * viewN) - 1, fullN - 1));
        if (i1 > i0) ctx.zoomRange.value = [i0, i1];
    };

    // Combo split: only bar series stack on stackedbar; line/area series overlay
    const barSeries = vis.filter((s) => s.type === 'bar');
    const lineSeries = vis.filter((s) => s.type !== 'bar');
    const anyRight = vis.some((s) => s.axis === 'right');
    const anyLeft = vis.some((s) => s.axis !== 'right');
    // pure line/area chart → a thin vertical crosshair instead of a column band
    const crosshair = lineSeries.length > 0 && barSeries.length === 0;
    // horizontal bars: only for pure bar/stacked (categories move to the y-axis)
    const horizontal = m.horizontal && lineSeries.length === 0;
    // the secondary (axis: 'right') series: vertical → the right axis;
    // horizontal → the TOP axis (x2axis). Horizontal stacks and pyramids
    // stay on one axis (a pyramid shares one centred at zero, and an
    // all-secondary stack draws the top axis alone).
    // two value axes (one scale each): vertical left + right, horizontal
    // bottom + top; one-sided secondary series (stacked too) use their own
    // side alone — the other axis is not drawn
    const hasRight = !horizontal && anyRight && anyLeft;
    const rightOnly = !horizontal && anyRight && !anyLeft;
    const topOnly = horizontal && !mirror && anyRight && !anyLeft;
    const dualH = horizontal && !stacked && !mirror && anyRight && anyLeft;
    const leftBars = barSeries.filter((s) => s.axis !== 'right');
    const rightBars = barSeries.filter((s) => s.axis === 'right');
    const dualStackedBars = stacked && hasRight && leftBars.length > 0 && rightBars.length > 0;
    // the right gutter is reserved only while its tick labels show (the scale stays)
    const rightGap = (hasRight || rightOnly) && m.y2labels;
    // reversed axes are physical: vertical → yreverse flips the values;
    // horizontal → the values are on x (xreverse), while yreverse flips the
    // category order in CSS. A reversed category x arrives as reversed data
    // (index.ts), a continuous x flips its positions here.
    const valueReverse = horizontal ? (topOnly ? m.x2reverse : m.xreverse) : (rightOnly ? m.y2reverse : m.yreverse);

    // continuous x (datetime/linear): line/area points sit at their x VALUE,
    // not evenly by index; ticks are smart date/number boundaries
    const continuousX = (m.xtype === 'datetime' || m.xtype === 'linear') && lineSeries.length > 0 && barSeries.length === 0;
    const xvals = continuousX
        ? Array.from({ length: n }, (_, i) => {
            const p = m.series[0] && m.series[0].points[i];
            return p && p.x !== i ? p.x : parseX(m.categories[i], m.xtype);
        })
        : [];
    const xFinite = xvals.filter((v) => Number.isFinite(v));
    const xmin = xFinite.length ? Math.min(...xFinite) : 0;
    const xmax = xFinite.length ? Math.max(...xFinite) : 1;
    const xspan = xmax - xmin || 1;

    // Columns + x-labels are evenly distributed (no percentage gap — that
    // breaks past ~25 columns); continuous x positions by value instead.
    // continuous x position (0..100), mirrored by xaxis.reverse
    const xAt = (v: number): number => {
        const p = ((v - xmin) / xspan) * 100;
        return m.xreverse ? 100 - p : p;
    };
    const colCenter = (i: number): number =>
        continuousX ? xAt(xvals[i]) : ((i + 0.5) / n) * 100;
    // the data of a reversed category x is reversed (index.ts): i → original
    const catFlip = m.xreverse && !horizontal && !continuousX;

    // continuous x has no evenly-spaced columns → per-marker tooltips, not shared
    const shared = m.tooltip && m.sharedtooltip && !continuousX;

    // Build a scale for a set of series (one per y-axis); fixedK aligns the
    // secondary axis to the primary's interval count so gridlines line up.
    // horizontal bars carry their value label past the bar end: with the
    // plot width known, the scale leaves room for it (widths in px)
    const valueFont = ((): { font: string; px: number } => {
        return fontSpec(m.fonts, 'values', ctx.fontMetrics.value || DEFAULT_FONT_METRICS, undefined, 0.7, true);
    })();
    const labelRoom = (sset: NormSeries[], lo: number, hi: number, rev: boolean, plotW: number): [number, number] => {
        let reqLo = Infinity;
        let reqHi = -Infinity;
        const base = Math.max(lo, Math.min(hi, 0));
        for (const s of sset) {
            if (!showLabels(s, m)) continue;
            for (const p of s.points) {
                if (p.gap || p.value === 0) continue;
                // the label + its 4px margin + 2px (at most 45% of the plot); on
                // the right it may also use the plot's 10px right padding, on
                // the left the category labels sit right against the plot
                const growsRight = (p.value >= base) !== rev;
                const tw = Math.ceil(measureTextWidth(fmt(p.value), valueFont.font, valueFont.px)) + 6;
                const lw = Math.min(plotW * 0.45, growsRight ? tw - 10 : tw);
                if (lw <= 0) continue;
                const up = (p.value - lo) / (hi - lo || 1);
                const pos = (rev ? 1 - up : up) * plotW;
                // the bound on the label's side moves out until the label fits
                const far = lo + ((p.value - lo) * plotW) / (plotW - lw);
                const near = hi - ((hi - p.value) * plotW) / (plotW - lw);
                if (growsRight && pos + lw > plotW) {
                    if (!rev) reqHi = Math.max(reqHi, far); else reqLo = Math.min(reqLo, near);
                } else if (!growsRight && pos - lw < 0) {
                    if (!rev) reqLo = Math.min(reqLo, near); else reqHi = Math.max(reqHi, far);
                }
            }
        }
        return [reqLo, reqHi];
    };

    // a short plot: ticks closer than their labels need are thinned, the
    // gridlines with them, to a pixel spacing (about
    // one per 72px up the value axis, 100px across a horizontal one)
    const tickFont = fontSpec(m.fonts, horizontal ? 'xlabels' : 'ylabels', ctx.fontMetrics.value || DEFAULT_FONT_METRICS);
    const crowded = (t: number[], len: number): boolean => {
        if (t.length < 3) return false;
        const gap = len / (t.length - 1);
        return horizontal
            ? gap < measureMaxWidth(t.map((v) => fmt(v)), tickFont.font, tickFont.px) + 4
            : gap < tickFont.px * 1.2;
    };
    type Ticks = { lo: number; hi: number; ticks: number[] };
    const thin = (sc: Ticks, len: number, remake: (maxSteps: number) => Ticks): Ticks =>
        (len > 0 && crowded(sc.ticks, len) ? remake(Math.max(1, Math.floor(len / (horizontal ? 100 : 72)))) : sc);

    // a value label sits above its bar or its point, and a stack's total
    // above the stack: with the plot height known, the scale keeps room for
    // it over the highest one, as it does past the longest horizontal bar
    const headroom = (sset: NormSeries[], lo: number, hi: number, len: number): number => {
        if (horizontal || !(len > 0) || !(hi > lo)) return hi;
        const above = stacked ? m.stacktotals && !percent : sset.some((s) => showLabels(s, m));
        const need = valueFont.px * 1.25 + 8;
        // (a plot a few labels tall keeps its scale: the room would cost it
        // most of its height — unless a header row sits right above the plot,
        // where the label would run into the figures)
        return above && len > need * (m.headerrow ? 2 : 3.5) ? lo + ((hi - lo) * len) / (len - need) : hi;
    };

    const buildScale = (sset: NormSeries[], useY: boolean, fixedK: number | null, rev: boolean, box: { w: number; h: number } | null = null): Scale => {
        const plotW = horizontal && box ? box.w : 0;
        const len = box ? (horizontal ? box.w : box.h) : 0;
        let dmin = 0;
        let dmax = 0;
        const setBars = stacked ? sset.filter((s) => s.type === 'bar') : [];
        const setStacked = stackedArea || setBars.length > 0;
        const setPercent = percent && setStacked;
        if (setPercent) { dmax = 100; }
        else if (setStacked) {
            const stackSrc = stackedArea ? sset : setBars;
            for (let i = 0; i < n; i++) {
                let pos = 0;
                let neg = 0;
                for (const s of stackSrc) {
                    const p = s.points[i];
                    const v = p && !p.gap ? p.value : 0;
                    if (v >= 0) pos += v; else neg += v;
                }
                dmax = Math.max(dmax, pos);
                dmin = Math.min(dmin, neg);
            }
            // unstacked line/area series sharing an axis with stacked bars
            // extend the scale on their own values instead of summing with bars
            if (!stackedArea) {
                for (const s of sset) {
                    if (s.type === 'bar') continue;
                    for (const p of s.points) {
                        if (p.gap) continue;
                        dmax = Math.max(dmax, p.value);
                        dmin = Math.min(dmin, p.value);
                    }
                }
            }
            // streamgraph: bands hang half above / half below the midline
            if (stream) { const half = (dmax - dmin) / 2; dmax = half; dmin = -half; }
        } else {
            dmin = Infinity;
            dmax = -Infinity;
            for (const s of sset) for (const p of s.points) {
                if (p.gap) continue;
                dmax = Math.max(dmax, p.value);
                dmin = Math.min(dmin, p.value);
            }
            if (!Number.isFinite(dmin)) { dmin = 0; dmax = 0; }
            // bars (and area fills) anchor at zero; a pure LINE set floats
            // on its data range instead (start-on-tick behaviour),
            // so a 30–60 series fills the plot with no dead band below it
            if (!(sset.length && sset.every((s) => s.type === 'line'))) {
                dmin = Math.min(dmin, 0);
                dmax = Math.max(dmax, 0);
            }
        }
        let lo: number;
        let hi: number;
        let ticks: number[];
        // logarithmic axis (positive data only; bars/lines, not stacked/percent)
        const useLog = m.ylog && !setPercent && !setStacked && dmax > 0;
        if (setPercent) {
            lo = 0; hi = 100;
            const k = fixedK || 4;
            ticks = Array.from({ length: k + 1 }, (_, i) => Math.round(((k - i) / k) * 100 * 1e9) / 1e9);
        } else if (useLog) {
            const loExp = Math.floor(Math.log10(dmin > 0 ? dmin : dmax / 100));
            const hiExp = Math.ceil(Math.log10(dmax));
            lo = Math.pow(10, loExp);
            hi = Math.pow(10, Math.max(hiExp, loExp + 1));
            ticks = [];
            for (let e = Math.log10(hi); e >= Math.log10(lo) - 1e-9; e--) ticks.push(Math.pow(10, e));
        } else if (useY && (m.ymin != null || m.ymax != null || m.ystep != null)) {
            const auto = niceScale(dmin, dmax);
            lo = m.ymin != null ? m.ymin : auto.lo;
            hi = m.ymax != null ? m.ymax : auto.hi;
            if (!(hi > lo)) hi = lo + 1;
            // a fixed tick distance walks up from the lower bound (at most 50 ticks)
            const step = m.ystep != null && (hi - lo) / m.ystep <= 50 ? m.ystep : (hi - lo) / 4;
            ticks = [];
            for (let v = lo; v <= hi + step * 1e-6; v += step) ticks.unshift(Math.round(v * 1e9) / 1e9);
        } else if (fixedK != null) {
            const sc = fixedScale(dmin, dmax, fixedK);
            lo = sc.lo; hi = sc.hi; ticks = sc.ticks;
        } else if (sset.length && sset.every((s) => s.type === 'line')) {
            // pure line set: a zero-free extent (niceScale would re-anchor
            // the axis at zero); ticks come back ascending → flip for the
            // top-down gridline rows
            const top = headroom(sset, dmin, dmax, len);
            const sc = thin(niceExtent(dmin, top, 4), len, (k) => niceExtent(dmin, top, 4, k));
            lo = sc.lo; hi = sc.hi; ticks = [...sc.ticks].reverse();
        } else {
            let a = dmin;
            let b = headroom(sset, dmin, dmax, len);
            if (horizontal && !stacked && plotW > 0) {
                const sc0 = niceScale(a, b);
                const [reqLo, reqHi] = labelRoom(sset, sc0.lo, sc0.hi, rev, plotW);
                if (reqLo < sc0.lo || reqHi > sc0.hi) { a = Math.min(a, reqLo); b = Math.max(b, reqHi); }
            }
            const sc = thin(niceScale(a, b), len, (k) => niceScale(a, b, 4, k));
            lo = sc.lo; hi = sc.hi; ticks = sc.ticks;
        }
        const range = hi - lo || 1;
        const baseV = useLog ? lo : Math.max(lo, Math.min(hi, 0));
        const logLo = useLog ? Math.log10(lo) : 0;
        const logSpan = useLog ? Math.log10(hi) - logLo || 1 : 1;
        const up = useLog
            ? (v: number): number => (Math.log10(Math.max(lo, Math.min(hi, v))) - logLo) / logSpan
            : (v: number): number => (v - lo) / range;
        // a reversed axis grows downwards: the fraction flips, the ticks too
        const frac = rev ? (v: number): number => 1 - up(v) : up;
        if (rev) ticks = [...ticks].reverse();
        return { lo, hi, range, baseV, basePct: frac(baseV) * 100, ticks, frac, rev, percent: setPercent };
    };

    const primarySet = dualH || (hasRight && !stackedArea) ? vis.filter((s) => s.axis !== 'right') : vis;
    const box = ctx.plotSize();
    const primary = buildScale(primarySet, true, null, valueReverse, box);
    const secondary = hasRight || dualH
        ? buildScale(vis.filter((s) => s.axis === 'right'), false, primary.ticks.length - 1, horizontal ? m.x2reverse : m.y2reverse)
        : null;
    const scaleOf = (s: NormSeries): Scale => (s.axis === 'right' && secondary ? secondary : primary);
    // a non-bar series on a percent-stacked axis plots its raw values on the
    // 0..100% scale (a % target line)
    const ticks = primary.ticks;
    const baseV = primary.baseV;

    const column = (i: number): View => {
        const cat = m.categories[i] != null ? m.categories[i] : '';

        const renderBars = (bars: NormSeries[]): Array<View | false> => {
            const colTot = bars.reduce((sum, s) => sum + (s.points[i] && !s.points[i].gap ? s.points[i].value : 0), 0);
            let accPos = 0; // running offsets for stacked segments (% of plot)
            let accNeg = 0;
            // stackreverse: the first series ends the stack (the DOM order is
            // free: the segments are absolutely placed)
            const order = stacked && m.stackreverse ? [...bars].reverse() : bars;
            return order.map((s) => {
                const pt = s.points[i];
                if (!pt || pt.gap) return false;
                const sc = scaleOf(s);
                // a point's own colour wins over its series' (one series, a colour per bar)
                const fill = pt.owncolor || s.color;
                const v = pt.value;
                let len: number;
                let bottom: number;
                if (percent) {
                    len = colTot > 0 ? (v / colTot) * 100 : 0;
                    bottom = accPos;
                    accPos += len;
                } else if (stacked) {
                    // built upwards from the unreversed baseline, flipped below
                    const base = sc.rev ? 100 - sc.basePct : sc.basePct;
                    len = (Math.abs(v) / sc.range) * 100;
                    if (v >= 0) { bottom = base + accPos; accPos += len; }
                    else { bottom = base - accNeg - len; accNeg += len; }
                } else {
                    // frac already carries the reversal: order the two ends
                    const cv = Math.max(sc.lo, Math.min(sc.hi, v));
                    const a = sc.frac(Math.min(cv, sc.baseV)) * 100;
                    const b = sc.frac(Math.max(cv, sc.baseV)) * 100;
                    bottom = Math.min(a, b);
                    len = Math.abs(b - a);
                }
                if (sc.rev && (percent || stacked)) bottom = 100 - bottom - len;

                const share = percent ? Math.round(len) : null;
                const tipName = cat ? cat + ' · ' + s.name : s.name;
                const tipValue = share != null ? fmt(v) + ' (' + share + '%)' : fmt(v);
                const labelText = pt.label || (share != null ? share + '%' : fmt(v));
                // a stacked label sits inside its segment: the segment must hold
                // it (measured when the plot size is known, else 9% of the axis)
                const fitsSegment = !box ? len >= 9
                    : horizontal ? (len / 100) * box.w >= measureTextWidth(labelText, valueFont.font, valueFont.px) + 4
                        : (len / 100) * box.h >= valueFont.px * 1.15;
                const showLabel = showLabels(s, m) && v !== 0 && (!stacked || fitsSegment);
                // bottom/height map to the value axis; horizontal swaps them to left/width
                const barStyle = horizontal
                    ? css({ left: bottom + '%', width: len + '%', background: fill, boxShadow: outline(s.bordercolor, s.borderwidth) })
                    : css({ bottom: bottom + '%', height: len + '%', background: fill, boxShadow: outline(s.bordercolor, s.borderwidth) });
                return html`<div class="lm-chart-bar" data-orient="${horizontal ? 'h' : false}"
                    style="${barStyle}"
                    data-neg="${(v < sc.baseV) !== sc.rev ? 'true' : false}"
                    data-dim="${ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false}"
                    onmousemove="${(e: MouseEvent) => {
                        if (!shared && s.intip) ctx.showTip(e, tipName, [{ name: s.name, value: tipValue, color: fill, border: s.bordercolor, raw: v, data: pt.data }]);
                    }}"
                    onmouseleave="${() => { if (!shared) ctx.hideTip(); }}"
                    onclick="${() => ctx.fire({ ...pt, color: fill }, sIndex(s), i)}">${
                    showLabel ? html`<span class="lm-chart-value"
                        style="${labelInk(s, fill) ? css({ color: labelInk(s, fill), textShadow: 'none' }) : false}">${labelText}</span>` : false
                }</div>`;
            });
        };

        // Stacked: all bars on one axis share one slot; when bars span both
        // vertical axes, each axis stacks in its own barslot so two scales
        // never sum together. Grouped/combo: one slot per bar series.
        const inner = dualStackedBars
            ? [leftBars, rightBars].map((grp) => html`<div class="lm-chart-barslot">${renderBars(grp)}</div>`)
            : stacked
                ? renderBars(barSeries)
                : barSeries.map((s) => html`<div class="lm-chart-barslot">${renderBars([s])[0]}</div>`);

        // stacktotals: the sum of the stack, written past its end (a 100%
        // stack has none: every total is 100)
        const stackTotal = ((): View | false => {
            if (!m.stacktotals || !stacked || percent || dualStackedBars) return false;
            const pts = barSeries.map((s) => s.points[i]).filter((p) => p && !p.gap);
            if (!pts.length) return false;
            const sc = scaleOf(barSeries[0]);
            const up = pts.reduce((sum, p) => sum + Math.max(0, p.value), 0);
            const at = sc.basePct + (sc.rev ? -1 : 1) * (up / sc.range) * 100;
            return html`<span class="lm-chart-stacktotal" data-orient="${horizontal ? 'h' : false}"
                style="${horizontal ? css({ left: at + '%' }) : css({ bottom: at + '%' })}">${((total: number): string => (m.totalformat ? String(m.totalformat(total)) : fmt(total)))(pts.reduce((sum, p) => sum + p.value, 0))}</span>`;
        })();

        const colTip = (e: MouseEvent): void => {
            ctx.hoverCol.value = i;
            ctx.showTip(e, cat || 'Series', vis.filter((s) => s.intip && s.points[i] && !s.points[i].gap).map((s) => ({
                name: s.name, value: fmt(s.points[i].value), color: (s.type === 'bar' && s.points[i].owncolor) || s.color,
                border: s.bordercolor, raw: s.points[i].value, data: s.points[i].data,
            })));
        };
        // (--lm-i: the column's place in the row, for the staggered entrance)
        return html`<div class="lm-chart-col" style="${css({ '--lm-i': i })}"
            onmousemove="${(e: MouseEvent) => { if (shared && !ctx.zsel.value) colTip(e); }}"
            ontouchstart="${(e: MouseEvent) => { if (shared) colTip(e); }}"
            ontouchmove="${(e: MouseEvent) => { if (shared) colTip(e); }}"
            onmouseleave="${() => { if (shared) ctx.hideTip(); }}">
            <div class="lm-chart-band" data-on="${ctx.hoverCol.value === i || ctx.kb.value === i ? 'true' : false}"
                data-kb="${ctx.kb.value === i ? 'true' : false}"
                data-line="${crosshair ? 'true' : false}"></div>
            <div class="lm-chart-stack" data-stacked="${stacked ? 'true' : false}"
                data-dual="${dualStackedBars ? 'true' : false}"
                data-orient="${horizontal ? 'h' : false}"
                data-mirror="${mirror ? 'true' : false}">${inner}${stackTotal}</div>
        </div>`;
    };

    // Line/area overlay: SVG paths (non-scaling stroke) + HTML markers. Each
    // series plots against its own axis; gaps (null points) break the line.
    const lineOverlay = ((): View | false => {
        if (lineSeries.length === 0) return false;
        // drawing order: a filled series is drawn whole (its fill, then its
        // stroke) in series order, so a later area covers an earlier one's
        // stroke as in Excel; unfilled lines go on top of every area
        const areas: View[] = [];
        const paths: View[] = [];
        const markers: View[] = [];

        // Stacked area: series accumulate; each band sits on the one below.
        if (stackedArea) {
            const sc = primary;
            const yOf = (val: number): number => (1 - sc.frac(val)) * 100;
            // the value a series draws at i: its point, or — bridging a gap
            // (connectgaps) — the straight line between its neighbours; null
            // breaks the series there and adds nothing to the stack
            const drawn = new Map<NormSeries, Array<number | null>>();
            for (const s of lineSeries) {
                const vals: Array<number | null> = [];
                for (let i = 0; i < n; i++) {
                    const p = s.points[i];
                    if (p && !p.gap) { vals.push(p.value); continue; }
                    if (!s.connectgaps) { vals.push(null); continue; }
                    let a = i - 1; while (a >= 0 && (!s.points[a] || s.points[a].gap)) a--;
                    let b = i + 1; while (b < n && (!s.points[b] || s.points[b].gap)) b++;
                    vals.push(a >= 0 && b < n ? s.points[a].value + ((s.points[b].value - s.points[a].value) * (i - a)) / (b - a) : null);
                }
                drawn.set(s, vals);
            }
            const valAt = (s: NormSeries, i: number): number | null => (drawn.get(s) as Array<number | null>)[i];
            const colTotal = (i: number): number => lineSeries.reduce((sum, sr) => sum + (valAt(sr, i) || 0), 0);
            // streamgraph: each column's stack starts at -total/2 (silhouette)
            const cum = Array.from({ length: n }, (_, i) => (stream ? -colTotal(i) / 2 : 0));
            for (const s of lineSeries) {
                const dim = ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false;
                const topPts: Array<[number, number]> = [];
                // the band splits into runs at the breaks (unbridged gaps)
                const runs: Array<{ top: Array<[number, number]>; bot: Array<[number, number]> }> = [];
                let run: { top: Array<[number, number]>; bot: Array<[number, number]> } | null = null;
                for (let i = 0; i < n; i++) {
                    const v = valAt(s, i);
                    const x = colCenter(i);
                    if (v == null) { topPts.push([x, yOf(cum[i])]); run = null; continue; }
                    const add = percent ? (v / (colTotal(i) || 1)) * 100 : v;
                    if (!run) { run = { top: [], bot: [] }; runs.push(run); }
                    run.bot.push([x, yOf(cum[i])]);
                    cum[i] += add;
                    run.top.push([x, yOf(cum[i])]);
                    topPts.push([x, yOf(cum[i])]);
                }
                // streams smooth both edges when the series asks for it
                const curved = stream && s.smooth;
                for (const r of runs) {
                    if (r.top.length < 2) continue;
                    const topD = curved ? smoothPath(r.top) : polyPath(r.top);
                    let areaD: string;
                    if (curved) {
                        areaD = topD + ' ' + smoothPath([...r.bot].reverse()).replace(/^M/, 'L') + ' Z';
                    } else {
                        areaD = topD;
                        for (let i = r.bot.length - 1; i >= 0; i--) areaD += ' L ' + r.bot[i][0].toFixed(2) + ',' + r.bot[i][1].toFixed(2);
                        areaD += ' Z';
                    }
                    areas.push(html`<path class="lm-chart-areafill" d="${areaD}" data-stacked="true"
                        style="${css({ fill: s.color, ...fillVar(s) })}" data-dim="${dim}" data-stream="${stream ? 'true' : false}" />`);
                    // streams read as soft ribbons: no top stroke, no markers
                    if (!stream) areas.push(html`<path class="lm-chart-line" d="${topD}"
                        style="${css({ stroke: lineColor(s) })}" data-dim="${dim}" />`);
                }
                if ((s.markers != null ? s.markers : m.markers) && !stream) {
                    for (let i = 0; i < n; i++) {
                        const p = s.points[i];
                        if (!p || p.gap) continue;
                        const [x, y] = topPts[i];
                        const cat = m.categories[i] != null ? m.categories[i] : '';
                        const tipName = cat ? cat + ' · ' + s.name : s.name;
                        markers.push(html`<span class="lm-chart-marker" data-shape="${s.marker || false}"
                            style="${markerStyle(s, { left: x.toFixed(2) + '%', top: y.toFixed(2) + '%' })}"
                            data-dim="${dim}" data-hot="${ctx.hoverCol.value === i ? 'true' : false}"
                            onmousemove="${(e: MouseEvent) => { if (!shared) ctx.showTip(e, tipName, [{ name: s.name, value: fmt(p.value), color: s.color, border: s.bordercolor, raw: p.value, data: p.data }]); }}"
                            onmouseleave="${() => { if (!shared) ctx.hideTip(); }}"
                            onclick="${() => ctx.fire({ ...p, color: s.color }, sIndex(s), i)}"></span>`);
                    }
                }
                // value labels: one per point on the band's top edge, with or
                // without markers (streams stay unlabelled: soft ribbons);
                // 100%-stacked shows the share like the stacked bars
                if (showLabels(s, m) && !stream) {
                    for (let i = 0; i < n; i++) {
                        const p = s.points[i];
                        if (!p || p.gap) continue;
                        const [x, y] = topPts[i];
                        const text = p.label || (percent ? Math.round((p.value / (colTotal(i) || 1)) * 100) + '%' : fmt(p.value));
                        markers.push(pointLabel(x, y, text, dim));
                    }
                }
            }
            return html`<div class="lm-chart-lineoverlay" data-interactive="${shared ? false : 'true'}">
                <svg class="lm-chart-linesvg" viewBox="0 0 100 100" preserveAspectRatio="none">${areas}${paths}</svg>
                ${markers}
            </div>`;
        }

        // line-end series labels, nudged apart when two lines end close
        const endLabels: Array<{ x: number; y: number; name: string; color: string; dim: string | false }> = [];

        for (const s of lineSeries) {
            const sc = scaleOf(s);
            const xy = (i: number, v: number): [number, number] =>
                [colCenter(i), (1 - sc.frac(v)) * 100];
            // split into segments on gaps
            const segs: Array<Array<[number, number]>> = [];
            let cur: Array<[number, number]> = [];
            for (let i = 0; i < n; i++) {
                const p = s.points[i];
                // a gap breaks the line, unless the series bridges its gaps
                if (!p || p.gap) { if (cur.length && !s.connectgaps) { segs.push(cur); cur = []; } continue; }
                cur.push(xy(i, p.value));
            }
            if (cur.length) segs.push(cur);
            const dim = ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false;
            const baseY = (1 - sc.frac(sc.baseV)) * 100;
            for (const seg of segs) {
                const d = s.step ? stepPath(seg, s.step === 'mid') : s.smooth ? smoothPath(seg) : polyPath(seg);
                if (s.type === 'area' && seg.length) {
                    const areaD = d + ' L ' + seg[seg.length - 1][0].toFixed(2) + ',' + baseY.toFixed(2) +
                        ' L ' + seg[0][0].toFixed(2) + ',' + baseY.toFixed(2) + ' Z';
                    areas.push(html`<path class="lm-chart-areafill" d="${areaD}"
                        style="${css({ fill: s.color, ...fillVar(s) })}" data-dim="${dim}" />`);
                }
                (s.type === 'area' ? areas : paths).push(html`<path class="lm-chart-line" d="${d}"
                    style="${strokeStyle(s)}" data-dim="${dim}"
                    data-dashed="${s.dashed || false}" />`);
            }
            // series-name label at the line's end (pure-line charts with
            // endlabels; the legend is suppressed for these in layout())
            if (crosshair && m.endlabels) {
                for (let i = n - 1; i >= 0; i--) {
                    const p = s.points[i];
                    if (!p || p.gap) continue;
                    const [ex, ey] = xy(i, p.value);
                    endLabels.push({ x: ex, y: ey, name: s.name, color: lineColor(s), dim });
                    break;
                }
            }
            if (s.markers != null ? s.markers : m.markers) {
                for (let i = 0; i < n; i++) {
                    const p = s.points[i];
                    if (!p || p.gap) continue;
                    const [x, y] = xy(i, p.value);
                    const cat = m.categories[i] != null ? m.categories[i] : '';
                    const tipName = cat ? cat + ' · ' + s.name : s.name;
                    // a point's own marker: its size, its fill (color) and its ring (bordercolor)
                    const own: Record<string, string | number> = {};
                    if (p.markersize != null) { own.width = p.markersize * 2; own.height = p.markersize * 2; }
                    if (p.owncolor) own.background = p.owncolor;
                    if (p.bordercolor) { own.borderColor = p.bordercolor; own.borderWidth = s.borderwidth > 1 ? s.borderwidth : 2; }
                    markers.push(html`<span class="lm-chart-marker" data-shape="${s.marker}"
                        style="${markerStyle(s, { left: x.toFixed(2) + '%', top: y.toFixed(2) + '%' }) + (Object.keys(own).length ? ';' + css(own) : '')}"
                        data-dim="${dim}"
                        data-hot="${ctx.hoverCol.value === i ? 'true' : false}"
                        onmousemove="${(e: MouseEvent) => {
                            if (!shared) ctx.showTip(e, tipName, [{ name: s.name, value: fmt(p.value), color: s.color, border: s.bordercolor, raw: p.value, data: p.data }]);
                        }}"
                        onmouseleave="${() => { if (!shared) ctx.hideTip(); }}"
                        onclick="${() => ctx.fire({ ...p, color: s.color }, sIndex(s), i)}"></span>`);
                }
            }
            // value labels: one above every point of every series, markers
            // or not (Excel's "show value"); the tooltip still covers hover
            if (showLabels(s, m)) {
                for (let i = 0; i < n; i++) {
                    const p = s.points[i];
                    if (!p || p.gap) continue;
                    const [x, y] = xy(i, p.value);
                    markers.push(pointLabel(x, y, p.label || fmt(p.value), dim));
                }
            }
        }
        // separate colliding end labels: sort by y and enforce a minimum
        // vertical spread so two lines ending together stay readable
        endLabels.sort((a, b) => a.y - b.y);
        for (let i = 1; i < endLabels.length; i++) {
            if (endLabels[i].y - endLabels[i - 1].y < 7) endLabels[i].y = endLabels[i - 1].y + 7;
        }
        for (const e of endLabels) {
            markers.push(html`<span class="lm-chart-line-endlabel" data-dim="${e.dim}"
                style="${css({ left: e.x.toFixed(2) + '%', top: Math.min(97, e.y).toFixed(2) + '%', color: e.color })}">${e.name}</span>`);
        }

        return html`<div class="lm-chart-lineoverlay" data-interactive="${shared ? false : 'true'}">
            <svg class="lm-chart-linesvg" viewBox="0 0 100 100" preserveAspectRatio="none">${areas}${paths}</svg>
            ${markers}
        </div>`;
    })();

    // trendlines: fitted on the category index (x = i), one path per series.
    // Horizontal bars swap the axes: the category runs down the rows (the
    // first at the top, or at the bottom with yreverse) and the value along
    // x on the series' value scale (primary, or the top axis for 'right')
    const rowCenter = (i: number): number => (m.yreverse ? 100 - ((i + 0.5) / n) * 100 : ((i + 0.5) / n) * 100);
    const trendOverlay = ((): View | false => {
        const trends = vis.filter((s) => s.trendline).map((s) => {
            const sc = scaleOf(s);
            // reversed x: fit in the data order and mirror the curve (a fit on
            // the reversed index would differ for log/power/moving averages)
            const ix = (i: number): number => (catFlip ? n - 1 - i : i);
            const pts = s.points.map((p, i) => ({ x: ix(i), y: p.value })).filter((_, i) => s.points[i] && !s.points[i].gap);
            const toXY = horizontal
                ? (x: number, y: number): [number, number] => [sc.frac(y) * 100, rowCenter(ix(x))]
                : (x: number, y: number): [number, number] => [colCenter(ix(x)), (1 - sc.frac(y)) * 100];
            return trendPath(s, pts, toXY, ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false);
        }).filter(Boolean);
        return trends.length
            ? html`<div class="lm-chart-lineoverlay">
                <svg class="lm-chart-linesvg" viewBox="0 0 100 100" preserveAspectRatio="none">${trends}</svg>
            </div>`
            : false;
    })();

    // category labels. Without a plot size: every k-th label past 18, and
    // auto-rotated past 8 categories. With it, measured against the column
    // width: flat while the widest fits; wrapped (2 lines)
    // when a column is wider than 80px; else angled 45°,
    // and only every k-th label when even angled ones would touch. An
    // explicit labelrotation keeps its angle (0: never rotated). A negative
    // angle slants the other way (start-anchored), still below the axis.
    const xSpec = fontSpec(m.fonts, 'xlabels', ctx.fontMetrics.value || DEFAULT_FONT_METRICS);
    const catNames = Array.from({ length: n }, (_, i) => (m.categories[i] != null ? String(m.categories[i]) : ''));
    // xaxis.labelmode forces the layout: 'horizontal' / 'staggered' / 'wrap'
    // stay flat, 'rotated' is 45° and 'vertical' 90°. An angled label is as
    // long as its room: the label area when given (xaxis.labelarea), 110px
    // with `truncate`, else whole up to 38% of the chart's height; past it,
    // an ellipsis. xaxis.labelstep shows every n-th label whatever fits.
    interface CatLayout { angle: number; step: number; wrap: false | 'two' | 'all'; stagger: boolean; loose: boolean; height: number; overhang: number; maxlen: number; }
    const catLayout = (w: number): CatLayout => {
        const maxChars = Math.max(0, ...m.categories.map((c) => String(c).length));
        // label sizes scale the layout estimates (defaults: 0.8em = 12.8px)
        const xK = fontPx(m.fonts, 'xlabels', 12.8) / 12.8;
        const sinOf = (a: number): number => Math.sin((Math.abs(a) * Math.PI) / 180);
        const mode = m.xlabelmode;
        const forced = mode === 'horizontal' || mode === 'staggered' || mode === 'wrap' ? 0
            : mode === 'rotated' ? 45 : mode === 'vertical' ? 90 : m.labelrotation;
        const flat = (fits: boolean, slot: number): CatLayout => ({
            angle: 0, step: m.xlabelstep || 1,
            wrap: mode === 'wrap' ? 'all' : mode === 'auto' && !fits && slot > 80 ? 'two' : false,
            stagger: mode === 'staggered',
            // a forced flat label is shown whole (it may run over its neighbours) unless truncated
            loose: (mode === 'horizontal' || mode === 'staggered') && !m.xtruncate,
            height: 0, overhang: 0, maxlen: 0,
        });
        if (!(w > 0) || !n || continuousX) {
            const angle = forced != null ? forced : (n > 8 ? 35 : 0);
            if (!angle) return { ...flat(true, 0), step: m.xlabelstep || Math.ceil(n / 18) || 1 };
            const estW = Math.min(maxChars * 7 * xK + 6, 130 * xK); // ~0.55em/char at the 0.8em label size
            return { angle, step: m.xlabelstep || Math.ceil(n / 18) || 1, wrap: false, stagger: false, loose: false, height: Math.ceil(estW * sinOf(angle)) + 12, overhang: 0, maxlen: 0 };
        }
        const slot = w / n;
        const widths = catNames.map((c) => measureTextWidth(c, xSpec.font, xSpec.px));
        const fits = Math.max(0, ...widths) <= slot - 4;
        const angle = forced != null ? forced : fits || slot > 80 ? 0 : 45;
        if (!angle) return flat(fits, slot);
        // angled labels sit a line apart along the axis: step past touching
        const lineH = xSpec.px * 1.25;
        const sin = sinOf(angle);
        const cos = Math.cos((angle * Math.PI) / 180);
        const step = m.xlabelstep || Math.max(1, Math.ceil((lineH + 4) / (slot * sin)));
        // how long an angled label may run: the label area when one is set;
        // 110px with `truncate`; else the label is shown whole, up to 38% of
        // the chart's height (110px at least) — past it, an ellipsis
        const cap = m.xlabelarea != null ? Math.max(24, ((m.height * m.xlabelarea) / 100 - 8 - lineH * cos) / sin)
            : m.xtruncate ? 110 * xK
                : Math.max(110 * xK, (m.height * 0.38 - lineH * cos) / sin);
        let longest = 0;
        let overhang = 0;
        for (let i = 0; i < n; i += step) {
            const len = Math.min(widths[i], cap);
            longest = Math.max(longest, len);
            // a down-left label reaches left of its column centre
            if (angle > 0) overhang = Math.max(overhang, Math.ceil(len * cos - (i + 0.5) * slot) + 4);
        }
        const height = Math.ceil(Math.min(longest + 6, cap) * sin + lineH * cos) + 8;
        return { angle, step, wrap: false, stagger: false, loose: false, height, overhang: Math.min(overhang, Math.floor(w * 0.4)), maxlen: Math.floor(cap) };
    };
    const cat = catLayout(box && !horizontal ? box.w : 0);
    const cats = Array.from({ length: n }, (_, i) =>
        html`<div class="lm-chart-cat"><span class="lm-chart-cat-label">${
            i % cat.step === 0 && m.categories[i] != null ? m.categories[i] : ''
        }</span></div>`);
    const angle = cat.angle;
    const rotate = angle !== 0;
    // xaxis.labelarea: the label row takes that share of the chart's height
    // (of the whole chart: container units, the chart being the container)
    const areaStyle = m.xlabelarea != null ? { '--lm-xarea': m.xlabelarea + 'cqh' } : {};
    const xaxisStyle = rotate
        ? css({ '--lm-cat-angle': -angle + 'deg', minHeight: m.xlabelarea != null ? undefined : cat.height, '--lm-cat-max': cat.maxlen ? cat.maxlen + 'px' : undefined, ...areaStyle })
        : m.xlabelarea != null ? css(areaStyle) : false;
    // horizontal bars: the category column fits the longest name, measured
    // (it is held at this width, the value rows are offset by it). A longer
    // name ends in an ellipsis, or wraps when every name fits in two lines
    // and each row has the height for two.
    const ySpec = fontSpec(m.fonts, 'ylabels', ctx.fontMetrics.value || DEFAULT_FONT_METRICS);
    const ycatsW = horizontal ? Math.min(150 * (ySpec.px / 12.8), Math.max(48, Math.ceil(measureMaxWidth(catNames, ySpec.font, ySpec.px)) + 14)) : 0;
    const ycatWrap = (h: number): boolean => {
        if (!horizontal || !(h > 0) || !n || h / n < ySpec.px * 2.4 + 4) return false;
        const room = ycatsW - 8;
        const width = (t: string): number => measureTextWidth(t, ySpec.font, ySpec.px);
        const lines = (c: string): number => {
            let count = 1;
            let line = '';
            for (const word of c.split(/\s+/).filter(Boolean)) {
                if (width(word) > room) return Infinity;
                const next = line ? line + ' ' + word : word;
                if (line && width(next) > room) { count++; line = word; } else line = next;
            }
            return count;
        };
        // as many lines as a row holds (two at least): a name that needs more ends in an ellipsis
        const fit = Math.max(2, Math.floor((h / n - 4) / (ySpec.px * 1.2)));
        return catNames.some((c) => width(c) > room) && catNames.every((c) => lines(c) <= fit);
    };
    const headFontOf = (): { font: string; px: number } => fontSpec(m.fonts, 'headerrow', ctx.fontMetrics.value || DEFAULT_FONT_METRICS, undefined, 0.8, true);
    // the tick count, the value-label room and the category layout depend
    // on the plot size: re-render when one of them changes
    ctx.fit((w, h) => {
        const sz = w > 0 ? { w, h } : null;
        const c = horizontal || !m.xlabels ? null : catLayout(sz ? w : 0);
        // (stacked labels show when their segment holds them: the plot's size in label steps)
        return buildScale(primarySet, true, null, valueReverse, sz).ticks.join()
            + (stacked && sz ? '|' + Math.round((horizontal ? w : h) / 12) : '')
            + (c ? '|' + [c.angle, c.step, c.wrap, c.height, c.overhang, c.maxlen].join() : '')
            + (m.headerrow && !horizontal && sz && n ? '|' + (measureMaxWidth(m.headerrow.values, headFontOf().font, headFontOf().px) > w / n - 2) : '') + (horizontal && m.ylabels ? '|' + ycatWrap(h) : '');
    });

    // continuous x-axis: smart ticks placed by value, + vertical gridlines + labels
    const xfmtFn = ctx.xformat();
    const xTicks = continuousX
        ? (m.xtype === 'datetime' ? timeTicks(xmin, xmax) : niceExtent(xmin, xmax).ticks.map((v) => ({ v, label: fmt(v) })))
            .filter((tk) => tk.v >= xmin - 1e-6 && tk.v <= xmax + 1e-6)
            .map((tk) => ({ pos: xAt(tk.v), label: typeof xfmtFn === 'function' ? String(xfmtFn(tk.v)) : tk.label }))
        : [];
    // always rendered: gridlines: false hides it in CSS, where xaxis.grid.show can override
    const xGrid = continuousX
        ? html`<div class="lm-chart-xgrid" data-off="${m.gridlines ? false : 'true'}">${xTicks.map(
            (tk) => html`<div class="lm-chart-vline" style="${css({ left: tk.pos.toFixed(2) + '%' })}"></div>`)}</div>`
        : false;
    const xTimeAxis = continuousX
        ? html`<div class="lm-chart-xtime">${xTicks.map(
            (tk) => html`<div class="lm-chart-xtick" style="${css({ left: tk.pos.toFixed(2) + '%' })}"><span>${tk.label}</span></div>`)}</div>`
        : false;

    // The plot box holds ONLY the grid + bars (so they share one coordinate
    // space and bottom:0% lands exactly on the zero line). Category labels
    // live in a separate aligned row below; optional axis titles frame it.
    // reference lines & bands, positioned via the relevant axis scale
    const axScale = (axis?: string): Scale => (axis === 'right' && secondary ? secondary : primary);
    const valuePos = (v: number, sc: Scale): number => {
        const p = horizontal ? sc.frac(v) * 100 : (1 - sc.frac(v)) * 100;
        return Math.round(p * 1000) / 1000;
    };
    // x-axis reference position: continuous value, or a category index
    // (a category index is in the data order, so a reversed x maps it)
    const xPos = (v: number): number => continuousX
        ? Math.round(xAt(v) * 10) / 10
        : colCenter(Math.max(0, Math.min(n - 1, catFlip ? n - 1 - v : v)));
    const bandViews: View[] = (m.plotbands || []).filter((b) => b && b.from != null && b.to != null).map((b) => {
        const isX = b.axis === 'x';
        const sc = axScale(b.axis);
        const a = isX ? xPos(b.from) : valuePos(b.from, sc);
        const c = isX ? xPos(b.to) : valuePos(b.to, sc);
        const start = Math.min(a, c);
        const size = Math.abs(c - a);
        const vert = isX || horizontal; // a vertical strip (width-based)
        const bg = b.color || 'rgba(99,110,130,0.1)';
        const style = vert ? css({ left: start + '%', width: size + '%', background: bg }) : css({ top: start + '%', height: size + '%', background: bg });
        return html`<div class="lm-chart-plotband" data-orient="${vert ? 'h' : false}" style="${style}">${
            b.label ? html`<span class="lm-chart-plotband-label">${b.label}</span>` : false
        }</div>`;
    });
    const lineViews: View[] = (m.plotlines || []).filter((l) => l && l.value != null).map((l) => {
        const isX = l.axis === 'x';
        const p = isX ? xPos(l.value) : valuePos(l.value, axScale(l.axis));
        const stroke = (l.width || 1) + 'px ' + (l.dashed === 'dotted' ? 'dotted' : l.dashed ? 'dashed' : 'solid') + ' ' + (l.color || '#7a828d');
        const vert = isX || horizontal; // a vertical line
        const style = vert ? css({ left: p + '%', borderLeft: stroke }) : css({ top: p + '%', borderTop: stroke });
        return html`<div class="lm-chart-plotline" data-orient="${vert ? 'h' : false}" style="${style}">${
            l.label ? html`<span class="lm-chart-plotline-label" data-align="${l.labelalign === 'end' ? 'end' : false}" style="${css({ color: l.color || '#7a828d' })}">${l.label}</span>` : false
        }</div>`;
    });
    const refBands = bandViews.length ? html`<div class="lm-chart-refs lm-chart-refbands">${bandViews}</div>` : false;
    const refLines = lineViews.length ? html`<div class="lm-chart-refs lm-chart-reflines">${lineViews}</div>` : false;
    // annotations: text callouts pinned to a data point (x = index/value, y = value)
    const annoViews: View[] = (m.annotations || []).filter((a) => a && a.x != null && a.y != null && a.text != null).map((a) => {
        const col = a.color || '#3f444c';
        return html`<div class="lm-chart-anno" style="${css({ left: xPos(a.x) + '%', top: valuePos(a.y, primary) + '%' })}">
            <span class="lm-chart-anno-dot" style="${css({ background: col })}"></span>
            <span class="lm-chart-anno-text" style="${css({ borderColor: col })}">${a.text}</span>
        </div>`;
    });
    const refAnno = annoViews.length ? html`<div class="lm-chart-refs lm-chart-annos">${annoViews}</div>` : false;

    // ---- keyboard navigation: arrow keys roam columns, Enter activates ----
    // Scoped to discrete columns (not the continuous-x line plot).
    const kbEnabled = !continuousX && n > 0;
    const kbActive = (): number | null => (ctx.kb.value != null && ctx.kb.value < n ? ctx.kb.value : null);
    const kbKey = (e: KeyboardEvent): void => {
        if (!kbEnabled) return;
        const cur = ctx.kb.value;
        let next = cur;
        switch (e.key) {
            case 'ArrowRight': case 'ArrowUp': next = cur == null ? 0 : Math.min(n - 1, cur + 1); break;
            case 'ArrowLeft': case 'ArrowDown': next = cur == null ? n - 1 : Math.max(0, cur - 1); break;
            case 'Home': next = 0; break;
            case 'End': next = n - 1; break;
            case 'Enter': case ' ': {
                const i = kbActive();
                if (i != null) { const s = vis[0]; if (s && s.points[i] && !s.points[i].gap) ctx.fire({ ...s.points[i], color: s.color }, sIndex(s), i); }
                e.preventDefault();
                return;
            }
            case 'Escape': ctx.kb.value = null; return;
            default: return;
        }
        e.preventDefault();
        ctx.kb.value = next;
    };
    // an inline tooltip anchored to the active column (state-driven, survives rebuilds)
    const kbView = ((): View | false => {
        const i = kbActive();
        if (i == null) return false;
        const cat = m.categories[i] != null ? m.categories[i] : '#' + i;
        const rows = vis.filter((s) => s.points[i] && !s.points[i].gap);
        return html`<div class="lm-chart-kbtip" style="${css({ left: colCenter(i) + '%' })}">
            <div class="lm-chart-kbtip-title">${cat}</div>
            ${rows.map((s) => html`<div class="lm-chart-tip-row">
                <span class="lm-chart-tip-swatch" style="${css({ background: s.color })}"></span>
                ${rows.length > 1 ? html`<span class="lm-chart-tip-name">${s.name}</span>` : false}
                <span class="lm-chart-tip-value">${fmt(s.points[i].value)}</span>
            </div>`)}
        </div>`;
    })();
    const kbLabel = ((): string => {
        const i = kbActive();
        if (i == null) return n ? 'Chart, ' + n + ' points. Use arrow keys to explore.' : '';
        const cat = m.categories[i] != null ? m.categories[i] : '#' + i;
        const vals = vis.filter((s) => s.points[i] && !s.points[i].gap).map((s) => s.name + ' ' + fmt(s.points[i].value)).join(', ');
        return cat + ': ' + vals + '. Point ' + (i + 1) + ' of ' + n + '.';
    })();

    // ---- navigator: an overview sparkline with a draggable x-window ----
    // Operates on the FULL series; the window drives the same zoomRange as
    // drag-select. Only for the discrete-column cartesian types.
    const navView = ((): View | false => {
        if (!ctx.navigator() || continuousX || fullN < 2) return false;
        const fvis = mFull.series.filter((s) => !ctx.isHidden(s.name));
        let lo = Infinity; let hi = -Infinity;
        for (const s of fvis) for (const p of s.points) if (p && !p.gap) { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }
        if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
        if (hi <= lo) hi = lo + 1;
        const xf = (i: number): number => (i / (fullN - 1)) * 100;
        const yf = (v: number): number => 100 - ((v - lo) / (hi - lo)) * 92 - 4; // 4% padding
        const spark = fvis.map((s) => {
            const pts: string[] = [];
            for (let i = 0; i < fullN; i++) { const p = s.points[i]; if (p && !p.gap) pts.push(xf(i).toFixed(1) + ',' + yf(p.value).toFixed(1)); }
            return html`<polyline class="lm-chart-nav-line" points="${pts.join(' ')}" style="${css({ stroke: s.color })}" />`;
        });
        const a0 = zr ? zr[0] : 0;
        const b0 = zr ? zr[1] : fullN - 1;
        const winL = (a0 / fullN) * 100;
        const winR = ((b0 + 1) / fullN) * 100;
        const fracOf = (e: MouseEvent): number => {
            const strip = (e.currentTarget as Element).closest('.lm-chart-nav-inner');
            if (!strip) return 0;
            const r = strip.getBoundingClientRect();
            return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        };
        const grab = (mode: 'l' | 'r' | 'm') => (e: MouseEvent): void => {
            e.preventDefault(); e.stopPropagation();
            ctx.navDrag.value = { mode, a: a0, b: b0, f0: fracOf(e) };
        };
        const move = (e: MouseEvent): void => {
            const d = ctx.navDrag.value;
            if (!d) return;
            const idx = Math.round(fracOf(e) * fullN);
            let a = d.a; let b = d.b;
            if (d.mode === 'l') { a = Math.max(0, Math.min(idx, d.b)); }
            else if (d.mode === 'r') { b = Math.max(d.a, Math.min(idx - 1, fullN - 1)); }
            else {
                const delta = idx - Math.round(d.f0 * fullN);
                a = d.a + delta; b = d.b + delta;
                if (a < 0) { b -= a; a = 0; }
                if (b > fullN - 1) { a -= b - (fullN - 1); b = fullN - 1; }
                a = Math.max(0, a); b = Math.min(fullN - 1, b);
            }
            if (b < a) return;
            ctx.zoomRange.value = (a === 0 && b === fullN - 1) ? null : [a, b];
        };
        const release = (): void => { if (ctx.navDrag.value) ctx.navDrag.value = null; };
        return html`<div class="lm-chart-nav">
            <div class="lm-chart-nav-inner" data-right="${rightGap ? 'true' : false}"
                onmousemove="${move}" onmouseup="${release}" onmouseleave="${release}">
                <svg class="lm-chart-nav-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${spark}</svg>
                <div class="lm-chart-nav-mask" style="${css({ left: 0, width: winL + '%' })}"></div>
                <div class="lm-chart-nav-mask" style="${css({ left: winR + '%', right: 0 })}"></div>
                <div class="lm-chart-nav-win" style="${css({ left: winL + '%', width: (winR - winL) + '%' })}"
                    onmousedown="${grab('m')}">
                    <span class="lm-chart-nav-handle" data-edge="l" onmousedown="${grab('l')}"></span>
                    <span class="lm-chart-nav-handle" data-edge="r" onmousedown="${grab('r')}"></span>
                </div>
            </div>
        </div>`;
    })();

    // secondary (right) axis tick labels, aligned to the primary gridlines
    // (all series on the right: the one scale is drawn there instead)
    const rightScale = rightOnly ? primary : secondary;
    const rightAxis = rightScale && rightGap
        ? html`<div class="lm-chart-grid-right">${rightScale.ticks.map(
            (t) => html`<div class="lm-chart-gridline-r"><span class="lm-chart-tick-r">${rightScale.percent ? Math.round(t) + '%' : fmt(t)}</span></div>`,
        )}</div>`
        : false;

    // headerrow: a figure per category, above its column (beside its row
    // when horizontal); the zoom window shifts the index like the columns
    const head = m.headerrow && !continuousX ? m.headerrow : null;
    const headAt = (i: number): string => (head && head.values[(zr ? zr[0] : 0) + i]) || '';

    // columns narrower than their figure: the figures are written upright
    // (bottom to top), all of them, rather than cut
    const headFont = fontSpec(m.fonts, 'headerrow', ctx.fontMetrics.value || DEFAULT_FONT_METRICS, undefined, 0.8, true);
    const headUpright = !!head && !horizontal && !!box && n > 0
        && measureMaxWidth(Array.from({ length: n }, (_, i) => headAt(i)), headFont.font, headFont.px) > box.w / n - 2;

    // ---- horizontal orientation: categories on the y-axis, values on x ----
    if (horizontal) {
        const vticks = [...ticks].reverse(); // lo → hi, left to right
        // value tick row of one scale (lo → hi, left to right); the top one
        // is the x2axis (the axis: 'right' series)
        // a last tick wider than the room right of the plot ("100%") ends at the chart's edge instead of leaving it
        const xvalSpec = fontSpec(m.fonts, 'xlabels', ctx.fontMetrics.value || DEFAULT_FONT_METRICS);
        const valueRow = (sc: Scale, top: boolean): View => html`<div class="lm-chart-xvalues"
            data-top="${top ? 'true' : false}">${[...sc.ticks].reverse().map((t, i, all) => {
            const text = m.xtickformat ? String(m.xtickformat(t)) : sc.percent ? Math.round(t) + '%' : fmt(t);
            const wide = i === all.length - 1 && measureTextWidth(text, xvalSpec.font, xvalSpec.px) / 2 > 10;
            // no category column left of the plot: the first tick starts at the chart's edge
            return html`<div class="lm-chart-xval" data-end="${wide ? 'true' : false}" data-start="${i === 0 && !m.ylabels ? 'true' : false}"><span>${text}</span></div>`;
        })}</div>`;
        // an axis with no visible series is not drawn
        const topScale = topOnly ? primary : dualH ? secondary : null;
        const showBottom = !topOnly;
        // a y-axis title takes a pinned width beside the categories, and the
        // value rows are offset by it too, so each tick stays on its gridline
        const ytitleW = m.ytitle ? Math.ceil(fontSpec(m.fonts, 'ytitle', ctx.fontMetrics.value || DEFAULT_FONT_METRICS).px * 1.4) + 2 : 0;
        // yaxis.labelarea: the category column takes that share of the width (its names wrap)
        // (no category names: the bars keep, on the left, the room they have on the right — the plot stays centred)
        // (the same when every name is empty — one unnamed bar: an empty column would push the plot off centre)
        const namedCats = m.ylabels && m.categories.some((c) => c != null && String(c).trim() !== '');
        const ycatsSize = !namedCats ? 'var(--lm-chart-pad-r)' : m.ylabelarea != null ? m.ylabelarea + 'cqw' : ycatsW + 'px';
        const headSpec = fontSpec(m.fonts, 'headerrow', ctx.fontMetrics.value || DEFAULT_FONT_METRICS, undefined, 0.8, true);
        const headW = head ? Math.ceil(measureMaxWidth([...Array.from({ length: n }, (_, i) => headAt(i)), head.title], headSpec.font, headSpec.px)) + 18 : 0;
        return html`<div class="lm-chart-plotblock" data-orient="h"
            style="${css({ '--lm-ycats-w': ycatsSize, '--lm-ytitle-w': ytitleW ? ytitleW + 'px' : undefined, '--lm-headcol-w': head ? headW + 'px' : undefined })}">
            ${topScale && m.x2title ? html`<div class="lm-chart-xtitle lm-chart-xtitle-h lm-chart-x2title">${m.x2title}</div>` : false}
            ${topScale && m.x2labels ? valueRow(topScale, true) : false}
            <div class="lm-chart-harea">
                ${m.ytitle ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
                ${namedCats ? html`<div class="lm-chart-ycats" data-reverse="${m.yreverse ? 'true' : false}"
                    data-wrap="${m.ylabelarea != null || (box && ycatWrap(box.h)) ? 'true' : false}">${Array.from({ length: n }, (_, i) =>
                    html`<div class="lm-chart-ycat">${m.categories[i] != null ? m.categories[i] : ''}</div>`)}</div>` : html`<div class="lm-chart-ycats-gap"></div>`}
                <div class="lm-chart-plot" data-orient="h">
                    <div class="lm-chart-grid" data-orient="h" data-off="${m.gridlines ? false : 'true'}">${vticks.map(
                        (t) => html`<div class="lm-chart-gridline" data-zero="${Math.abs(t - baseV) < 1e-9 ? 'true' : false}"></div>`,
                    )}</div>
                    ${refBands}
                    <div class="lm-chart-cols" data-orient="h" data-reverse="${m.yreverse ? 'true' : false}">${
                        Array.from({ length: n }, (_, i) => column(i))
                    }${trendOverlay}</div>
                    ${refLines}
                </div>
                ${head ? html`<div class="lm-chart-headcol" data-reverse="${m.yreverse ? 'true' : false}">${Array.from({ length: n }, (_, i) =>
                    html`<div class="lm-chart-headcell">${headAt(i)}</div>`)}${
                    head.title ? html`<div class="lm-chart-headcol-title">${head.title}</div>` : false}</div>` : false}
            </div>
            ${showBottom && m.xlabels ? valueRow(primary, false) : head && head.title ? html`<div class="lm-chart-xvalues"></div>` : false}
            ${showBottom && m.xtitle ? html`<div class="lm-chart-xtitle lm-chart-xtitle-h">${m.xtitle}</div>` : false}
        </div>`;
    }

    // the value-axis gutters fit the longest tick on each side
    // (no left axis when every series is on the right: its gutter collapses)
    const leftLabels = m.ylabels && !rightOnly;
    const tickText = (sc: Scale) => (t: number): string => (m.ytickformat ? String(m.ytickformat(t)) : sc.percent ? Math.round(t) + '%' : fmt(t));
    const gutters = gutterVars(m, ctx, leftLabels, leftLabels ? ticks.map(tickText(primary)) : [],
        !!(rightScale && rightGap), rightScale && rightGap ? rightScale.ticks.map(tickText(rightScale)) : [],
        m.xlabels && !continuousX ? cat.overhang : 0);
    return html`<div class="lm-chart-plotblock" style="${gutters.style}">
        <div class="lm-chart-area">
            ${m.ytitle && !rightOnly ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
            <div class="lm-chart-plotcol">
                ${head ? html`<div class="lm-chart-headrow" data-right="${rightGap ? 'true' : false}" data-upright="${headUpright ? 'true' : false}">
                    ${head.title ? html`<div class="lm-chart-headrow-title">${head.title}</div>` : false}
                    <div class="lm-chart-headrow-cells">${Array.from({ length: n }, (_, i) => html`<div class="lm-chart-headcell">${headAt(i)}</div>`)}</div>
                </div>` : false}
                <div class="lm-chart-plot" data-right="${rightGap ? 'true' : false}">
                    <div class="lm-chart-grid" data-off="${m.gridlines ? false : 'true'}"
                        style="${rightGap ? css({ right: gutters.right }) : false}">${ticks.map(
                        (t) => html`<div class="lm-chart-gridline"
                            data-zero="${Math.abs(t - baseV) < 1e-9 ? 'true' : false}">${
                            leftLabels ? html`<span class="lm-chart-tick">${tickText(primary)(t)}</span>` : false
                        }</div>`,
                    )}</div>
                    ${refBands}${xGrid}
                    <div class="lm-chart-cols" data-zoom="${zoomable ? 'true' : false}" data-continuous="${continuousX ? 'true' : false}"
                        data-overlay="${lineOverlay ? 'true' : false}"
                        tabindex="${kbEnabled ? '0' : false}" role="${kbEnabled ? 'application' : false}"
                        aria-label="${kbEnabled ? kbLabel : false}"
                        onkeydown="${kbKey}"
                        onblur="${() => { if (ctx.kb.value != null) ctx.kb.value = null; }}"
                        onmousedown="${(e: MouseEvent) => { if (zoomable) startDrag(e); }}"
                        onmousemove="${(e: MouseEvent) => { if (ctx.zsel.value) moveDrag(e); }}"
                        onmouseup="${() => { if (zoomable) endDrag(); }}"
                        onmouseleave="${() => { if (ctx.zsel.value) ctx.zsel.value = null; }}">${
                        continuousX ? false : Array.from({ length: n }, (_, i) => column(i))
                    }${lineOverlay}${trendOverlay}${kbView}${
                        ctx.zsel.value ? html`<div class="lm-chart-zoomsel" style="${css({ left: Math.min(ctx.zsel.value.a, ctx.zsel.value.b) * 100 + '%', width: Math.abs(ctx.zsel.value.b - ctx.zsel.value.a) * 100 + '%' })}"></div>` : false
                    }</div>
                    ${refLines}${refAnno}
                    ${zr ? html`<button type="button" class="lm-chart-zoomreset" title="Reset zoom" onclick="${() => { ctx.zoomRange.value = null; }}">⤢</button>` : false}
                    ${rightAxis}
                </div>
                ${!m.xlabels ? false : continuousX ? xTimeAxis : html`<div class="lm-chart-xaxis" data-rotate="${rotate ? 'true' : false}"
                    data-anchor="${angle < 0 ? 'start' : false}" data-wrap="${cat.wrap === 'all' ? 'all' : cat.wrap ? 'true' : false}"
                    data-stagger="${cat.stagger ? 'true' : false}" data-loose="${cat.loose ? 'true' : false}"
                    data-vertical="${Math.abs(angle) === 90 ? 'true' : false}"
                    data-area="${m.xlabelarea != null ? 'true' : false}" style="${xaxisStyle}">${cats}</div>`}
                ${navView}
            </div>
            ${m.y2title && (hasRight || rightOnly) ? html`<div class="lm-chart-ytitle lm-chart-y2title"><span>${m.y2title}</span></div>` : false}
        </div>
        ${m.xtitle ? html`<div class="lm-chart-xtitle">${m.xtitle}</div>` : false}
    </div>`;
};


/* ----- waterfall (floating bars, running total) ----- */
export const waterfallChart = (m: Model, ctx: RenderCtx): View => {
    const ser = m.series[0];
    const pts = ser ? ser.points : [];
    const n = m.categories.length || pts.length;
    let cum = 0;
    // a total point (series `totals`) is drawn from zero to its own value —
    // the total, as in Excel (null: the running sum so far) — and the
    // running sum continues from it
    const steps = Array.from({ length: n }, (_, i) => {
        const p = pts[i];
        const total = !!ser && ser.totals.includes(i);
        const name = m.categories[i] != null ? m.categories[i] : (p ? p.name : '');
        if (total) {
            if (p && !p.gap) cum = p.value;
            return { base: 0, top: cum, delta: cum, total, name, p };
        }
        const delta = p && !p.gap ? p.value : 0;
        const base = cum;
        cum += delta;
        return { base, top: cum, delta, total, name, p };
    });
    let lo = 0;
    let hi = 0;
    for (const s of steps) { lo = Math.min(lo, s.base, s.top); hi = Math.max(hi, s.base, s.top); }
    const sc = niceScale(lo, hi);
    const range = sc.hi - sc.lo || 1;
    const frac = (v: number): number => (v - sc.lo) / range;
    // the look of a bar: its kind (positive / negative / total — colour,
    // outline, width), a kind's missing fields falling back to the series'
    // own, an unset colour to the up / down / total token; the point's own
    // colour and outline win
    type Step = { delta: number; total: boolean; p?: NormPoint };
    const kindOf = (s: Step): { kind: NormKind; token: string } => !ser
        ? { kind: { name: '', color: '', bordercolor: '', borderwidth: null }, token: 'var(--lm-chart-up)' }
        : s.total ? { kind: ser.total, token: 'var(--lm-chart-total)' }
            : s.delta >= 0 ? { kind: ser.positive, token: 'var(--lm-chart-up)' } : { kind: ser.negative, token: 'var(--lm-chart-down)' };
    const colorOf = (s: Step): string => (s.p && s.p.owncolor) || kindOf(s).kind.color || kindOf(s).token;
    const borderOf = (s: Step): string => (s.p && s.p.bordercolor) || kindOf(s).kind.bordercolor || (ser ? ser.bordercolor : '');
    const widthOf = (s: Step): number => { const w = kindOf(s).kind.borderwidth; return w != null ? w : (ser ? ser.borderwidth : 1); };
    // xaxis.reverse: the running total keeps the data order, only the
    // drawing runs right to left
    const shown = m.xreverse ? [...steps].reverse() : steps;
    const cols = shown.map((s) => {
        const a = frac(Math.min(s.base, s.top)) * 100;
        const b = frac(Math.max(s.base, s.top)) * 100;
        const color = colorOf(s);
        const bc = borderOf(s);
        // a total reads as its value, a step as a signed delta
        const text = s.total ? ctx.fmt(s.top) : (s.delta >= 0 ? '+' : '') + ctx.fmt(s.delta);
        return html`<div class="lm-chart-col">
            <div class="lm-chart-stack">
                <div class="lm-chart-barslot"><div class="lm-chart-bar" data-total="${s.total ? 'true' : false}"
                    style="${css({ bottom: a.toFixed(2) + '%', height: (b - a).toFixed(2) + '%', background: color, boxShadow: outline(bc, widthOf(s)) })}"
                    onmousemove="${(e: MouseEvent) => ctx.showTip(e, s.name || '', [{ name: '', value: text, color, border: bc }])}"
                    onmouseleave="${ctx.hideTip}">${
                    m.labels ? html`<span class="lm-chart-value">${text}</span>` : false
                }</div></div>
            </div>
        </div>`;
    });
    // connectors: a dashed line from each bar's end level
    // across to the next bar (the running-total handoff)
    const links = steps.slice(0, -1).map((s, i) => html`<div class="lm-chart-wf-link"
        style="${css({
            top: (100 - frac(s.top) * 100).toFixed(2) + '%',
            left: ((((m.xreverse ? n - 2 - i : i) + 0.74) / n) * 100).toFixed(2) + '%',
            width: ((0.52 / n) * 100).toFixed(2) + '%',
        })}"></div>`);
    return html`<div class="lm-chart-plotblock" style="${gutterVars(m, ctx, m.ylabels, m.ylabels ? sc.ticks.map((t) => ctx.fmt(t)) : []).style}">
        <div class="lm-chart-area">
            ${m.ytitle ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
            <div class="lm-chart-plotcol">
                <div class="lm-chart-plot">
                    <div class="lm-chart-grid" data-off="${m.gridlines ? false : 'true'}">${sc.ticks.map(
                        (t) => html`<div class="lm-chart-gridline" data-zero="${Math.abs(t) < 1e-9 ? 'true' : false}">${
                            m.ylabels ? html`<span class="lm-chart-tick">${ctx.fmt(t)}</span>` : false}</div>`,
                    )}</div>
                    <div class="lm-chart-cols">${cols}</div>
                    <div class="lm-chart-refs">${links}</div>
                </div>
                ${m.xlabels ? html`<div class="lm-chart-xaxis">${shown.map((s) =>
                    html`<div class="lm-chart-cat"><span class="lm-chart-cat-label">${s.name || ''}</span></div>`)}</div>` : false}
            </div>
        </div>
        ${m.xtitle ? html`<div class="lm-chart-xtitle">${m.xtitle}</div>` : false}
    </div>`;
};

/* ----- shared cartesian frame (grid + per-category marks + x-axis) ----- */
const cartesianFrame = (m: Model, ticksDesc: number[], n: number, colMark: (i: number) => View | false, ctx: RenderCtx, overlay?: View | false): View => {
    const labelStep = Math.ceil(n / 18) || 1;
    const cats = Array.from({ length: n }, (_, i) =>
        html`<div class="lm-chart-cat"><span class="lm-chart-cat-label">${i % labelStep === 0 && m.categories[i] != null ? m.categories[i] : ''}</span></div>`);
    return html`<div class="lm-chart-plotblock" style="${gutterVars(m, ctx, m.ylabels, m.ylabels ? ticksDesc.map((t) => ctx.fmt(t)) : []).style}">
        <div class="lm-chart-area">
            ${m.ytitle ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
            <div class="lm-chart-plotcol">
                <div class="lm-chart-plot">
                    <div class="lm-chart-grid" data-off="${m.gridlines ? false : 'true'}">${ticksDesc.map(
                        (t) => html`<div class="lm-chart-gridline" data-zero="${Math.abs(t) < 1e-9 ? 'true' : false}">${
                            m.ylabels ? html`<span class="lm-chart-tick">${ctx.fmt(t)}</span>` : false}</div>`,
                    )}</div>
                    <div class="lm-chart-cols">${Array.from({ length: n }, (_, i) =>
                        html`<div class="lm-chart-col">${colMark(i)}</div>`)}${overlay || false}</div>
                </div>
                ${m.xlabels ? html`<div class="lm-chart-xaxis">${cats}</div>` : false}
            </div>
        </div>
        ${m.xtitle ? html`<div class="lm-chart-xtitle">${m.xtitle}</div>` : false}
    </div>`;
};

/* ----- candlestick / OHLC ----- */
export const ohlcChart = (m: Model, ctx: RenderCtx): View => {
    const pts = m.series[0] ? m.series[0].points : [];
    const n = m.categories.length || pts.length;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) { if (p.gap || p.extra.length < 4) continue; lo = Math.min(lo, p.extra[2]); hi = Math.max(hi, p.extra[1]); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    const sc = niceExtent(lo, hi);
    const range = sc.hi - sc.lo || 1;
    const yf = (v: number): number => (1 - (v - sc.lo) / range) * 100;
    // the look of a candle by its kind — positive (close > open) or
    // negative (close <= open, a doji included, as in Excel) — as in the waterfall: body = kind.color (an unset one the
    // up / down token), outline = kind.border.color (unset: the body),
    // outline width = kind.border.width (default 1); the wick takes the
    // series' bordercolor, unset the outline. An ohlc has no fill: its
    // lines are the outline colour.
    const ser = m.series[0];
    const look = (up: boolean): { body: string; edge: string; width: number; wick: string } => {
        const kind = ser ? (up ? ser.positive : ser.negative) : null;
        const body = (kind && kind.color) || (up ? 'var(--lm-chart-up)' : 'var(--lm-chart-down)');
        const edge = (kind && kind.bordercolor) || body;
        return { body, edge, width: kind && kind.borderwidth != null ? kind.borderwidth : 1, wick: (ser && ser.bordercolor) || edge };
    };
    const colMark = (i: number): View | false => {
        const p = pts[i];
        if (!p || p.gap || p.extra.length < 4) return false;
        const [o, h, l, c] = p.extra;
        const { body, edge, width, wick } = look(c > o);
        const color = body;
        const bt = yf(Math.max(o, c));
        const bb = yf(Math.min(o, c));
        const tip = (e: MouseEvent): void => ctx.showTip(e, m.categories[i] != null ? String(m.categories[i]) : '',
            [{ name: 'O', value: ctx.fmt(o), color, border: edge }, { name: 'H', value: ctx.fmt(h), color, border: edge }, { name: 'L', value: ctx.fmt(l), color, border: edge }, { name: 'C', value: ctx.fmt(c), color, border: edge }]);
        return html`<div class="lm-chart-ohlc" onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}">
            <div class="lm-chart-ohlc-wick" style="${css({ top: yf(h) + '%', height: (yf(l) - yf(h)) + '%', background: wick })}"></div>
            <div class="lm-chart-ohlc-body" style="${css({ top: bt + '%', height: Math.max(0.6, bb - bt) + '%', background: m.type === 'ohlc' ? 'none' : body, borderColor: edge, borderWidth: width })}"></div>
            ${m.labels ? html`<span class="lm-chart-ohlc-val" data-pos="hi" style="${css({ top: yf(h) + '%' })}">${ctx.fmt(h)}</span>
                <span class="lm-chart-ohlc-val" data-pos="lo" style="${css({ top: yf(l) + '%' })}">${ctx.fmt(l)}</span>` : false}
        </div>`;
    };
    return cartesianFrame(m, [...sc.ticks].reverse(), n, colMark, ctx);
};

/* ----- boxplot ----- */
export const boxplotChart = (m: Model, ctx: RenderCtx): View => {
    const pts = m.series[0] ? m.series[0].points : [];
    const n = m.categories.length || pts.length;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) { if (p.gap || p.extra.length < 5) continue; lo = Math.min(lo, p.extra[0]); hi = Math.max(hi, p.extra[4]); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    const sc = niceExtent(lo, hi);
    const range = sc.hi - sc.lo || 1;
    const yf = (v: number): number => (1 - (v - sc.lo) / range) * 100;
    const color = (m.series[0] && m.series[0].color) || PALETTES.lemonade[0];
    // lerpColor needs hex; non-hex custom colours fall back to the default
    const fillBase = /^#/.test(color) ? color : PALETTES.lemonade[0];
    const colMark = (i: number): View | false => {
        const p = pts[i];
        if (!p || p.gap || p.extra.length < 5) return false;
        const [mn, q1, md, q3, mx] = p.extra;
        const tip = (e: MouseEvent): void => ctx.showTip(e, m.categories[i] != null ? String(m.categories[i]) : '',
            [{ name: 'max', value: ctx.fmt(mx), color }, { name: 'Q3', value: ctx.fmt(q3), color }, { name: 'median', value: ctx.fmt(md), color }, { name: 'Q1', value: ctx.fmt(q1), color }, { name: 'min', value: ctx.fmt(mn), color }]);
        return html`<div class="lm-chart-box" onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}">
            <div class="lm-chart-box-whisker" style="${css({ top: yf(mx) + '%', height: (yf(mn) - yf(mx)) + '%' })}"></div>
            <div class="lm-chart-box-cap" style="${css({ top: yf(mx) + '%' })}"></div>
            <div class="lm-chart-box-cap" style="${css({ top: yf(mn) + '%' })}"></div>
            <div class="lm-chart-box-rect" style="${css({ top: yf(q3) + '%', height: (yf(q1) - yf(q3)) + '%', borderColor: color, background: lerpColor('#ffffff', fillBase, 0.12) })}"></div>
            <div class="lm-chart-box-median" style="${css({ top: yf(md) + '%', background: color })}"></div>
            ${m.labels ? html`<span class="lm-chart-box-val" data-pos="hi" style="${css({ top: yf(mx) + '%' })}">${ctx.fmt(mx)}</span>
                <span class="lm-chart-box-val" data-pos="md" style="${css({ top: yf(md) + '%' })}">${ctx.fmt(md)}</span>
                <span class="lm-chart-box-val" data-pos="lo" style="${css({ top: yf(mn) + '%' })}">${ctx.fmt(mn)}</span>` : false}
        </div>`;
    };
    return cartesianFrame(m, [...sc.ticks].reverse(), n, colMark, ctx);
};

/* ----- range (column-range floating bars; area-range SVG band;
         dumbbell = two dots joined by a thin connector) ----- */
export const rangeChart = (m: Model, ctx: RenderCtx): View => {
    const area = m.type === 'arearange';
    const dumbbell = m.type === 'dumbbell';
    const pts = m.series[0] ? m.series[0].points : [];
    const n = m.categories.length || pts.length;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) { if (p.gap || p.extra.length < 2) continue; lo = Math.min(lo, p.extra[0]); hi = Math.max(hi, p.extra[1]); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    const sc = niceExtent(lo, hi);
    const range = sc.hi - sc.lo || 1;
    const yf = (v: number): number => (1 - (v - sc.lo) / range) * 100;
    const color = (m.series[0] && m.series[0].color) || PALETTES.lemonade[0];

    // each category gets a full-height mark: a floating bar (column-range) or
    // a transparent hit strip (area-range), both carrying tooltip + value labels
    const colMark = (i: number): View | false => {
        const p = pts[i];
        if (!p || p.gap || p.extra.length < 2) return false;
        const low = p.extra[0];
        const high = p.extra[1];
        const yHi = yf(high);
        const yLo = yf(low);
        const cat = m.categories[i] != null ? String(m.categories[i]) : '';
        const tip = (e: MouseEvent): void => ctx.showTip(e, cat, [{ name: '', value: ctx.fmt(low) + ' – ' + ctx.fmt(high), color }]);
        const labels = m.labels
            ? html`<span class="lm-chart-range-val" data-pos="hi" style="${css({ top: yHi + '%' })}">${ctx.fmt(high)}</span>
                <span class="lm-chart-range-val" data-pos="lo" style="${css({ top: yLo + '%' })}">${ctx.fmt(low)}</span>`
            : false;
        const mark = dumbbell
            ? html`<div class="lm-chart-dumbbell-link" style="${css({ top: yHi + '%', height: Math.max(0, yLo - yHi) + '%' })}"></div>
                <span class="lm-chart-dumbbell-dot" data-end="lo" style="${css({ top: yLo + '%' })}"></span>
                <span class="lm-chart-dumbbell-dot" data-end="hi" style="${css({ top: yHi + '%', background: color })}"></span>`
            : area ? false : html`<div class="lm-chart-range-bar" style="${css({ top: yHi + '%', bottom: (100 - yLo) + '%', background: color })}"></div>`;
        return html`<div class="lm-chart-range-mark" onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}">
            ${mark}
            ${labels}
        </div>`;
    };

    let overlay: View | false = false;
    if (area) {
        const cc = (i: number): number => ((i + 0.5) / n) * 100;
        const hiPts: string[] = [];
        const loPts: string[] = [];
        for (let i = 0; i < n; i++) {
            const p = pts[i];
            if (!p || p.gap || p.extra.length < 2) continue;
            hiPts.push(cc(i).toFixed(2) + ',' + yf(p.extra[1]).toFixed(2));
            loPts.push(cc(i).toFixed(2) + ',' + yf(p.extra[0]).toFixed(2));
        }
        const d = 'M ' + hiPts.join(' L ') + ' L ' + [...loPts].reverse().join(' L ') + ' Z';
        overlay = html`<div class="lm-chart-lineoverlay">
            <svg class="lm-chart-linesvg" viewBox="0 0 100 100" preserveAspectRatio="none">
                <path class="lm-chart-areafill" d="${d}" style="${css({ fill: color, ...(m.series[0] ? fillVar(m.series[0]) : {}) })}" />
                <polyline class="lm-chart-line" points="${hiPts.join(' ')}" style="${css({ stroke: color })}" />
                <polyline class="lm-chart-line" points="${loPts.join(' ')}" style="${css({ stroke: color })}" />
            </svg></div>`;
    }
    return cartesianFrame(m, [...sc.ticks].reverse(), n, colMark, ctx, overlay);
};

/* ----- lollipop (thin stem from the baseline + a dot at the value) ----- */
export const lollipopChart = (m: Model, ctx: RenderCtx): View => {
    const vis = m.series.filter((s) => !ctx.isHidden(s.name));
    const n = m.categories.length || (m.series[0] ? m.series[0].points.length : 0);
    let dmin = 0;
    let dmax = 0;
    for (const s of vis) for (const p of s.points) { if (p.gap) continue; dmin = Math.min(dmin, p.value); dmax = Math.max(dmax, p.value); }
    const sc = niceScale(dmin, dmax);
    const range = sc.hi - sc.lo || 1;
    const frac = (v: number): number => (Math.max(sc.lo, Math.min(sc.hi, v)) - sc.lo) / range;
    const basePct = frac(0) * 100;
    const colMark = (i: number): View => {
        const cat = m.categories[i] != null ? String(m.categories[i]) : '';
        return html`<div class="lm-chart-loll">${vis.map((s) => {
            const p = s.points[i];
            if (!p || p.gap) return html`<div class="lm-chart-loll-slot"></div>`;
            const v = frac(p.value) * 100;
            const dim = ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false;
            const tipName = cat ? cat + ' · ' + s.name : s.name;
            const tip = (e: MouseEvent): void => ctx.showTip(e, tipName, [{ name: '', value: ctx.fmt(p.value), color: s.color }]);
            return html`<div class="lm-chart-loll-slot">
                <div class="lm-chart-loll-stem" data-dim="${dim}"
                    style="${css({ bottom: Math.min(v, basePct) + '%', height: Math.abs(v - basePct) + '%', background: s.color })}"></div>
                <span class="lm-chart-loll-dot" data-dim="${dim}"
                    style="${css({ bottom: v + '%', background: s.color })}"
                    onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"
                    onclick="${() => ctx.fire({ ...p, color: s.color }, m.series.indexOf(s), i)}">${
                    m.labels && vis.length === 1 ? html`<span class="lm-chart-loll-val">${ctx.fmt(p.value)}</span>` : false
                }</span>
            </div>`;
        })}</div>`;
    };
    return cartesianFrame(m, sc.ticks, n, colMark, ctx);
};

