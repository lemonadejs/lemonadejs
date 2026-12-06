/**
 * <Chart /> cartesian renderers — everything drawn on the shared
 * category/value axis frame: bars/stacked/line/combo (and the histogram
 * + streamgraph variants inside bars()), waterfall, candlestick/ohlc,
 * boxplot, arearange/columnrange/dumbbell, lollipop.
 */
import { css, html, type View } from 'lemonadejs';
import { PALETTES, axisFontSpec, fillVar, fontPx, isStrokeMarker, markerStroke, outline, showLabels, type Model, type NormKind, type NormPoint, type NormSeries, type RenderCtx } from './model';
import { DEFAULT_CHART_FONT, fixedScale, lerpColor, measureMaxWidth, measureTextWidth, niceExtent, niceScale, parseX, polyPath, smoothPath, stepPath, timeTicks } from './helpers';
import { fit } from './trend';

const DEFAULT_LEFT_GUTTER = 44;
const DEFAULT_RIGHT_GUTTER = 40;
const DEFAULT_PAD_R = 10;
const TICK_PAD = 12;

export interface GutterLayout {
    vars: Record<string, string>;
    left: number;
    right: number;
}

/** Compute measured value-axis gutter overrides (--lm-chart-gutter / -r) and
 *  return the effective numeric left/right px widths once. Leaves the default
 *  44px/40px CSS tokens untouched when ticks already fit. */
export const gutterVars = (
    m: Model,
    ctx: RenderCtx,
    leftShown: boolean,
    leftLabels: string[],
    rightShown = false,
    rightLabels: string[] = [],
): GutterLayout => {
    const vars: Record<string, string> = {};
    const box = ctx.metrics.value;
    const rootSize = box ? box.fontSize : 16;
    const rootFamily = box ? box.fontFamily : DEFAULT_CHART_FONT;
    const docRootSize = box ? box.rootFontSize : undefined;
    let left = leftShown ? DEFAULT_LEFT_GUTTER : DEFAULT_PAD_R;
    let right = rightShown ? DEFAULT_RIGHT_GUTTER : DEFAULT_PAD_R;
    if (!leftShown) {
        vars['--lm-chart-gutter'] = 'var(--lm-chart-pad-r)';
    } else if (leftLabels.length) {
        const spec = axisFontSpec(m.fonts, 'ylabels', rootSize, rootFamily, undefined, 0.8, false, docRootSize);
        const needed = Math.ceil(measureMaxWidth(leftLabels, spec.font, spec.px)) + TICK_PAD;
        left = Math.max(DEFAULT_LEFT_GUTTER, needed);
        if (needed > DEFAULT_LEFT_GUTTER || fontPx(m.fonts, 'ylabels', 0) > 0) {
            vars['--lm-chart-gutter'] = left + 'px';
        }
    }
    if (rightShown && rightLabels.length) {
        const spec = axisFontSpec(m.fonts, 'y2labels', rootSize, rootFamily, 'ylabels', 0.8, false, docRootSize);
        const needed = Math.ceil(measureMaxWidth(rightLabels, spec.font, spec.px)) + TICK_PAD;
        right = Math.max(DEFAULT_RIGHT_GUTTER, needed);
        if (needed > DEFAULT_RIGHT_GUTTER || fontPx(m.fonts, 'y2labels', 0) > 0) {
            vars['--lm-chart-gutter-r'] = right + 'px';
        }
    }
    return { vars, left, right };
};

interface CatLayout {
    mode: 'flat' | 'wrap' | 'rotate';
    angle: number;
    step: number;
    minHeight: number;
    leftOverhang: number;
    rightOverhang: number;
}

/** Check whether `text` wraps cleanly on whitespace into at most `maxLines`
 *  lines that each fit within `maxLineW` px. Never splits a word mid-token. */
const canWrapOnSpaces = (
    text: string,
    maxLineW: number,
    maxLines: number,
    font: string,
    px: number,
): boolean => {
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length <= 1) return false;
    let lines = 1;
    let cur = '';
    for (const w of words) {
        if (measureTextWidth(w, font, px) > maxLineW) return false;
        const next = cur ? cur + ' ' + w : w;
        if (measureTextWidth(next, font, px) <= maxLineW) {
            cur = next;
        } else {
            lines++;
            if (lines > maxLines) return false;
            cur = w;
        }
    }
    return true;
};

/**
 * Measure category labels against the plot's inner width (`colsW`) and choose
 * the least-intrusive layout that keeps every shown label readable and
 * distinct: flat single-line → 2-line word-wrap → angled (-35° / -45°) →
 * angled + stepped. Falls back to the deterministic count-based rule when
 * `colsW <= 0` (unmeasured jsdom).
 */
const layoutCategoryAxis = (
    labels: string[],
    colsW: number,
    font: string,
    px: number,
    explicitAngle: number | null,
): CatLayout => {
    const n = labels.length;
    if (!n) return { mode: 'flat', angle: 0, step: 1, minHeight: 0, leftOverhang: 0, rightOverhang: 0 };
    const widths = labels.map((s) => measureTextWidth(s, font, px));
    const maxW = Math.max(0, ...widths);
    const lineH = Math.ceil(px * 1.25);

    if (colsW <= 0) {
        const step = Math.ceil(n / 18) || 1;
        const angle = explicitAngle != null ? explicitAngle : (n > 8 ? 35 : 0);
        const xK = px / 12.8;
        const estW = Math.min(maxW + 6, 130 * xK);
        const minHeight = angle !== 0 ? Math.ceil(estW * Math.sin((Math.abs(angle) * Math.PI) / 180)) + 12 : 0;
        return { mode: angle !== 0 ? 'rotate' : 'flat', angle, step, minHeight, leftOverhang: 0, rightOverhang: 0 };
    }

    const slotW = colsW / n;
    const rotated = (angle: number, step: number): CatLayout => {
        const rad = (Math.abs(angle) * Math.PI) / 180;
        const sinA = Math.sin(rad);
        const cosA = Math.cos(rad);
        let shownMaxW = 0;
        let leftOverhang = 0;
        let rightOverhang = 0;
        for (let i = 0; i < n; i += step) {
            const w = widths[i];
            if (w > shownMaxW) shownMaxW = w;
            const anchorX = (i + 0.5) * slotW;
            if (angle > 0) {
                leftOverhang = Math.max(leftOverhang, Math.ceil(w * cosA - anchorX) + 4);
                rightOverhang = Math.max(rightOverhang, Math.ceil(anchorX + lineH * sinA - colsW) + 4);
            } else {
                leftOverhang = Math.max(leftOverhang, Math.ceil(lineH * sinA - anchorX) + 4);
                rightOverhang = Math.max(rightOverhang, Math.ceil(anchorX + w * cosA - colsW) + 4);
            }
        }
        const minHeight = Math.ceil(shownMaxW * sinA + lineH * cosA) + 8;
        return { mode: 'rotate', angle, step, minHeight, leftOverhang, rightOverhang };
    };

    const fitWidth = slotW - 4;
    if (explicitAngle != null && explicitAngle !== 0) {
        const sinA = Math.sin((Math.abs(explicitAngle) * Math.PI) / 180);
        const step = Math.max(1, Math.ceil((lineH + 4) / Math.max(1, slotW * sinA)));
        return rotated(explicitAngle, step);
    }

    // Tier 1: flat single-line
    if (maxW <= fitWidth) {
        return { mode: 'flat', angle: 0, step: 1, minHeight: 0, leftOverhang: 0, rightOverhang: 0 };
    }
    // Tier 2: 2-line clean word-wrap on whitespace
    if (fitWidth > 0 && labels.every((s, i) => widths[i] <= fitWidth || canWrapOnSpaces(s, fitWidth, 2, font, px))) {
        return { mode: 'wrap', angle: 0, step: 1, minHeight: 0, leftOverhang: 0, rightOverhang: 0 };
    }
    // Explicit labelrotation: 0 forbids rotation → step flat labels instead
    if (explicitAngle === 0) {
        const step = Math.max(1, Math.ceil((maxW + 6) / Math.max(1, slotW)));
        return { mode: 'flat', angle: 0, step, minHeight: 0, leftOverhang: 0, rightOverhang: 0 };
    }
    // Tier 3: angled labels (-35deg, else -45deg)
    if (slotW * Math.sin((35 * Math.PI) / 180) >= lineH + 4) return rotated(35, 1);
    if (slotW * Math.sin((45 * Math.PI) / 180) >= lineH + 4) return rotated(45, 1);
    // Tier 4: angled + stepped when even 45deg labels would touch
    const step = Math.max(2, Math.ceil((lineH + 4) / Math.max(1, slotW * Math.sin((45 * Math.PI) / 180))));
    return rotated(45, step);
};

/** Render a measured category x-axis view and apply any rotated-label overhang
 *  to `gutters` so no shown label crosses the chart bounds. */
const buildCatAxis = (
    m: Model,
    ctx: RenderCtx,
    labels: string[],
    gutters: GutterLayout,
    rightShown: boolean,
): View => {
    const box = ctx.metrics.value;
    const rootSize = box ? box.fontSize : 16;
    const rootFamily = box ? box.fontFamily : DEFAULT_CHART_FONT;
    const xSpec = axisFontSpec(m.fonts, 'xlabels', rootSize, rootFamily);
    const maxOverhang = box && box.plotW > 0 ? Math.floor(box.plotW * 0.4) : 0;
    const compute = (): CatLayout => {
        const colsW = box && box.plotW > 0 ? Math.max(0, box.plotW - gutters.left - gutters.right) : 0;
        return layoutCategoryAxis(labels, colsW, xSpec.font, xSpec.px, m.labelrotation);
    };
    const applyOverhang = (l: CatLayout): boolean => {
        let changed = false;
        const left = maxOverhang > 0 ? Math.min(l.leftOverhang, maxOverhang) : l.leftOverhang;
        if (left > gutters.left) {
            gutters.left = left;
            gutters.vars['--lm-chart-gutter'] = left + 'px';
            changed = true;
        }
        const right = maxOverhang > 0 ? Math.min(l.rightOverhang, maxOverhang) : l.rightOverhang;
        if (!rightShown && right > gutters.right) {
            gutters.right = right;
            gutters.vars['--lm-chart-pad-r'] = right + 'px';
            if (gutters.vars['--lm-chart-gutter'] === 'var(--lm-chart-pad-r)') gutters.left = right;
            changed = true;
        }
        return changed;
    };
    let lay = compute();
    if (applyOverhang(lay)) {
        lay = compute();
        applyOverhang(lay);
    }
    const cats = labels.map((lbl, i) =>
        html`<div class="lm-chart-cat"><span class="lm-chart-cat-label">${i % lay.step === 0 ? lbl : ''}</span></div>`);
    const rotate = lay.mode === 'rotate';
    const xaxisStyle = rotate
        ? css({ '--lm-cat-angle': -lay.angle + 'deg', minHeight: lay.minHeight })
        : false;
    return html`<div class="lm-chart-xaxis"
        data-rotate="${rotate ? 'true' : false}"
        data-wrap="${lay.mode === 'wrap' ? 'true' : false}"
        data-step="${lay.mode === 'flat' && lay.step > 1 ? 'true' : false}"
        style="${xaxisStyle}">${cats}</div>`;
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
    // tick/label/tooltip via the local fmt below (the Highcharts recipe,
    // minus making the user supply negative data themselves)
    const mirror = mz.mirror && mz.horizontal && mz.series.length >= 2;
    const m: Model = mirror
        ? { ...mz, series: mz.series.map((s, si) => (si === 0
            ? { ...s, points: s.points.map((p) => (p.gap ? p : { ...p, value: -p.value })) } : s)) }
        : mz;
    const fmt = mirror ? (v: number): string => ctx.fmt(Math.abs(v)) : ctx.fmt;

    const stacked = m.type === 'stackedbar';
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

    // Combo split (stacked forces all to bars on one axis)
    const barSeries = vis.filter((s) => stacked || s.type === 'bar');
    const lineSeries = stacked ? [] : vis.filter((s) => s.type !== 'bar');
    const anyRight = vis.some((s) => s.axis === 'right');
    const anyLeft = vis.some((s) => s.axis !== 'right');
    // pure line/area chart → a thin vertical crosshair instead of a column band
    const crosshair = lineSeries.length > 0 && barSeries.length === 0;
    // horizontal bars: only for pure bar/stacked (categories move to the y-axis)
    const horizontal = m.horizontal && lineSeries.length === 0;
    // the secondary (axis: 'right') series: vertical → the right axis;
    // horizontal → the TOP axis (x2axis). Two scales never stack or mirror
    // (a stack sums on one axis, a pyramid shares one centred at zero), but
    // a stack whose series are ALL secondary is one stack on the top axis:
    // only-secondary horizontal bars, stacked or not, draw the top axis alone.
    // two value axes (one scale each): vertical left + right, horizontal
    // bottom + top; one-sided secondary series (stacked too) use their own
    // side alone — the other axis is not drawn
    const hasRight = !horizontal && !stacked && anyRight && anyLeft;
    const rightOnly = !horizontal && anyRight && !anyLeft;
    const topOnly = horizontal && !mirror && anyRight && !anyLeft;
    const dualH = horizontal && !stacked && !mirror && anyRight && anyLeft;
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
    const buildScale = (sset: NormSeries[], useY: boolean, fixedK: number | null, rev: boolean): Scale => {
        let dmin = 0;
        let dmax = 0;
        if (percent) { dmax = 100; }
        else if (stacked || stackedArea) {
            for (let i = 0; i < n; i++) {
                let pos = 0;
                let neg = 0;
                for (const s of sset) {
                    const p = s.points[i];
                    const v = p && !p.gap ? p.value : 0;
                    if (v >= 0) pos += v; else neg += v;
                }
                dmax = Math.max(dmax, pos);
                dmin = Math.min(dmin, neg);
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
            // on its data range instead (Highcharts startOnTick behaviour),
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
        const useLog = m.ylog && !percent && !(stacked || stackedArea) && dmax > 0;
        if (percent) {
            lo = 0; hi = 100; ticks = [100, 75, 50, 25, 0];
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
            const sc = niceExtent(dmin, dmax, 4);
            lo = sc.lo; hi = sc.hi; ticks = [...sc.ticks].reverse();
        } else {
            const sc = niceScale(dmin, dmax);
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
        return { lo, hi, range, baseV, basePct: frac(baseV) * 100, ticks, frac, rev };
    };

    const primarySet = dualH || (hasRight && !stackedArea) ? vis.filter((s) => s.axis !== 'right') : vis;
    const primary = buildScale(primarySet, true, null, valueReverse);
    const secondary = hasRight || dualH
        ? buildScale(vis.filter((s) => s.axis === 'right'), false, primary.ticks.length - 1, horizontal ? m.x2reverse : m.y2reverse)
        : null;
    const scaleOf = (s: NormSeries): Scale => (s.axis === 'right' && secondary ? secondary : primary);
    const ticks = primary.ticks;
    const baseV = primary.baseV;

    const column = (i: number): View => {
        const cat = m.categories[i] != null ? m.categories[i] : '';
        const colTot = barSeries.reduce((sum, s) => sum + (s.points[i] && !s.points[i].gap ? s.points[i].value : 0), 0);
        let accPos = 0; // running offsets for stacked segments (% of plot)
        let accNeg = 0;

        const bar = (s: NormSeries): View | false => {
            const pt = s.points[i];
            if (!pt || pt.gap) return false;
            const sc = scaleOf(s);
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
            const showLabel = showLabels(s, m) && v !== 0 && (!stacked || len >= 9);
            const labelText = share != null ? share + '%' : fmt(v);
            // bottom/height map to the value axis; horizontal swaps them to left/width
            const barStyle = horizontal
                ? css({ left: bottom + '%', width: len + '%', background: s.color, boxShadow: outline(s.bordercolor, s.borderwidth) })
                : css({ bottom: bottom + '%', height: len + '%', background: s.color, boxShadow: outline(s.bordercolor, s.borderwidth) });
            return html`<div class="lm-chart-bar" data-orient="${horizontal ? 'h' : false}"
                style="${barStyle}"
                data-neg="${(v < sc.baseV) !== sc.rev ? 'true' : false}"
                data-dim="${ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false}"
                onmousemove="${(e: MouseEvent) => {
                    if (!shared) ctx.showTip(e, tipName, [{ name: s.name, value: tipValue, color: s.color, border: s.bordercolor }]);
                }}"
                onmouseleave="${() => { if (!shared) ctx.hideTip(); }}"
                onclick="${() => ctx.fire({ ...pt, color: s.color }, sIndex(s), i)}">${
                showLabel ? html`<span class="lm-chart-value">${labelText}</span>` : false
            }</div>`;
        };

        // Stacked: all bars in one slot. Grouped/combo: one slot per bar series.
        const inner = stacked
            ? barSeries.map((s) => bar(s))
            : barSeries.map((s) => html`<div class="lm-chart-barslot">${bar(s)}</div>`);

        const colTip = (e: MouseEvent): void => {
            ctx.hoverCol.value = i;
            ctx.showTip(e, cat || 'Series', vis.filter((s) => s.points[i] && !s.points[i].gap).map((s) => ({
                name: s.name, value: fmt(s.points[i].value), color: s.color,
                border: s.bordercolor,
            })));
        };
        return html`<div class="lm-chart-col"
            onmousemove="${(e: MouseEvent) => { if (shared && !ctx.zsel.value) colTip(e); }}"
            ontouchstart="${(e: MouseEvent) => { if (shared) colTip(e); }}"
            ontouchmove="${(e: MouseEvent) => { if (shared) colTip(e); }}"
            onmouseleave="${() => { if (shared) ctx.hideTip(); }}">
            <div class="lm-chart-band" data-on="${ctx.hoverCol.value === i || ctx.kb.value === i ? 'true' : false}"
                data-kb="${ctx.kb.value === i ? 'true' : false}"
                data-line="${crosshair ? 'true' : false}"></div>
            <div class="lm-chart-stack" data-stacked="${stacked ? 'true' : false}"
                data-orient="${horizontal ? 'h' : false}"
                data-mirror="${mirror ? 'true' : false}">${inner}</div>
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
                            onmousemove="${(e: MouseEvent) => { if (!shared) ctx.showTip(e, tipName, [{ name: s.name, value: fmt(p.value), color: s.color, border: s.bordercolor }]); }}"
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
                        const text = percent ? Math.round((p.value / (colTotal(i) || 1)) * 100) + '%' : fmt(p.value);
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
                    markers.push(html`<span class="lm-chart-marker" data-shape="${s.marker}"
                        style="${markerStyle(s, { left: x.toFixed(2) + '%', top: y.toFixed(2) + '%' })}"
                        data-dim="${dim}"
                        data-hot="${ctx.hoverCol.value === i ? 'true' : false}"
                        onmousemove="${(e: MouseEvent) => {
                            if (!shared) ctx.showTip(e, tipName, [{ name: s.name, value: fmt(p.value), color: s.color, border: s.bordercolor }]);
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
                    markers.push(pointLabel(x, y, fmt(p.value), dim));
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
        const stroke = (l.width || 1) + 'px ' + (l.dashed ? 'dashed' : 'solid') + ' ' + (l.color || '#7a828d');
        const vert = isX || horizontal; // a vertical line
        const style = vert ? css({ left: p + '%', borderLeft: stroke }) : css({ top: p + '%', borderTop: stroke });
        return html`<div class="lm-chart-plotline" data-orient="${vert ? 'h' : false}" style="${style}">${
            l.label ? html`<span class="lm-chart-plotline-label" style="${css({ color: l.color || '#7a828d' })}">${l.label}</span>` : false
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
            (t) => html`<div class="lm-chart-gridline-r"><span class="lm-chart-tick-r">${percent ? Math.round(t) + '%' : fmt(t)}</span></div>`,
        )}</div>`
        : false;

    // ---- horizontal orientation: categories on the y-axis, values on x ----
    if (horizontal) {
        const maxChars = Math.max(0, ...m.categories.map((c) => String(c).length));
        const yK = fontPx(m.fonts, 'ylabels', 12.8) / 12.8;
        const ycatsW = Math.min(150 * yK, Math.max(48, maxChars * 7.5 * yK + 14));
        const vticks = [...ticks].reverse(); // lo → hi, left to right
        // value tick row of one scale (lo → hi, left to right); the top one
        // is the x2axis (the axis: 'right' series)
        const valueRow = (sc: Scale, top: boolean): View => html`<div class="lm-chart-xvalues"
            data-top="${top ? 'true' : false}">${[...sc.ticks].reverse().map(
            (t) => html`<div class="lm-chart-xval"><span>${percent ? Math.round(t) + '%' : fmt(t)}</span></div>`)}</div>`;
        // an axis with no visible series is not drawn
        const topScale = topOnly ? primary : dualH ? secondary : null;
        const showBottom = !topOnly;
        return html`<div class="lm-chart-plotblock" data-orient="h"
            style="${css({ '--lm-ycats-w': (m.ylabels ? ycatsW : 0) + 'px' })}">
            ${topScale && m.x2title ? html`<div class="lm-chart-xtitle lm-chart-xtitle-h lm-chart-x2title">${m.x2title}</div>` : false}
            ${topScale && m.x2labels ? valueRow(topScale, true) : false}
            <div class="lm-chart-harea">
                ${m.ytitle ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
                ${m.ylabels ? html`<div class="lm-chart-ycats" data-reverse="${m.yreverse ? 'true' : false}">${Array.from({ length: n }, (_, i) =>
                    html`<div class="lm-chart-ycat">${m.categories[i] != null ? m.categories[i] : ''}</div>`)}</div>` : false}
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
            </div>
            ${showBottom && m.xlabels ? valueRow(primary, false) : false}
            ${showBottom && m.xtitle ? html`<div class="lm-chart-xtitle lm-chart-xtitle-h">${m.xtitle}</div>` : false}
        </div>`;
    }

    // size left and right value-axis gutters from measured tick text
    // (no left axis when every series is on the right: its gutter collapses)
    const leftLabels = m.ylabels && !rightOnly;
    const fmtTick = (t: number): string => (percent ? Math.round(t) + '%' : fmt(t));
    const gutters = gutterVars(
        m, ctx, leftLabels, leftLabels ? ticks.map(fmtTick) : [],
        !!(rightScale && rightGap), rightScale && rightGap ? rightScale.ticks.map(fmtTick) : [],
    );
    const catLabels = Array.from({ length: n }, (_, i) => (m.categories[i] != null ? String(m.categories[i]) : ''));
    const catAxisView = m.xlabels && !continuousX
        ? buildCatAxis(m, ctx, catLabels, gutters, rightGap) : false;
    return html`<div class="lm-chart-plotblock" style="${Object.keys(gutters.vars).length ? css(gutters.vars) : false}">
        <div class="lm-chart-area">
            ${m.ytitle && !rightOnly ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
            <div class="lm-chart-plotcol">
                <div class="lm-chart-plot" data-right="${rightGap ? 'true' : false}">
                    <div class="lm-chart-grid" data-off="${m.gridlines ? false : 'true'}">${ticks.map(
                        (t) => html`<div class="lm-chart-gridline"
                            data-zero="${Math.abs(t - baseV) < 1e-9 ? 'true' : false}">${
                            leftLabels ? html`<span class="lm-chart-tick">${fmtTick(t)}</span>` : false
                        }</div>`,
                    )}</div>
                    ${refBands}${xGrid}
                    <div class="lm-chart-cols" data-zoom="${zoomable ? 'true' : false}" data-continuous="${continuousX ? 'true' : false}"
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
                ${!m.xlabels ? false : continuousX ? xTimeAxis : catAxisView}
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
    // Highcharts-style connectors: a dashed line from each bar's end level
    // across to the next bar (the running-total handoff)
    const links = steps.slice(0, -1).map((s, i) => html`<div class="lm-chart-wf-link"
        style="${css({
            top: (100 - frac(s.top) * 100).toFixed(2) + '%',
            left: ((((m.xreverse ? n - 2 - i : i) + 0.74) / n) * 100).toFixed(2) + '%',
            width: ((0.52 / n) * 100).toFixed(2) + '%',
        })}"></div>`);
    const wfGutters = gutterVars(m, ctx, m.ylabels, m.ylabels ? sc.ticks.map((t) => ctx.fmt(t)) : []);
    const wfCatAxis = m.xlabels ? buildCatAxis(m, ctx, shown.map((s) => s.name || ''), wfGutters, false) : false;
    return html`<div class="lm-chart-plotblock" style="${Object.keys(wfGutters.vars).length ? css(wfGutters.vars) : false}">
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
                ${wfCatAxis}
            </div>
        </div>
        ${m.xtitle ? html`<div class="lm-chart-xtitle">${m.xtitle}</div>` : false}
    </div>`;
};

/* ----- shared cartesian frame (grid + per-category marks + x-axis) ----- */
const cartesianFrame = (m: Model, ticksDesc: number[], n: number, colMark: (i: number) => View | false, ctx: RenderCtx, overlay?: View | false): View => {
    const fGutters = gutterVars(m, ctx, m.ylabels, m.ylabels ? ticksDesc.map((t) => ctx.fmt(t)) : []);
    const fLabels = Array.from({ length: n }, (_, i) => (m.categories[i] != null ? String(m.categories[i]) : ''));
    const fCatAxis = m.xlabels ? buildCatAxis(m, ctx, fLabels, fGutters, false) : false;
    return html`<div class="lm-chart-plotblock" style="${Object.keys(fGutters.vars).length ? css(fGutters.vars) : false}">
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
                ${fCatAxis}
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

