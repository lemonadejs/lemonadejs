/**
 * <Chart /> standalone renderers — scatter/bubble, bullet, heatmap,
 * treemap and the sparkline mode.
 */
import { css, html, type View } from 'lemonadejs';
import { PALETTES, fontSpec, isStrokeMarker, markerStroke, showLabels, type Model, type NormPoint, type NormSeries, type RenderCtx } from './model';
import { DEFAULT_CHART_FONT, fixedScale, lerpColor, measureMaxWidth, parseColor, niceExtent, polyPath, smoothPath, squarify, stepPath, textOn } from './helpers';
import { gutterVars, pointLabel, strokeStyle, trendPath } from './cartesian';

/* ----- scatter / bubble (numeric x + y axes) ----- */
export const scatterChart = (m: Model, ctx: RenderCtx): View => {
    const bubble = m.type === 'bubble';
    const vis = m.series.filter((s) => !ctx.isHidden(s.name));
    const all = vis.flatMap((s) => s.points.filter((p) => !p.gap).map((p) => ({ p, s })));
    let xmin = Infinity;
    let xmax = -Infinity;
    let zmax = 0;
    for (const { p } of all) {
        xmin = Math.min(xmin, p.x); xmax = Math.max(xmax, p.x);
        zmax = Math.max(zmax, p.z);
    }
    if (!Number.isFinite(xmin)) { xmin = 0; xmax = 1; }
    // y axes (physical): the axis: 'right' series get the right axis with a
    // scale of their own; all of them on the right → only that axis, with
    // the one scale (the left axis, its title and its gutter go)
    const anyRight = vis.some((s) => s.axis === 'right');
    const anyLeft = vis.some((s) => s.axis !== 'right');
    const dual = anyRight && anyLeft;
    const rightOnly = anyRight && !anyLeft;
    const leftSet = dual ? vis.filter((s) => s.axis !== 'right') : vis;
    const rightSet = dual ? vis.filter((s) => s.axis === 'right') : [];
    const yExtent = (set: NormSeries[]): [number, number] => {
        let lo = Infinity;
        let hi = -Infinity;
        for (const s of set) for (const p of s.points) {
            if (p.gap) continue;
            lo = Math.min(lo, p.value); hi = Math.max(hi, p.value);
        }
        return Number.isFinite(lo) ? [lo, hi] : [0, 1];
    };
    // pad the extents 5% so edge points sit INSIDE the plot instead of
    // half-clipped on the axis line — including past zero: a point at an
    // exact 0 boundary must not sit half outside the grid, so the axis
    // grows a tick below/above the data when needed (axis padding)
    const pad = (min: number, max: number): [number, number] => {
        const p = (max - min || 1) * 0.05;
        return [min - p, max + p];
    };
    const [pxlo, pxhi] = pad(xmin, xmax);
    const [pylo, pyhi] = pad(...yExtent(leftSet));
    // explicit bounds replace the padded extents (ticks every quarter)
    const bounded = (auto: { lo: number; hi: number; ticks: number[] }, lo: number | null, hi: number | null): { lo: number; hi: number; ticks: number[] } => {
        if (lo == null && hi == null) return auto;
        const a = lo != null ? lo : auto.lo;
        const b = hi != null && hi > a ? hi : a + 1;
        return { lo: a, hi: b, ticks: [0, 1, 2, 3, 4].map((k) => a + ((b - a) * k) / 4) };
    };
    const xs = bounded(niceExtent(pxlo, pxhi), m.xmin, m.xmax);
    // ymin/ymax bound the scale that owns the left axis (or the lone right one)
    const ys = bounded(niceExtent(pylo, pyhi), m.ymin, m.ymax);
    // the right scale (two axes): the same tick count, so its tick labels
    // line up with the left gridlines (as the bars' secondary axis)
    const ys2 = dual ? ((): { lo: number; hi: number; ticks: number[] } => {
        const sc = fixedScale(...pad(...yExtent(rightSet)), ys.ticks.length - 1);
        return { lo: sc.lo, hi: sc.hi, ticks: [...sc.ticks].reverse() };
    })() : null;
    // reversed axes (physical): x grows leftwards, y downwards; the lone
    // right axis follows y2axis.reverse
    const yRev = rightOnly ? m.y2reverse : m.yreverse;
    const frac = (sc: { lo: number; hi: number }, v: number): number => (sc.hi > sc.lo ? (v - sc.lo) / (sc.hi - sc.lo) : 0.5);
    const xf = (v: number): number => (m.xreverse ? 1 - frac(xs, v) : frac(xs, v));
    const yfOf = (s: NormSeries): ((v: number) => number) => {
        const right = !!ys2 && s.axis === 'right';
        const sc = right ? ys2 : ys;
        const rev = right ? m.y2reverse : yRev;
        return (v: number): number => (rev ? 1 - frac(sc, v) : frac(sc, v));
    };
    // tick labels in screen order (left → right, top → bottom)
    const xTicks = m.xreverse ? [...xs.ticks].reverse() : xs.ticks;
    const yTicks = yRev ? ys.ticks : [...ys.ticks].reverse();
    const y2Ticks = ys2 ? (m.y2reverse ? ys2.ticks : [...ys2.ticks].reverse()) : [];
    // radius in px (the SVG has no viewBox → user units are pixels, so
    // circles stay round; cx/cy are % of the viewport). Scales to many points.
    const rOf = (z: number, s?: NormSeries): number =>
        bubble && zmax > 0 ? 3 + Math.sqrt(z / zmax) * 15 : (s && s.markersize != null ? s.markersize : 4.5);

    // marker shape: explicit per-series `marker` wins; unset cycles the
    // a fixed symbol order per series so multi-series scatters stay
    // tellable apart in print/grayscale too. Bubbles are always circles.
    const CYCLE = ['circle', 'diamond', 'square', 'triangle'];
    const shapeOf = (s: NormSeries): string =>
        bubble ? 'circle' : s.marker || CYCLE[m.series.indexOf(s) % CYCLE.length];

    // line-type series (combo overlay): a connected path in the same x/y
    // space, drawn in a preserveAspectRatio-none viewBox so it stretches to
    // the plot. Its own points draw no markers (Chart.js pointRadius:0), but
    // still counted in the extent above so the line stays inside the frame.
    const linePaths = vis.filter((s) => s.type === 'line').flatMap((s) => {
        const dim = ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false;
        // break the line on gaps (null points), connecting in data order
        const segs: Array<Array<[number, number]>> = [];
        let cur: Array<[number, number]> = [];
        const yf = yfOf(s);
        for (const p of s.points) {
            if (p.gap) { if (cur.length && !s.connectgaps) { segs.push(cur); cur = []; } continue; }
            cur.push([xf(p.x) * 100, (1 - yf(p.value)) * 100]);
        }
        if (cur.length) segs.push(cur);
        return segs.map((seg) => html`<path class="lm-chart-line"
            d="${s.smooth ? smoothPath(seg) : polyPath(seg)}"
            style="${strokeStyle(s)}" data-dim="${dim}"
            data-dashed="${s.dashed || false}" />`);
    });
    // trendlines fitted on the x/y values, in the same stretched viewBox
    const trendPaths = vis.filter((s) => s.trendline).map((s) => trendPath(s,
        s.points.filter((p) => !p.gap).map((p) => ({ x: p.x, y: p.value })),
        (x, y) => [xf(x) * 100, (1 - yfOf(s)(y)) * 100],
        ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false)).filter(Boolean);
    const lineOverlay = linePaths.length || trendPaths.length
        ? html`<div class="lm-chart-lineoverlay">
            <svg class="lm-chart-linesvg" viewBox="0 0 100 100" preserveAspectRatio="none">${linePaths}${trendPaths}</svg>
        </div>`
        : false;

    // a line series draws its markers only when asked (lines and markers)
    const markers = all.filter(({ s }) => (s.type !== 'line' ? s.markers !== false : s.markers === true)).map(({ p, s }) => {
        const tipVal = ctx.fmt(p.x) + ', ' + ctx.fmt(p.value) + (bubble ? ' · ' + ctx.fmt(p.z) : '');
        const shape = shapeOf(s);
        const r = rOf(p.z, s);
        const cx = (xf(p.x) * 100).toFixed(2) + '%';
        const cy = ((1 - yfOf(s)(p.value)) * 100).toFixed(2) + '%';
        const dim = ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false;
        // a point's own colour wins over its series'
        const fill = p.owncolor || s.color;
        const tip = (e: MouseEvent): void => { if (s.intip) ctx.showTip(e, p.name || s.name, [{ name: '', value: tipVal, color: fill, border: s.bordercolor, raw: p.value, data: p.data }]); };
        // the point: filled with color, outlined with bordercolor when set
        const dotStyle = css(s.bordercolor
            ? { fill, stroke: s.bordercolor, 'stroke-width': s.borderwidth }
            : { fill });
        const click = (): void => ctx.fire(p, m.series.indexOf(s), s.points.indexOf(p));
        // non-circles are <rect>s anchored by x/y in % and centred/reshaped
        // via CSS (transform-box: fill-box + clip-path), so % positioning
        // keeps working inside the unscaled (viewBox-less) svg
        // stroked shapes (x/plus/dash/star): a px path inside a nested svg
        // placed at the % position (paths take no % coordinates), with an
        // invisible disc so the thin lines stay easy to hover
        if (isStrokeMarker(shape)) {
            const st = markerStroke(s);
            const a = r * Math.SQRT1_2;
            const plus = 'M' + -r + ',0H' + r + 'M0,' + -r + 'V' + r;
            const x = 'M' + -a + ',' + -a + 'L' + a + ',' + a + 'M' + -a + ',' + a + 'L' + a + ',' + -a;
            const d = shape === 'plus' ? plus : shape === 'x' ? x : shape === 'dash' ? 'M' + -r + ',0H' + r : plus + x;
            return html`<svg class="lm-chart-dot" data-stroke="${shape}" x="${cx}" y="${cy}" width="1" height="1" overflow="visible"
                data-dim="${dim}" onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}" onclick="${click}">
                <circle r="${r}" fill="transparent" />
                <path d="${d}" style="${css({ fill: 'none', stroke: st.color, 'stroke-width': st.width, 'stroke-linecap': 'round' })}" />
            </svg>`;
        }
        return shape === 'circle'
            ? html`<circle class="lm-chart-dot" cx="${cx}" cy="${cy}" r="${r}"
                style="${dotStyle}" data-dim="${dim}"
                onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}" onclick="${click}" />`
            : html`<rect class="lm-chart-dot" data-shape="${shape}"
                x="${cx}" y="${cy}" width="${(r * 2).toFixed(1)}" height="${(r * 2).toFixed(1)}"
                style="${dotStyle}" data-dim="${dim}"
                onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}" onclick="${click}" />`;
    });

    // bubble name labels (annotated-bubble look): centred dark text
    const bubbleNames = bubble
        ? all.filter(({ p, s }) => p.name && showLabels(s, m)).map(({ p, s }) => html`<span class="lm-chart-bubble-name"
            style="${css({ left: (xf(p.x) * 100).toFixed(2) + '%', top: ((1 - yfOf(s)(p.value)) * 100).toFixed(2) + '%' })}"
            >${p.name}</span>`)
        : [];
    // scatter value labels: the y value above every point of every series
    // (points and line series alike), markers or not
    const valueLabels = !bubble
        ? all.filter(({ s }) => showLabels(s, m)).map(({ p, s }) => pointLabel(xf(p.x) * 100, (1 - yfOf(s)(p.value)) * 100, p.label || ctx.fmt(p.value),
            ctx.hover.value && ctx.hover.value !== s.name ? 'true' : false))
        : [];

    // reference lines: across the plot at a y value, or down it at an x value (axis: 'x')
    const scatterRefs = (m.plotlines || []).filter((l) => l && l.value != null).map((l) => {
        const isX = l.axis === 'x';
        const stroke = (l.width || 1) + 'px ' + (l.dashed === 'dotted' ? 'dotted' : l.dashed ? 'dashed' : 'solid') + ' ' + (l.color || '#7a828d');
        const at = isX ? xf(l.value) * 100 : (1 - (yRev ? 1 - frac(ys, l.value) : frac(ys, l.value))) * 100;
        return html`<div class="lm-chart-plotline" data-orient="${isX ? 'h' : false}"
            style="${isX ? css({ left: at + '%', borderLeft: stroke }) : css({ top: at + '%', borderTop: stroke })}">${
            l.label ? html`<span class="lm-chart-plotline-label" data-align="${l.labelalign === 'end' ? 'end' : false}" style="${css({ color: l.color || '#7a828d' })}">${l.label}</span>` : false
        }</div>`;
    });

    // bubble size legend (two reference circles)
    const sizeLegend = bubble && zmax > 0
        ? html`<div class="lm-chart-bubble-legend">
            ${[zmax, zmax / 4].map((z) => html`<span class="lm-chart-bubble-ref">
                <span class="lm-chart-bubble-dot" style="${css({ width: rOf(z) * 2, height: rOf(z) * 2 })}"></span>
                <span class="lm-chart-bubble-z">${ctx.fmt(z)}</span>
            </span>`)}
        </div>`
        : false;

    // the left axis goes when every series is on the right; the right one
    // (ticks aligned to the gridlines, in a gutter fitted to them) shows for its series
    const leftLabels = m.ylabels && !rightOnly;
    const rightShown = (dual || rightOnly) && m.y2labels;
    const rightTicks = rightOnly ? yTicks : y2Ticks;
    const rightAxis = rightShown
        ? html`<div class="lm-chart-grid-right">${rightTicks.map(
            (t) => html`<div class="lm-chart-gridline-r"><span class="lm-chart-tick-r">${ctx.fmt(t)}</span></div>`)}</div>`
        : false;
    const gutters = gutterVars(m, ctx, leftLabels, leftLabels ? yTicks.map((t) => (m.ytickformat ? String(m.ytickformat(t)) : ctx.fmt(t))) : [],
        rightShown, rightShown ? rightTicks.map((t) => ctx.fmt(t)) : []);
    return html`<div class="lm-chart-plotblock" style="${gutters.style}">
        <div class="lm-chart-area">
            ${m.ytitle && !rightOnly ? html`<div class="lm-chart-ytitle"><span>${m.ytitle}</span></div>` : false}
            <div class="lm-chart-plotcol">
                <div class="lm-chart-plot" data-right="${rightShown ? 'true' : false}">
                    <div class="lm-chart-grid" data-off="${m.gridlines ? false : 'true'}">${yTicks.map(
                        (t) => html`<div class="lm-chart-gridline">${leftLabels ? html`<span class="lm-chart-tick">${m.ytickformat ? String(m.ytickformat(t)) : ctx.fmt(t)}</span>` : false}</div>`,
                    )}</div>
                    <div class="lm-chart-grid" data-orient="h" data-off="${m.gridlines ? false : 'true'}">${xs.ticks.map(
                        () => html`<div class="lm-chart-gridline"></div>`,
                    )}</div>
                    <div class="lm-chart-scatterbox">
                        ${scatterRefs}
                        ${lineOverlay}
                        <svg class="lm-chart-scatter" width="100%" height="100%">${markers}</svg>
                        ${bubbleNames}
                        ${valueLabels}
                        ${sizeLegend}
                    </div>
                    ${rightAxis}
                </div>
                ${m.xlabels ? html`<div class="lm-chart-xvalues">${xTicks.map(
                    (t) => {
                        const xfmt = ctx.xformat();
                        return html`<div class="lm-chart-xval"><span>${typeof xfmt === 'function' ? String(xfmt(t)) : m.xtickformat ? String(m.xtickformat(t)) : ctx.fmt(t)}</span></div>`;
                    })}</div>` : false}
                ${m.xtitle ? html`<div class="lm-chart-xtitle">${m.xtitle}</div>` : false}
            </div>
            ${m.y2title && (dual || rightOnly) ? html`<div class="lm-chart-ytitle lm-chart-y2title"><span>${m.y2title}</span></div>` : false}
        </div>
    </div>`;
};


/* ----- pictogram / isotype (repeated glyphs filled by value; waffle = a
        square-glyph grid). Each series[0] point is one row; the row fills
        `value / total` of its glyphs — whole glyphs plus a bottom-clipped
        fractional one. Pure HTML grid + inline SVG glyphs: no redraw. ----- */
const GLYPHS: Record<string, string> = {
    person: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z',
    circle: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z',
    square: 'M3 3h18v18H3z',
    capsule: 'M12 1a5 5 0 0 1 5 5v12a5 5 0 0 1-10 0V6a5 5 0 0 1 5-5z',
    star: 'M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01z',
    heart: 'M12 21s-7.5-4.9-10-9.5C.5 8 2.5 4 6 4c2 0 3.3 1.2 4 2.3C10.7 5.2 12 4 14 4c3.5 0 5.5 4 4 7.5C19.5 16.1 12 21 12 21z',
};

/** Resolve the glyph path: a preset key, else a raw SVG path, else a fallback. */
const glyphPath = (raw: string, fallback: string): string =>
    GLYPHS[raw] || (raw.trim().charAt(0).toUpperCase() === 'M' ? raw.trim() : fallback);

/** One glyph cell: muted base + a bottom-clipped colour fill (0..1). */
const glyphCell = (path: string, fill: number, color: string): View => html`<span class="lm-chart-picto">
    <svg class="lm-chart-picto-svg" viewBox="0 0 24 24"><path d="${path}" /></svg>
    ${fill > 0 ? html`<span class="lm-chart-picto-fill" style="${css({ height: (fill * 100).toFixed(1) + '%' })}">
        <svg class="lm-chart-picto-svg" viewBox="0 0 24 24"><path d="${path}" style="${css({ fill: color })}" /></svg>
    </span>` : false}
</span>`;

export const pictogramChart = (m: Model, ctx: RenderCtx): View => {
    // one glyph row per data point; MULTIPLE series each become one row
    // (name/colour from the series, value = the series total) so datasets
    // compare side by side and keep walking the palette
    const multi = m.series.length > 1;
    const rows0 = multi
        ? m.series.map((s, si) => {
            const pts = s.points.filter((p) => !p.gap);
            const value = pts.reduce((t, p) => t + p.value, 0);
            return { name: s.name, value, color: s.color, point: { ...(pts[0] || s.points[0]), name: s.name, value }, si, pi: 0 };
        })
        : (m.series[0] ? m.series[0].points : []).filter((p) => !p.gap)
            .map((p, pi) => ({ name: p.name, value: p.value, color: p.color, point: p, si: 0, pi }));
    const rows = rows0.filter((r) => !ctx.isHidden(r.name || '#' + (multi ? r.si : r.pi)));
    const path = glyphPath(m.icon || 'person', GLYPHS.person);
    const cols = Math.max(1, m.columns || 10);
    const perRow = Math.min(400, Math.max(cols, m.iconcount || cols));
    const full = m.total > 0 ? m.total : 100;
    // cap the glyph size so a tall grid fits the plot height instead of
    // overflowing into the title: fit `gridRows` into the space left after
    // the header, then clamp to a sensible 34px maximum
    const gridRows = rows.length * Math.ceil(perRow / cols);
    const headroom = m.title || m.subtitle ? 56 : 16;
    const avail = Math.max(90, (m.height || 320) - headroom - 20);
    const cell = Math.max(6, Math.min(34, (avail - gridRows * 5) / Math.max(1, gridRows)));
    const gridW = Math.round(cols * cell);

    const row = (r: typeof rows[number]): View => {
        const f = Math.max(0, Math.min(1, r.value / full));
        const filled = f * perRow; // glyph-units filled across the row
        const color = r.color;
        const tip = (e: MouseEvent): void => ctx.showTip(e, r.name || '', [{ name: '', value: ctx.fmt(r.value), color }]);
        const glyphs = Array.from({ length: perRow }, (_, g) => glyphCell(path, Math.max(0, Math.min(1, filled - g)), color));
        return html`<div class="lm-chart-picto-row"
            onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"
            onclick="${() => ctx.fire({ ...r.point, color }, r.si, r.pi)}">
            ${m.labels ? html`<div class="lm-chart-picto-meta">
                <span class="lm-chart-picto-value" style="${css({ color })}">${full === 100 ? Math.round(f * 100) + '%' : ctx.fmt(r.value)}</span>
                ${r.name ? html`<span class="lm-chart-picto-name">${r.name}</span>` : false}
            </div>` : false}
            <div class="lm-chart-picto-grid"
                style="${css({ gridTemplateColumns: 'repeat(' + cols + ', 1fr)', width: gridW + 'px' })}">${glyphs}</div>
        </div>`;
    };

    // the inner wrapper is what centres the block: rows stretch to the
    // widest one inside it, so the grids stay left-aligned to each other
    return html`<div class="lm-chart-plotblock lm-chart-picto-block">
        <div class="lm-chart-picto-inner">${rows.map((r) => row(r))}</div>
    </div>`;
};

/* ----- waffle (type="waffle"): one square grid PER SERIES, its cells
        partitioned sequentially (bottom-left up) across the series' points
        in palette order — the classic 10×10 percentage waffle. Multiple
        series render side by side for dataset comparison. ----- */
export const waffleChart = (m: Model, ctx: RenderCtx): View => {
    const path = glyphPath(m.icon || 'square', GLYPHS.square);
    const cols = Math.max(1, m.columns || 10);
    const cells = Math.min(400, Math.max(cols, m.iconcount || 100));
    const gridRows = Math.ceil(cells / cols);
    // glyph size fitted to the plot height (same scheme as the pictogram),
    // with room below for the per-series name
    const headroom = m.title || m.subtitle ? 56 : 16;
    const avail = Math.max(90, (m.height || 320) - headroom - 44);
    const cellPx = Math.max(6, Math.min(28, (avail - gridRows * 4) / gridRows));
    const gapPx = Math.max(2, Math.round(cellPx * 0.14));
    const gridW = Math.round(cols * cellPx + (cols - 1) * gapPx);

    const grid = (s: Model['series'][number], si: number): View => {
        const pts = s.points.filter((p, i) => !p.gap && p.value > 0 && !ctx.isHidden(p.name || '#' + i));
        const sum = pts.reduce((t, p) => t + p.value, 0);
        const denom = Math.max(m.total > 0 ? m.total : 100, sum) || 1;
        // cumulative category boundaries in cell units; cell k belongs to
        // the first category whose boundary exceeds it (fractional last cell)
        const bounds = [] as number[];
        let acc = 0;
        for (const p of pts) { acc += p.value; bounds.push((acc / denom) * cells); }
        const cellView = (k: number): View => {
            let ci = 0;
            while (ci < bounds.length && bounds[ci] <= k) ci++;
            if (ci >= pts.length) return glyphCell(path, 0, '');
            const p = pts[ci];
            const fill = Math.max(0, Math.min(1, bounds[ci] - k));
            const pct = Math.round((p.value / denom) * 100);
            const tip = (e: MouseEvent): void => ctx.showTip(e, (m.series.length > 1 && s.name ? s.name + ' · ' : '') + (p.name || ''),
                [{ name: '', value: ctx.fmt(p.value) + ' (' + pct + '%)', color: p.color }]);
            return html`<span class="lm-chart-waffle-cell"
                onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"
                onclick="${() => ctx.fire(p, si, s.points.indexOf(p))}">${glyphCell(path, fill, p.color)}</span>`;
        };
        // fill runs bottom-left upward; the DOM renders rows top-down, so
        // row r (from the top) hosts cells [(gridRows-1-r)*cols ...)
        const views: View[] = [];
        for (let r = 0; r < gridRows; r++) {
            for (let c = 0; c < cols; c++) {
                const k = (gridRows - 1 - r) * cols + c;
                if (k < cells) views.push(cellView(k));
            }
        }
        return html`<div class="lm-chart-waffle">
            <div class="lm-chart-picto-grid"
                style="${css({ gridTemplateColumns: 'repeat(' + cols + ', 1fr)', width: gridW + 'px', gap: gapPx + 'px' })}">${views}</div>
            ${s.name && (m.series.length > 1 || m.labels) ? html`<div class="lm-chart-waffle-name">${s.name}</div>` : false}
        </div>`;
    };

    return html`<div class="lm-chart-plotblock lm-chart-picto-block lm-chart-waffle-block">${
        m.series.map((s, si) => grid(s, si))}</div>`;
};

/* ----- bullet (KPI: measure bar over qualitative bands + target) ----- */
export const bulletChart = (m: Model, ctx: RenderCtx): View => {
    const value = m.series[0] && m.series[0].points[0] ? m.series[0].points[0].value : 0;
    const lo = m.ymin != null ? m.ymin : 0;
    const hi = m.ymax != null ? m.ymax : Math.max(value, 1) * 1.25;
    const fr = (v: number): number => hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * 100 : 0;
    const bands = (m.plotbands || []).filter((b) => b && b.from != null && b.to != null).map((b) =>
        html`<div class="lm-chart-bullet-band" style="${css({ left: fr(b.from) + '%', width: (fr(b.to) - fr(b.from)) + '%', background: b.color || 'rgba(99,110,130,0.12)' })}"></div>`);
    const targets = (m.plotlines || []).filter((l) => l && l.value != null).map((l) =>
        html`<div class="lm-chart-bullet-target" style="${css({ left: fr(l.value) + '%', background: l.color || '#3f444c' })}"></div>`);
    const color = (m.series[0] && m.series[0].color) || PALETTES.lemonade[0];
    const tip = (e: MouseEvent): void => ctx.showTip(e, m.series[0] ? m.series[0].name : '', [{ name: '', value: ctx.fmt(value), color }]);
    return html`<div class="lm-chart-bullet">
        ${m.series[0] && m.series[0].name ? html`<div class="lm-chart-bullet-label">${m.series[0].name}</div>` : false}
        <div class="lm-chart-bullet-track">
            ${bands}
            <div class="lm-chart-bullet-measure" style="${css({ width: fr(value) + '%', background: color })}"
                onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"></div>
            ${targets}
        </div>
        <div class="lm-chart-bullet-axis"><span>${ctx.fmt(lo)}</span><span>${ctx.fmt(hi)}</span></div>
    </div>`;
};

/* ----- heatmap (matrix of coloured cells) ----- */
export const heatmapChart = (m: Model, ctx: RenderCtx): View => {
    const rows = m.series;
    const cols = m.categories.length || (rows[0] ? rows[0].points.length : 0);
    let lo = Infinity;
    let hi = -Infinity;
    for (const s of rows) for (const p of s.points) { if (p.gap) continue; lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    // coloraxis: the two ends of the scale and their colours (unset: the data's own range, a tint of the series colour)
    if (m.coloraxis.min != null) lo = m.coloraxis.min;
    if (m.coloraxis.max != null) hi = m.coloraxis.max;
    const base = (m.series[0] && m.series[0].color) || PALETTES.lemonade[0];
    const baseHex = parseColor(m.coloraxis.maxcolor) ? m.coloraxis.maxcolor : /^#/.test(base) ? base : PALETTES.lemonade[0];
    const lowHex = parseColor(m.coloraxis.mincolor) ? m.coloraxis.mincolor : '#eef2f7';
    const cellColor = (v: number): string => lerpColor(lowHex, baseHex, hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0.5);
    // the row names: as wide as the longest, up to a third of the chart (they wrap past it)
    const fm = ctx.fontMetrics.value || { fontSize: 16, fontFamily: DEFAULT_CHART_FONT, rootFontSize: 16 };
    const rowSpec = fontSpec(m.fonts, 'ylabels', fm, undefined, 0.6875);
    const rowW = m.ylabels ? Math.max(48, Math.min(260, Math.ceil(measureMaxWidth(rows.map((s) => s.name), rowSpec.font, rowSpec.px)) + 14)) : 0;
    // dark text on light cells, white text on dark cells (contrast)
    // (a cell that is mostly see-through shows the surface behind it: the chart's own text colour reads on that)
    const cellText = (rgb: string): string => {
        const c = parseColor(rgb);
        if (c && c[3] < 0.55) return 'var(--lm-chart-text)';
        const lum = c ? 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2] : 255;
        return lum > 150 ? '#2b2f36' : '#ffffff';
    };
    // interleave a row label + its cells per row (grid auto-flows row by row)
    const hl = ctx.heatHover.value;
    const cell = (s: NormSeries, ri: number, ci: number): View => {
        const p = s.points[ci];
        if (!p || p.gap) return html`<div class="lm-chart-heat-cell" data-empty="true"></div>`;
        const bg = cellColor(p.value);
        const onHover = (e: MouseEvent): void => {
            ctx.heatHover.value = { r: ri, c: ci };
            ctx.showTip(e, (m.categories[ci] != null ? m.categories[ci] + ' · ' : '') + s.name, [{ name: '', value: ctx.fmt(p.value), color: bg, raw: p.value, data: p.data }]);
        };
        // dim cells that are NOT in the hovered row or column
        const dimmed = hl && hl.r !== ri && hl.c !== ci ? 'true' : false;
        return html`<div class="lm-chart-heat-cell" style="${css({ background: bg, color: cellText(bg) })}"
            data-dim="${dimmed}"
            onmousemove="${onHover}" ontouchstart="${onHover}"
            onmouseleave="${() => { ctx.hideTip(); ctx.heatHover.value = null; }}"
            onclick="${() => ctx.fire({ ...p, name: s.name }, rows.indexOf(s), ci)}">${m.labels ? html`<span>${p.label || ctx.fmt(p.value)}</span>` : false}</div>`;
    };
    const gridChildren = rows.flatMap((s, ri) =>
        [html`<div class="lm-chart-heat-rowlabel" data-on="${hl && hl.r === ri ? 'true' : false}">${s.name}</div>` as View].concat(
            Array.from({ length: cols }, (_, ci) => cell(s, ri, ci))));
    // the scale (the ruler): the colour bar with a mark at each round value
    // between its two ends — under the grid, or upright at its right
    const side = m.coloraxis.position;
    const upright = side === 'right';
    const marks = ((): number[] => {
        const inside = niceExtent(lo, hi, upright ? 4 : 5).ticks.filter((t) => t > lo + (hi - lo) * 0.14 && t < hi - (hi - lo) * 0.14);
        return [lo, ...inside, hi];
    })();
    const at = (v: number): number => (hi > lo ? ((v - lo) / (hi - lo)) * 100 : 50);
    // (a value the chart's format leaves blank — a zero, say — still names its end of the scale)
    const markText = (v: number): string => ctx.fmt(v) || String(Math.round(v * 100) / 100);
    // (upright: as wide as its longest mark)
    const marksW = upright ? Math.ceil(measureMaxWidth(marks.map(markText), rowSpec.font, rowSpec.px)) + 24 : 0;
    const scale = side === 'none' ? false : html`<div class="lm-chart-heat-scale" data-side="${side}" style="${upright ? css({ minWidth: marksW }) : false}">
        <span class="lm-chart-heat-bar" style="${css({ background: 'linear-gradient(to ' + (upright ? 'top' : 'right') + ',' + cellColor(lo) + ',' + cellColor(hi) + ')' })}">${
            // a division across the bar at each mark between its two ends
            marks.slice(1, -1).map((v) => html`<span class="lm-chart-heat-div" style="${upright ? css({ bottom: at(v) + '%' }) : css({ left: at(v) + '%' })}"></span>`)
        }</span>
        <span class="lm-chart-heat-marks">${marks.map((v, i) => html`<span class="lm-chart-heat-mark"
            data-end="${i === 0 ? 'lo' : i === marks.length - 1 ? 'hi' : false}"
            style="${upright ? css({ bottom: at(v) + '%' }) : css({ left: at(v) + '%' })}">${markText(v)}</span>`)}</span>
    </div>`;
    return html`<div class="lm-chart-heat" data-scale="${side}"
        style="${css({ '--lm-chart-cell-radius': m.borderRadius != null ? m.borderRadius + 'px' : undefined, '--lm-heat-label-w': 'min(' + rowW + 'px, 34%)' })}">
        <div class="lm-chart-heat-main">
            <div class="lm-chart-heat-grid" style="${css({ gridTemplateColumns: 'var(--lm-heat-label-w) repeat(' + cols + ', 1fr)' })}">${gridChildren}</div>
            ${upright ? scale : false}
        </div>
        <div class="lm-chart-heat-xaxis" data-off="${m.xlabels ? false : 'true'}" style="${upright ? css({ paddingRight: marksW + 14 }) : false}">${Array.from({ length: cols }, (_, ci) =>
            html`<div class="lm-chart-cat" data-on="${hl && hl.c === ci ? 'true' : false}"><span class="lm-chart-cat-label">${m.categories[ci] != null ? m.categories[ci] : ''}</span></div>`)}</div>
        ${upright ? false : scale}
    </div>`;
};


/* ----- treemap: squarified rectangles, sized by value (HTML divs) ----- */
/** The groups of a treemap whose points carry `parent`: one per parent in
 *  order of appearance, its leaves' indices and its colour — the series'
 *  own when given, else the palette by group index. Empty = a flat treemap. */
export const treemapGroups = (m: Model): Array<{ name: string; color: string; leaves: number[] }> => {
    const s = m.series[0];
    if (!s || !s.points.some((p) => !p.gap && p.parent)) return [];
    const groups: Array<{ name: string; color: string; leaves: number[] }> = [];
    s.points.forEach((p, i) => {
        if (p.gap || p.value <= 0) return;
        const name = p.parent || '';
        let g = groups.find((x) => x.name === name);
        if (!g) {
            // a series colour applies to every group (Excel's single colour)
            const own = s.color !== m.palette[0] ? s.color : m.palette[groups.length % m.palette.length];
            g = { name, color: own, leaves: [] };
            groups.push(g);
        }
        g.leaves.push(i);
    });
    return groups;
};

export const treemapChart = (m: Model, ctx: RenderCtx): View => {
    const all = m.series[0] ? m.series[0].points : [];
    const groups = treemapGroups(m);
    const tile = (p: NormPoint, i: number, r: { x: number; y: number; w: number; h: number; pct?: number }, bg: string, title: string, dimKey: string): View => {
        const tip = (e: MouseEvent): void => ctx.showTip(e, title, [{ name: '', value: ctx.fmt(p.value) + (r.pct != null ? ' (' + r.pct + '%)' : ''), color: bg, raw: p.value, data: p.data }]);
        const big = r.w > 11 && r.h > 9; // only label tiles with room
        return html`<div class="lm-chart-treemap-tile"
            data-dim="${ctx.hover.value && ctx.hover.value !== dimKey ? 'true' : false}"
            style="${css({ left: r.x + '%', top: r.y + '%', width: r.w + '%', height: r.h + '%', background: bg, color: textOn(bg) })}"
            onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"
            onclick="${() => ctx.fire({ ...p }, 0, i)}">
            ${big ? html`<span class="lm-chart-treemap-label">
                <span class="lm-chart-treemap-name">${p.name}</span>
                ${m.labels ? html`<span class="lm-chart-treemap-val">${ctx.fmt(p.value)}</span>` : false}
            </span>` : false}
        </div>`;
    };
    if (!groups.length) {
        // flat: every point a tile, squarified over the whole box; tiles
        // hidden from the legend (keyed as the pie's slices) drop out
        const pts = all.filter((p, i) => !p.gap && p.value > 0 && !ctx.isHidden(p.name || '#' + i));
        const total = pts.reduce((sum, p) => sum + p.value, 0) || 1;
        const rects = squarify(pts.map((p) => p.value), 0, 0, 100, 100);
        return html`<div class="lm-chart-treemap">${rects.map((r) => {
            const p = pts[r.i];
            return tile(p, all.indexOf(p), { ...r, pct: Math.round((p.value / total) * 100) }, p.color, p.name || '', p.name || '#' + r.i);
        })}</div>`;
    }
    // grouped (points with `parent`, Excel's two-level treemap): the groups
    // are squarified first by their leaves' sum, then each group's leaves
    // inside its box under a header band naming the parent. Leaves take the
    // group colour unless they carry their own; a group hidden from the
    // legend drops out and the rest re-flow.
    const shown = groups.filter((g) => !ctx.isHidden(g.name));
    const sums = shown.map((g) => g.leaves.reduce((sum, i) => sum + all[i].value, 0));
    const grand = sums.reduce((a, b) => a + b, 0) || 1;
    const boxes = squarify(sums, 0, 0, 100, 100);
    return html`<div class="lm-chart-treemap" data-grouped="true">${boxes.map((b) => {
        const g = shown[b.i];
        const dim = ctx.hover.value && ctx.hover.value !== g.name ? 'true' : false;
        const leaves = g.leaves.map((i) => all[i]);
        const rects = squarify(leaves.map((p) => p.value), 0, 0, 100, 100);
        const groupPct = Math.round((sums[b.i] / grand) * 100);
        const headTip = (e: MouseEvent): void => ctx.showTip(e, g.name, [{ name: '', value: ctx.fmt(sums[b.i]) + ' (' + groupPct + '%)', color: g.color }]);
        return html`<div class="lm-chart-treemap-group" data-dim="${dim}"
            style="${css({ left: b.x + '%', top: b.y + '%', width: b.w + '%', height: b.h + '%', background: g.color, color: textOn(g.color) })}">
            <div class="lm-chart-treemap-head"
                onmousemove="${headTip}" ontouchstart="${headTip}" onmouseleave="${ctx.hideTip}">${g.name}</div>
            <div class="lm-chart-treemap-leaves">${rects.map((r) => {
                const p = leaves[r.i];
                const bg = p.owncolor || g.color;
                return tile(p, g.leaves[r.i], { ...r, pct: Math.round((p.value / sums[b.i]) * 100) }, bg, g.name + ' · ' + (p.name || ''), g.name);
            })}</div>
        </div>`;
    })}</div>`;
};

/* ----- sparkline: a tiny, axisless, chrome-free chart for inline use ----- */
export const sparkline = (m: Model, ctx: RenderCtx): View => {
    const vis = m.series.filter((s) => !ctx.isHidden(s.name));
    const isBar = m.type === 'bar' || m.type === 'stackedbar';
    let lo = Infinity; let hi = -Infinity;
    for (const s of vis) for (const p of s.points) if (p && !p.gap) { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }
    if (!Number.isFinite(lo)) { lo = 0; hi = 1; }
    if (isBar) { lo = Math.min(lo, 0); hi = Math.max(hi, 0); }
    if (hi <= lo) hi = lo + 1;
    const yf = (v: number): number => 100 - ((v - lo) / (hi - lo)) * 100;

    if (isBar) {
        const s = vis[0];
        const pts = s ? s.points : [];
        const zero = yf(0);
        return html`<div class="lm-chart-spark" data-kind="bar">
            <div class="lm-chart-spark-bars">${pts.map((p) => {
                const v = p && !p.gap ? p.value : 0;
                const top = Math.min(yf(v), zero);
                const h = Math.abs(yf(v) - zero);
                return html`<span class="lm-chart-spark-slot"><span class="lm-chart-spark-bar" data-neg="${v < 0 ? 'true' : false}"
                    style="${css({ top: top + '%', height: Math.max(h, 1) + '%', background: (s && s.color) || PALETTES.lemonade[0] })}"></span></span>`;
            })}</div>
            ${m.labels && s ? html`<span class="lm-chart-spark-val">${ctx.fmt(s.points.length ? s.points[s.points.length - 1].value : 0)}</span>` : false}
        </div>`;
    }

    const n = m.categories.length || (vis[0] ? vis[0].points.length : 0);
    const xf = (i: number): number => (n <= 1 ? 0 : (i / (n - 1)) * 100);
    const areas: View[] = [];
    const paths: View[] = [];
    let endDot: View | false = false;
    let endVal = 0;
    for (const s of vis) {
        const seg: Array<[number, number]> = [];
        for (let i = 0; i < s.points.length; i++) { const p = s.points[i]; if (p && !p.gap) seg.push([xf(i), yf(p.value)]); }
        if (!seg.length) continue;
        const d = s.step ? stepPath(seg, s.step === 'mid') : s.smooth ? smoothPath(seg) : polyPath(seg);
        if (s.type === 'area' || m.type === 'stackedarea') {
            areas.push(html`<path class="lm-chart-spark-area" d="${d + ' L ' + seg[seg.length - 1][0].toFixed(2) + ',100 L ' + seg[0][0].toFixed(2) + ',100 Z'}" style="${css({ fill: s.color })}" />`);
        }
        paths.push(html`<path class="lm-chart-spark-path" d="${d}" style="${css({ stroke: s.color })}" />`);
        const last = seg[seg.length - 1];
        endDot = html`<span class="lm-chart-spark-dot" style="${css({ left: last[0].toFixed(2) + '%', top: last[1].toFixed(2) + '%', background: s.color })}"></span>`;
        const lp = [...s.points].reverse().find((p) => p && !p.gap);
        endVal = lp ? lp.value : 0;
    }
    return html`<div class="lm-chart-spark" data-kind="line">
        <svg class="lm-chart-spark-svg" viewBox="0 0 100 100" preserveAspectRatio="none">${areas}${paths}</svg>
        ${endDot}
        ${m.labels ? html`<span class="lm-chart-spark-val">${ctx.fmt(endVal)}</span>` : false}
    </div>`;
};

/* ----- word cloud: spiral-placed words, font size ∝ √value (SVG text) ----- */
export const wordcloudChart = (m: Model, ctx: RenderCtx): View => {
    const pts = (m.series[0] ? m.series[0].points : []).filter((p) => !p.gap && p.value > 0 && p.name);
    if (!pts.length) return html`<div class="lm-chart-cloud"></div>`;
    const total = pts.reduce((s, p) => s + p.value, 0) || 1;
    let lo = Infinity;
    let hi = -Infinity;
    for (const p of pts) { lo = Math.min(lo, p.value); hi = Math.max(hi, p.value); }
    // font size ∝ √value (perceived area tracks the value) in scene units
    const fs = pts.map((p) => 5 + (hi > lo ? Math.sqrt((p.value - lo) / (hi - lo)) : 0.5) * 9);
    // estimated word boxes — SVG text never reflows, so width ≈ chars × size × 0.6
    const bw = pts.map((p, i) => Math.max(2, p.name.length) * fs[i] * 0.6);
    const bh = fs.map((s) => s * 1.15);

    // greedy spiral, largest first: walk an Archimedean spiral stretched 2:1
    // (matching the scene) out from the centre until the box collides with
    // nothing already placed — same scheme as packedbubble, rects for circles
    const n = pts.length;
    const order = pts.map((_, i) => i).sort((a, b) => pts[b].value - pts[a].value);
    const cx = new Array(n).fill(100);
    const cy = new Array(n).fill(50);
    const placed: number[] = [];
    for (const i of order) {
        if (placed.length) {
            for (let t = 0; t < 4000; t++) {
                const ang = t * 0.3;
                const rad = t * 0.04;
                const x = 100 + rad * 2 * Math.cos(ang);
                const y = 50 + rad * Math.sin(ang);
                const ok = placed.every((j) => Math.abs(x - cx[j]) >= (bw[i] + bw[j]) / 2 + 1
                    || Math.abs(y - cy[j]) >= (bh[i] + bh[j]) / 2 + 0.6);
                if (ok) { cx[i] = x; cy[i] = y; break; }
            }
        }
        placed.push(i);
    }
    // recentre + scale the cloud to fill the 200×100 scene (capped so a
    // lone short word does not blow up to the full box height); the cap
    // is generous — a small cloud should still spread into the container
    let x0 = Infinity;
    let x1 = -Infinity;
    let y0 = Infinity;
    let y1 = -Infinity;
    for (let i = 0; i < n; i++) {
        x0 = Math.min(x0, cx[i] - bw[i] / 2); x1 = Math.max(x1, cx[i] + bw[i] / 2);
        y0 = Math.min(y0, cy[i] - bh[i] / 2); y1 = Math.max(y1, cy[i] + bh[i] / 2);
    }
    const fit = Math.min(3, 196 / (x1 - x0 || 1), 94 / (y1 - y0 || 1));
    const mx = (x0 + x1) / 2;
    const my = (y0 + y1) / 2;

    const words = pts.map((p, i) => {
        const pct = Math.round((p.value / total) * 100);
        const tip = (e: MouseEvent): void => ctx.showTip(e, p.name,
            [{ name: '', value: ctx.fmt(p.value) + ' (' + pct + '%)', color: p.color }]);
        return html`<text class="lm-chart-cloud-word"
            x="${(100 + (cx[i] - mx) * fit).toFixed(2)}" y="${(50 + (cy[i] - my) * fit).toFixed(2)}"
            font-size="${(fs[i] * fit).toFixed(2)}"
            text-anchor="middle" dominant-baseline="central"
            style="${css({ fill: p.color })}"
            onmousemove="${tip}" ontouchstart="${tip}" onmouseleave="${ctx.hideTip}"
            onclick="${() => ctx.fire({ ...p }, 0, i)}">${p.name}</text>`;
    });
    return html`<div class="lm-chart-cloud">
        <svg class="lm-chart-cloud-svg" viewBox="0 0 200 100" aria-hidden="true">${words}</svg>
    </div>`;
};

/* ----- packed bubble (greedy spiral circle-packing; groups = series) ----- */
export const packedbubbleChart = (m: Model, ctx: RenderCtx): View => {
    const vis = m.series.filter((s) => !ctx.isHidden(s.name));
    const items = vis.flatMap((s) => s.points
        .map((p, i) => ({ p, s, i }))
        .filter((e) => !e.p.gap && e.p.value > 0));
    const n = items.length;
    if (!n) return html`<div class="lm-chart-pie-core"></div>`;

    // radius: area ∝ value, normalized so the bubbles fill ~42% of the box
    const total = items.reduce((s, e) => s + e.p.value, 0) || 1;
    const k = Math.sqrt((100 * 100 * 0.42) / Math.PI / total);
    const rs = items.map((e) => Math.max(1.5, k * Math.sqrt(e.p.value)));

    // greedy spiral packing, largest first: walk an Archimedean spiral out
    // from the centre until the candidate spot collides with nothing
    const order = items.map((_, i) => i).sort((a, b) => rs[b] - rs[a]);
    const cx = new Array(n).fill(50);
    const cy = new Array(n).fill(50);
    const placed: number[] = [];
    for (const i of order) {
        if (placed.length) {
            for (let t = 0; t < 3000; t++) {
                const ang = t * 0.35;
                const rad = 0.5 + t * 0.04;
                const x = 50 + rad * Math.cos(ang);
                const y = 50 + rad * Math.sin(ang);
                const ok = placed.every((j) => {
                    const dx = x - cx[j];
                    const dy = y - cy[j];
                    const min = rs[i] + rs[j] + 0.4;
                    return dx * dx + dy * dy >= min * min;
                });
                if (ok) { cx[i] = x; cy[i] = y; break; }
            }
        }
        placed.push(i);
    }
    // recentre + scale the cluster to fill the 0..100 box
    let lo = Infinity; let hi = -Infinity;
    for (let i = 0; i < n; i++) {
        lo = Math.min(lo, cx[i] - rs[i], cy[i] - rs[i]);
        hi = Math.max(hi, cx[i] + rs[i], cy[i] + rs[i]);
    }
    const fit = 96 / (hi - lo || 1);
    const mid = (lo + hi) / 2;
    const px = (v: number): number => 50 + (v - mid) * fit;

    // hovering a bubble highlights its whole series/cluster (ctx.hover is
    // the same state the legend uses, so both paths dim the other groups)
    const bubbles = items.map((e, i) => {
        const dim = ctx.hover.value && ctx.hover.value !== e.s.name ? 'true' : false;
        const hot = ctx.hover.value === e.s.name ? 'true' : false;
        const tip = (ev: MouseEvent): void => {
            if (ctx.hover.value !== e.s.name) ctx.hover.value = e.s.name;
            ctx.showTip(ev, e.p.name || e.s.name,
                [{ name: e.s.name, value: ctx.fmt(e.p.value), color: e.s.color }]);
        };
        return html`<circle class="lm-chart-pack" cx="${px(cx[i]).toFixed(2)}" cy="${px(cy[i]).toFixed(2)}" r="${(rs[i] * fit).toFixed(2)}"
            style="${css({ fill: e.s.color, stroke: e.s.color, animationDelay: Math.min(i * 14, 560) + 'ms' })}"
            data-dim="${dim}" data-hot="${hot}"
            onmousemove="${tip}" ontouchstart="${tip}"
            onmouseleave="${() => { ctx.hideTip(); if (ctx.hover.value === e.s.name) ctx.hover.value = null; }}"
            onclick="${() => ctx.fire(e.p, m.series.indexOf(e.s), e.i)}" />`;
    });
    // translucent HC-style fills → dark text reads on every series colour
    const labels = m.labels ? items.map((e, i) => {
        if (rs[i] * fit < 6 || !e.p.name) return false as const;
        return html`<span class="lm-chart-pack-label" style="${css({
            left: px(cx[i]).toFixed(2) + '%', top: px(cy[i]).toFixed(2) + '%',
        })}">${e.p.name}</span>`;
    }) : [];

    return html`<div class="lm-chart-pie-core">
        <div class="lm-chart-pie-area">
            <svg class="lm-chart-pie" viewBox="0 0 100 100" aria-hidden="true">${bubbles}</svg>
            ${labels}
        </div>
    </div>`;
};
