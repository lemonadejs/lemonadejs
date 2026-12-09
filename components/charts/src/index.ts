/**
 * A chart component for LemonadeJS v6. One component draws 35 chart types,
 * selected by the `type` prop, from a single data definition: `series` and
 * `categories`. Everything else is a plain prop.
 *
 * ```js
 * const categories = ['Jan', 'Feb', 'Mar'];
 * const series = [
 *     { name: 'Product A', data: [3, 5, 2] },
 *     { name: 'Product B', data: [1, 2, 4] },
 * ];
 *
 * html`<${Charts} type="bar" title="Sales" categories="${categories}" series="${series}" />`;
 * ```
 *
 * ### Chart types
 *
 * | Family | `type` |
 * |---|---|
 * | Bars and columns | `bar`, `stackedbar`, `histogram`, `pareto`, `waterfall`, `bullet`, `lollipop`, `dumbbell`, `columnrange` |
 * | Lines and areas | `line`, `stackedarea`, `streamgraph`, `arearange` |
 * | Parts of a whole | `pie`, `funnel`, `pyramid`, `treemap`, `sunburst`, `icicle`, `pictogram` |
 * | Radial | `radar`, `radialbar`, `polararea`, `gauge` |
 * | Points and distributions | `scatter`, `bubble`, `packedbubble`, `boxplot`, `heatmap` |
 * | Financial | `candlestick`, `ohlc` |
 * | Flows and relations | `sankey`, `chord`, `arcdiagram`, `network` |
 * | Text | `wordcloud` |
 *
 * A treemap whose points carry `parent` (`{ name, parent, value }`, one per
 * leaf) groups them as Excel does: the groups are laid out first, each
 * with a header band naming the parent, and the leaves inside; a group's
 * leaves share its colour (the palette by group, or the series `color` for
 * all) unless a leaf has its own, and the legend lists the groups. Without
 * `parent` the treemap is flat and the legend lists the tiles.
 * A donut is a `pie` with `innerradius`. An area chart is a `line` with `area`.
 * Pie slices take a `bordercolor` per point (`{ name, value, color,
 * bordercolor }`), with the series `bordercolor` as the fallback and its
 * `borderwidth` (px, default 1; 0 = no border); unset, a thin
 * surface-coloured seam separates the slices.
 * A `pie` with several series draws one ring per series, the first
 * outermost (a solid pie keeps a disc in the middle); slice k of every
 * ring shares colour k, the legend lists the slices once, and the
 * tooltip names the ring.
 *
 * ### Data
 *
 * A series is `{ name, data, color? }`. Each entry of `data` is one point:
 *
 * - a number, one per category: `[3, 5, 2]`
 * - a tuple: `[x, y]` for scatter, `[x, y, z]` for bubble, `[low, high]` for
 *   the range types, `[open, high, low, close]` (or `[high, low, close]`)
 *   for candlestick and ohlc, `[min, q1, median, q3, max]` for boxplot, or
 *   the raw sample of any other size and the box is computed (Excel's
 *   exclusive median method)
 * - an object: `{ name, value, color? }` for slices, `{ from, to, value }`
 *   for sankey, chord and arcdiagram links, `{ name, parent, value }` for
 *   sunburst and icicle
 * - `null`, a gap in a line
 *
 * A series can set its own `type` (`bar`, `line`, `area` or `scatter`) to
 * build a combo chart, and `axis: 'right'` to use a secondary y-axis.
 * `color` is the fill and `bordercolor` the outline, with `borderwidth`
 * (px, default 1): on bars the outline (`color: 'transparent'` draws hollow
 * bars), on lines the line and the marker ring while the markers keep
 * `color` as their fill, on scatter the point outline. Line
 * series take `width`, `dashed` (`true`, `'dashed'`, `'dotted'` or
 * `'dashdot'`), `markers`, `markersize`, `marker` and `connectgaps`, and a
 * `trendline`: `'linear'`, `'exponential'`, `'logarithmic'`, `'power'`,
 * `'polynomial'` (`order`) or `'movingAverage'` (`period`), as a type or
 * `{ type, order?, period?, color?, dashed?, width? }`. Any series takes
 * `labels` (its value labels, overriding the chart `labels`; unset =
 * follow the chart).
 *
 * A waterfall styles its bars by kind: `positive` (the increases),
 * `negative` and `total` on the series, each `{ color, border: { color,
 * width } }`. A kind's missing fields take the series' own `color`,
 * `bordercolor` and `borderwidth`; an unset colour takes the
 * `--lm-chart-up`, `-down` or `-total` token; a point's own `color` and
 * `bordercolor` win. `totals` lists the indices of the total points, drawn
 * from zero to their own value — the total, as in Excel; a null total takes
 * the running sum — with the running sum continuing from them. Its legend
 * is one entry per kind (`name`: "Increase", "Decrease", "Total" by
 * default), informative only, all three whatever the data holds.
 *
 * A candlestick or ohlc styles its candles the same way: `positive` (close
 * > open) and `negative` (close <= open, as in Excel) on the series, each `{ color, border: { color,
 * width } }` — the body's `color` (unset: the `--lm-chart-up` / `-down`
 * token), its outline `border.color` (unset: the body) and `border.width`
 * (default 1). The wick (the high–low line) takes the series' `bordercolor`,
 * unset the outline; an ohlc, with no fill, draws its lines in the outline
 * colour. Excel's look is `bordercolor: '#000', positive: { color: '#fff',
 * border: { color: '#000' } }, negative: { color: '#000' }`.
 *
 * Fills (an area, a stacked area, a filled radar, a range band) are
 * translucent by default (0.16; stacked 0.85). `fillopacity` (0–1) on the
 * chart sets them all, and a series' own `fillopacity` wins for it; the
 * CSS variable `--lm-chart-fill-opacity` carries the value.
 *
 * `marker` (line, radar and scatter points) is a filled `'circle'`, `'square'`,
 * `'triangle'` or `'diamond'`, or a stroked `'x'`, `'plus'`, `'dash'` or
 * `'star'` (the Excel asterisk, plus and x together): no fill, drawn in
 * `bordercolor` (else `color`), `borderwidth` px wide (at least 1.5; 2
 * without a `bordercolor`). `markersize` is the radius in px. Unset, scatter
 * series cycle circle, diamond, square, triangle. A radar series keeps its
 * small vertex dots until it asks for markers (`markers: true`, a `marker`
 * or a `markersize`), and `markers: false` hides them; its polygon takes
 * `bordercolor` as the stroke and `color` as the fill, like a line.
 *
 * ### Features
 *
 * - Legend that shows and hides series, hover tooltip, shared tooltip with
 *   a crosshair
 * - Value labels, axis titles and number formatting: prefix, suffix,
 *   compact notation, decimals or a custom formatter
 * - Category, datetime and linear x-axes; logarithmic, reversed, fixed-step
 *   and secondary y-axes; trendlines
 * - Histogram binning by count (`bins`, default Sturges' rule) or by a
 *   fixed width from the minimum (`binwidth`); Excel's bins, closed on the
 *   right — `[28, 33]`, `(33, 38]`… — a boundary value counts in the lower
 * - Reference lines, reference bands and annotations pinned to data points
 * - Zoom by drag selection, a navigator strip and drilldown with a breadcrumb
 * - Sparkline mode for inline charts, and a toolbar with CSV download
 * - Four built-in palettes, or your own colors
 * - Responsive: the width is fluid and the chart follows its container
 *   through CSS and the SVG viewBox, with no resize listeners
 * - Accessible: a text summary and a hidden data table for screen readers,
 *   and animations that respect reduced motion
 *
 * ### Title, legend and axes
 *
 * `title`, `subtitle`, `legend`, `xaxis`, `yaxis` and `y2axis` take an
 * object that groups the text with its font:
 *
 * ```js
 * title: { text: 'Sales', font: { size: 35, color: '#595959' } },
 * subtitle: { text: '2026', font: { italic: true } },
 * legend: { position: 'bottom', title: 'Products', font: { size: 12 }, titlefont: { bold: true } },
 * xaxis: { title: 'Month', titlefont: { size: 13 }, font: { size: 12, color: '#595959' } },
 * yaxis: { title: 'Revenue', font: { size: 12 } },
 * y2axis: { labels: false },               // hide the right-axis tick labels
 * ```
 *
 * A font is `{ size, color, family, bold, italic }`; `size` is px when a
 * number, or any CSS length as a string. On an axis, `font` styles its tick
 * labels and `titlefont` its title. The axes are physical: `xaxis` is the
 * bottom one, `yaxis` the left and `y2axis` the right, which falls back to
 * the `yaxis` fonts. With `horizontal` the categories are on `yaxis` and
 * the values on `xaxis`; the category column fits the longest name, up to
 * 150px (a longer name wraps to two lines when every name fits in two and
 * the rows have the height, else it ends in an ellipsis).
 * `legend: { show: false }` hides the legend, and
 * `labels: false` on an axis hides its tick labels and frees their space
 * (the gridlines, the title and the scale stay). The left and right value
 * axes are as wide as their longest tick label, measured in its font
 * (44px and 40px at least: `--lm-chart-gutter` and `--lm-chart-gutter-r`).
 * When a plot is too short (or a horizontal one too narrow) for its tick
 * labels, the auto scale takes fewer, wider steps, one per 72px up the axis
 * (100px across); the gridlines go with them and zero stays.
 * `ymin`/`ymax`/`ystep` keep their ticks.
 *
 * `grid` on `xaxis` styles the vertical lines and on `yaxis` the
 * horizontal ones: `{ show, color, width, dash }`, with `dash` `'dashed'`,
 * `'dotted'` or `'dashdot'` (drawn dashed). On a value axis `show: false`
 * hides the lines and keeps the zero line and the ticks, and `show: true`
 * overrides `gridlines: false`. A category axis has no lines by default; a
 * `grid` on it draws one at each category boundary. With `horizontal` the
 * categories are on `yaxis`. The fields are the CSS variables
 * `--lm-chart-xgrid-color`, `-width` and `-style` (and `ygrid`).
 *
 * In vertical charts, scatter and bubble included, the `axis: 'right'`
 * series use the right axis (`y2axis`, whose `reverse` and fonts fall back
 * to `yaxis`) on a scale of their own, its ticks aligned to the gridlines.
 * When every visible series is on the right, stacked included, only the
 * right axis is drawn: the left one, its title and its gutter go.
 *
 * A vertical `stackedbar` stacks per axis: series on the left axis form
 * one stack and series on the right another, side by side in each
 * category, each on its own scale. A series with its own `type`
 * (`'line'`, `'area'`) is drawn as that type on its axis, not stacked; a
 * `stackedbar` with such a series is drawn vertically (`horizontal` is
 * ignored, as in any bar/line combo). With `stackmode: 'percent'` each
 * axis' stack sums to 100%, so a lone bar series on the right fills its
 * column.
 *
 * In horizontal bars the `axis: 'right'` series (the secondary axis) get
 * a value axis of their own at the top, configured by `x2axis` (`title`,
 * `titlefont`, `font`, `labels`, `reverse`; fonts fall back to `xaxis`).
 * Its ticks share the bottom axis' gridlines, and an axis with no visible
 * series is not drawn: only secondary series show only the top axis.
 * Mirrored bars, and stacks that mix both axes, have no secondary axis (a
 * stack sums on one axis, a pyramid shares one centred at zero): every
 * series uses the bottom one. A stack whose series are all secondary is a
 * single stack on the top axis.
 *
 * The radar's radial axis is `raxis`: `min`/`max` and `step` set the scale
 * and the ring spacing (else 0 to a nice maximum, 4 rings), `reverse` puts
 * the maximum at the centre, `labels: false` hides the category labels
 * (`font` styles them), `ticks` shows the ring values always (`true`) or
 * never (`false`; unset, they follow the chart `labels`; `tickfont`), and
 * `grid` and `spokes` style the rings and the spokes like a grid
 * (`{ show, color, width, dash }`; variables `--lm-chart-rgrid-*` and
 * `--lm-chart-rspokes-*`, fonts `--lm-chart-rlabels-*` and `--lm-chart-rticks-*`).
 *
 * `reverse: true` reverses an axis, physically like the rest:
 * `yaxis.reverse` (or `yreverse`) makes the values grow downwards, or with
 * `horizontal` runs the categories bottom to top (the Excel default);
 * `xaxis.reverse` runs the categories right to left, or with `horizontal`
 * (and on a continuous or scatter x) makes the values grow leftwards. The
 * waterfall keeps its running total in data order, trendlines are fitted
 * in data order and mirrored, and click indices stay data indices.
 *
 * The plain forms still work: `title: 'Sales'`, `legend: false`, and the
 * flat `legendposition`, `legendtitle`, `xtitle`, `ytitle` and `y2title`.
 * When both are given, the object wins.
 *
 * Each font field is the CSS variable `--lm-chart-<el>-size`, `-color`,
 * `-family`, `-weight` or `-style`, for `<el>` = `title`, `subtitle`,
 * `legend`, `legendtitle`, `xtitle`, `ytitle`, `y2title`, `xlabels`,
 * `ylabels` or `y2labels`, so a stylesheet can set them too.
 *
 * ### Figures, labels and scales set by the caller
 *
 * A bar takes its point's own `color` over its series' (one series, a
 * colour per category), and `legend: { items: 'points' }` then lists the
 * categories, each in its colour, instead of the one series.
 *
 * `legend.maxsize` is how far the legend grows before it scrolls: its
 * height above or below the plot (64px by default), its width beside it;
 * `'none'` shows every entry, as a printed chart needs.
 *
 * `headerrow: { title, values, font }` writes a second figure for each
 * category: a row above the columns, or a column beside horizontal bars,
 * one value per category in the order of `categories`.
 *
 * `stacktotals` writes the sum of each stack past its end (not on a 100%
 * stack). `stackreverse` makes the first series end the stack (the top of
 * a column) instead of starting it; the legend keeps its order.
 *
 * `labelfont` is the font of the value labels (`--lm-chart-values-*`), and
 * a series' `labelcolor` the colour of its own, e.g. white or near-black
 * against the segment a stacked label sits in.
 *
 * On a value axis, `format: (n) => string` writes the ticks, apart from
 * `valueformat`: an axis in plain numbers under labels with a unit.
 *
 * Under the columns, `xaxis.labelmode` lays the category labels out:
 * `'auto'` (flat when they fit, else wrapped or angled), `'horizontal'`,
 * `'rotated'` (45°), `'vertical'` (90°), `'staggered'` (two rows) or
 * `'wrap'` (as many lines as needed). A forced layout shows the label
 * whole; `truncate` cuts it with an ellipsis. `labelstep` shows every
 * n-th label. `labelarea` is the share of the chart the labels take, in
 * percent: of its height on `xaxis`, of its width on `yaxis` with
 * `horizontal` (the names wrap in it).
 *
 * In the tooltip, `tooltipvalueformat: (n, row) => string` prints the
 * value (the exact one, say, where the label is rounded) and
 * `tooltipnote: (row) => string` adds a muted line under a row. `row` is
 * `{ name, value, color, raw, data }`: `raw` the number and `data` the
 * entry of `series[].data` as it was given, so a point can carry what the
 * note needs (`{ value: 31, count: 56, base: 180 }`).
 *
 * Pie: `slicelabels: { value, position, names, center }` — `value` is
 * `'percent'` (the share of the ring) or `'value'` (the slice's own,
 * formatted); `position` is `'auto'` (a chip on the big slices, the name
 * outside), `'inside'` (on the slice, no chip, no connector) or
 * `'outside'` (on a connector); `names: false` leaves the names to the
 * legend; `center: false` hides the total in a donut.
 *
 * Gauge: `gauge: { solid, startangle, endangle, thickness, ticks }` —
 * `solid` is a filled arc with no needle and no tick ring; the angles are
 * in degrees, 0 up, clockwise (default -135 to 135); `thickness` is a
 * percentage of the radius; `ticks` is `'all'`, `'ends'` (the two bounds
 * under the ends of the arc) or `'none'`. `colorstops: [{ value, color }]`
 * colours the value by threshold, blended between two stops.
 *
 * Heatmap: `coloraxis: { min, max, mincolor, maxcolor }` sets the ends of
 * the colour scale and their colours (unset: the data's range and a tint
 * of the series colour). The row names take the width of the longest, up
 * to a third of the chart, and wrap.
 *
 * ### Updating
 *
 * The chart is derived from its props. Assign a new array to `series` or
 * `categories`, or change any other prop, and the chart updates. Mutating
 * an array in place does not trigger an update.
 */

/*
 * Implementation notes
 *
 * index.ts owns the component: state, legend, tooltip, export and dispatch.
 * model.ts holds the data shapes and normalize(); helpers.ts the math and
 * geometry; cartesian.ts, radial.ts, extras.ts, flow.ts and hierarchy.ts
 * the renderers, plain (model, ctx) => View functions wired through
 * RenderCtx.
 *
 * bar and stackedbar render as HTML and CSS (flex columns, percentage
 * heights, the mechanism <Progress> uses for its linear bar): the browser
 * reflows them and nothing is recomputed on resize. The SVG types scale
 * through the viewBox for the same reason.
 *
 * The scene is one reactive `model` derived from the props: only the
 * bindings that depend on a changed prop rebuild, and there is no
 * imperative chart object to keep in sync.
 */

import { component, css, html, mount, unsafe, type View } from 'lemonadejs';
import {
    categoryCount, fontsOf, fontVars, isStrokeMarker, markerStroke, gridVars, normalize, radialGridVars, type NormKind, reverseCategories, outline, textOf, type Annotation, type ChartAxis, type ChartLegend, type ChartRAxis, type ChartText, type ChartFontMetrics, type ChartFont, type ChartHeaderRow, type ChartSliceLabels, type ChartGauge, type ChartColorStop, type ChartColorAxis, type ChartOptions, type ChartSeries, type Model,
    type NormPoint, type NormSeries, type PlotBand, type PlotLine, type RenderCtx, type TipRow,
} from './model';
import { compact, DEFAULT_CHART_FONT, docRootFontPx, plain } from './helpers';
import { bars, boxplotChart, lollipopChart, ohlcChart, rangeChart, waterfallChart } from './cartesian';
import { funnelChart, gaugeChart, pie, polarareaChart, radarChart, radialbarChart } from './radial';
import { bulletChart, heatmapChart, packedbubbleChart, pictogramChart, scatterChart, sparkline, treemapChart, treemapGroups, waffleChart, wordcloudChart } from './extras';
import { arcChart, chordChart, networkChart, sankeyChart } from './flow';
import { icicleChart, sunburstChart } from './hierarchy';

export { PALETTES } from './model';
export type { ChartPoint, ChartSeries, PlotBand, PlotLine, Annotation, ChartFont, ChartText, ChartLegend, ChartAxis, ChartGrid, ChartRAxis, WaterfallKind, ChartHeaderRow, ChartSliceLabels, ChartGauge, ChartColorStop, ChartColorAxis, TipRow } from './model';

/* ------------------------------------------------------------------ *
 *  The component                                                      *
 * ------------------------------------------------------------------ */

export const Charts = component('charts', {
    type: 'bar',             // bar | stackedbar | line | stackedarea | streamgraph | pie | scatter | bubble | radar | radialbar | polararea | gauge | funnel | pyramid | waterfall | bullet | lollipop | dumbbell | histogram | heatmap | candlestick | ohlc | boxplot | arearange | columnrange | treemap | sunburst | icicle | sankey | chord | arcdiagram | network | packedbubble | pareto | wordcloud | pictogram (aka pictorial/isotype/waffle)
    series: Array,           // [{ name, data, color? }]; pie: one ring per series (the first outermost)
    categories: Array,       // x-axis labels (bar/stacked) / slice names (pie)
    title: null,             // heading above the plot: string | { text, font }
    titleposition: '',       // '' above the plot | 'bottom'
    subtitle: null,          // muted line under the title: string | { text, font }
    legendtitle: '',         // heading of the legend (or legend.title)
    xtype: '',               // '' category | 'datetime' | 'linear' (continuous x for line/area)
    xformat: Function,       // (x) => string; custom x-axis tick label (datetime/linear)
    xtitle: '',              // x-axis title (or xaxis.title)
    ytitle: '',              // y-axis (left) title (or yaxis.title)
    y2title: '',             // secondary y-axis (right) title (or y2axis.title)
    xaxis: Object,           // bottom axis { title?, titlefont?, font?, labels?, grid?, reverse? } — font = its tick labels; labels: false hides them; grid = its vertical lines
    yaxis: Object,           // left axis { title?, titlefont?, font?, labels?, grid?, reverse? } — grid = the horizontal lines
    y2axis: Object,          // right axis { title?, titlefont?, font?, labels?, reverse? } (falls back to yaxis fonts and reverse)
    x2axis: Object,          // top axis of horizontal bars (the axis: 'right' series) { title?, titlefont?, font?, labels?, reverse? } (falls back to xaxis fonts)
    raxis: Object,           // radar: the radial axis { min?, max?, step?, reverse?, labels?, font?, ticks?, tickfont?, grid?, spokes? }
    fillopacity: Number,     // opacity (0–1) of the fills: areas, filled radar, range bands (unset = 0.16, stacked 0.85); a series' own fillopacity wins
    markers: true,           // line/area: show point markers
    smooth: false,           // line/area: smooth (spline) curves
    step: false,             // line/area: step (stairs) — true/'before' or 'mid'
    area: false,             // line type: fill the area under the line
    toolbar: false,          // show a small toolbar with a CSV download button
    zoom: false,             // bar/line: drag-select along x to zoom in (reset button)
    navigator: false,        // bar/line: overview strip below with a draggable x-window
    sparkline: false,        // tiny axisless/chrome-free inline chart (line/area/bar)
    gridlines: true,         // show horizontal y-gridlines
    valueprefix: '',         // unit prefix on values (e.g. '$')
    valuesuffix: '',         // unit suffix on values (e.g. ' USD')
    labelrotation: Number,   // x-label angle in deg; positive slants down-left, negative down-right, both hang below the axis (unset = fitted to the measured labels: flat when they fit, wrapped to 2 lines in columns wider than 80px, else angled 45°, showing every k-th label when even angled ones would touch; 0 never rotates)
    legend: null,            // show the legend (default on): boolean | { show?, position?, title?, font?, titlefont? }
    legendposition: '',      // '' auto | 'top' | 'bottom' | 'left' | 'right' (or legend.position)
    labels: true,            // value labels: on bars, % on slices, the value above every line/area/scatter point (set false to hide); on horizontal bars the value scale leaves room for the label past the longest bar
    endlabels: false,        // line: the series name at each line's end instead of the legend
    horizontal: false,       // bar/stacked: horizontal bars (categories on the y-axis)
    mirror: false,           // horizontal bars: population pyramid — series[0] grows leftward, abs labels
    tooltip: true,           // styled hover tooltip following the cursor
    sharedtooltip: true,     // bar/stacked: hover a column → all series + crosshair
    animate: true,           // CSS entrance/update animation (reduced-motion aware)
    stackmode: 'normal',     // stackedbar only: 'normal' | 'percent' (100%-stacked; a line/area series on the same axis plots its raw values on the 0–100% scale, e.g. a % target; put other values on the right axis)
    innerradius: 0,          // pie: donut hole as a fraction (0–0.9) or percent (10–90); ring thickness = radius × (1 − innerradius)
    borderradius: null,      // corner rounding: donut segment corners / heatmap cells; default = subtle per-type value
    ymin: Number,            // bar/stacked: force the y-axis lower bound (auto if unset)
    ymax: Number,            // bar/stacked: force the y-axis upper bound (auto if unset)
    ylog: false,             // logarithmic y-axis (positive values only)
    ystep: Number,           // distance between the y ticks (auto if unset)
    yreverse: false,         // reverse the y (left) axis: values grow downwards; horizontal bars: first category at the bottom (or yaxis.reverse)
    xmin: Number,            // scatter/bubble: force the x-axis lower bound (auto if unset)
    xmax: Number,            // scatter/bubble: force the x-axis upper bound (auto if unset)
    bins: Number,            // histogram only: bin count (unset = Sturges' rule)
    binwidth: Number,        // histogram only: fixed bin width from the minimum (wins over bins; at most 200 bins)
    plotlines: Array,        // reference lines [{ value, color?, label?, dashed?, axis? }]
    plotbands: Array,        // reference bands [{ from, to, color?, label?, axis? }]
    annotations: Array,      // callouts [{ x, y, text, color? }] pinned to data points
    palette: 'lemonade',     // built-in palette: lemonade | classic | category10 | material
    colors: Array,           // custom palette (overrides `palette`)
    height: 0,               // plot height in px (width is always fluid); default 320
    icon: '',                // pictogram: preset ('person'|'square'|'circle'|'capsule'|'star'|'heart') or an SVG path
    columns: Number,         // pictogram: glyphs across one row (default 10)
    iconcount: Number,       // pictogram: total glyphs per row (0 = one row of `columns`; e.g. 100 = a waffle grid)
    total: Number,           // pictogram: the value that fills every glyph (default 100 = percentages)
    valueformat: Function,   // (n) => string; override the default compact formatter
    compact: true,           // compact numbers (1.2k/3.4M); false = full numbers
    thousands: false,        // group full numbers with separators (1,234) when not compact
    decimals: Number,        // fixed decimal places (unset = auto)
    tooltipformat: Function, // ({ title, rows }) => string | { html }; custom tooltip body (a string is text; { html } is trusted markup; '' shows none)
    tooltipvalueformat: Function, // (n, row) => string; the value in the tooltip (unset = as the value labels); row = { name, value, color, raw, data }
    labeloverlap: false,     // value labels may be written over each other (default: a label that would fall on one already written is not shown)
    tooltipcontainer: '',    // '' the tooltip lives in the chart (cut by a container that clips it) | 'body': in a layer over the page, never cut, kept inside the window
    tooltipnote: Function,   // (row) => string; a muted line under a tooltip row (row.data = the entry of series[].data behind it)
    labelfont: Object,       // the value labels' font { size?, color?, family?, bold?, italic? }
    headerrow: Object,       // bars: a row of figures above the columns (beside the rows when horizontal) { title?, values, font? } — one value per category
    stacktotals: false,      // stackedbar: the total of each stack at its end (not on a 100% stack)
    totalformat: Function,   // (n) => string; the text of a stack total (unset = as the value labels)
    stackreverse: false,     // stackedbar: the first series ends the stack (top / right) instead of starting it; the legend keeps its order
    slicelabels: Object,     // pie: { value?: 'percent' | 'value', position?: 'auto' | 'inside' | 'outside', names?, center? }
    gauge: Object,           // gauge: { solid?, startangle?, endangle?, thickness?, ticks?: 'all' | 'ends' | 'none' }
    colorstops: Array,       // gauge: [{ value, color }] the colour of the value by threshold, interpolated between two stops
    coloraxis: Object,       // heatmap: the colour scale { min?, max?, mincolor?, maxcolor? }
    drilldown: Object,       // { [category|slice]: { series, categories?, type?, title? } }
    onpointclick: Function,  // (point, { seriesIndex, pointIndex }) on bar/slice click
    onlegendclick: Function, // (key, visible) when a legend entry is toggled
    ondrilldown: Function,   // (key, depth) after descending into a drilldown level
    ondrillup: Function,     // (depth) after climbing back up via the breadcrumb
}, (props, { state, computed, onMount, onUnmount }) => {
    /* ----- drilldown: a stack of sub-chart frames the user has drilled into ---- */
    interface DrillFrame { label: string; def: Partial<ChartOptions>; }
    const drillPath = state<DrillFrame[]>([]);

    /** The whole scene as one derived value — rebuilds when any prop changes.
     *  When drilled in, the deepest frame's data/title overrides the base; every
     *  downstream consumer (bars, pie, a11y, toolbar) then sees the sub-chart. */
    const model = computed(() => {
        const base: ChartOptions = baseOptions();
        const path = drillPath.value;
        if (!path.length) return normalize(base);
        const top = path[path.length - 1];
        // the sub-chart keeps the base typography unless its own title/subtitle carry a font
        const sub = normalize({
            ...base,
            type: top.def.type != null ? top.def.type : base.type,
            categories: top.def.categories != null ? top.def.categories : [],
            series: top.def.series != null ? top.def.series : [],
            title: top.def.title != null ? top.def.title : top.label,
            subtitle: top.def.subtitle != null ? top.def.subtitle : '',
        });
        return { ...sub, fonts: { ...fontsOf(base), ...sub.fonts } };
    });
    /** Per-axis grid: pure CSS (variables + category-line switches on the root). */
    const grid = computed(() => {
        const g = gridVars(props.xaxis.value, props.yaxis.value);
        return { ...g, vars: { ...g.vars, ...radialGridVars(props.raxis.value) } };
    });
    /** Assemble the loose props into one options bag (shared base for drilldown). */
    function baseOptions(): ChartOptions { return {
        type: props.type.value,
        series: props.series.value as ChartSeries[],
        categories: props.categories.value as string[],
        title: props.title.value as string | ChartText,
        titleposition: props.titleposition.value,
        subtitle: props.subtitle.value as string | ChartText,
        legendtitle: props.legendtitle.value,
        xtype: props.xtype.value,
        xtitle: props.xtitle.value,
        ytitle: props.ytitle.value,
        y2title: props.y2title.value,
        xaxis: props.xaxis.value as ChartAxis,
        yaxis: props.yaxis.value as ChartAxis,
        y2axis: props.y2axis.value as ChartAxis,
        x2axis: props.x2axis.value as ChartAxis,
        raxis: props.raxis.value as ChartRAxis,
        fillopacity: props.fillopacity.value as number,
        markers: props.markers.value,
        smooth: props.smooth.value,
        step: props.step.value as boolean | 'before' | 'mid',
        area: props.area.value,
        gridlines: props.gridlines.value,
        valueprefix: props.valueprefix.value,
        valuesuffix: props.valuesuffix.value,
        labelrotation: props.labelrotation.value as number,
        legend: props.legend.value as boolean | string | ChartLegend,
        legendposition: props.legendposition.value,
        labels: props.labels.value,
        endlabels: props.endlabels.value,
        horizontal: props.horizontal.value,
        mirror: props.mirror.value,
        tooltip: props.tooltip.value,
        sharedtooltip: props.sharedtooltip.value,
        stackmode: props.stackmode.value,
        innerRadius: props.innerradius.value as number,
        borderradius: props.borderradius.value as number | null,
        ymin: props.ymin.value as number,
        ymax: props.ymax.value as number,
        ylog: props.ylog.value,
        ystep: props.ystep.value as number,
        yreverse: props.yreverse.value,
        xmin: props.xmin.value as number,
        xmax: props.xmax.value as number,
        bins: props.bins.value as number,
        binwidth: props.binwidth.value as number,
        plotlines: props.plotlines.value as PlotLine[],
        plotbands: props.plotbands.value as PlotBand[],
        annotations: props.annotations.value as Annotation[],
        palette: props.palette.value,
        colors: props.colors.value as string[],
        height: props.height.value,
        icon: props.icon.value,
        columns: props.columns.value as number,
        iconcount: props.iconcount.value as number,
        total: props.total.value as number,
        labelfont: props.labelfont.value as ChartFont,
        headerrow: props.headerrow.value as ChartHeaderRow,
        stacktotals: props.stacktotals.value,
        totalformat: props.totalformat.value as (n: number) => unknown,
        stackreverse: props.stackreverse.value,
        slicelabels: props.slicelabels.value as ChartSliceLabels,
        gauge: props.gauge.value as ChartGauge,
        colorstops: props.colorstops.value as ChartColorStop[],
        coloraxis: props.coloraxis.value as ChartColorAxis,
    }; }

    /** Drill into the sub-chart registered for `key`, if any; returns whether it drilled. */
    const tryDrill = (key: string): boolean => {
        const map = props.drilldown.value as Record<string, Partial<ChartOptions>> | undefined;
        const entry = map && key ? map[key] : undefined;
        if (!entry || !Array.isArray(entry.series)) return false;
        drillPath.value = [...drillPath.value, { label: key, def: entry }];
        zoomRange.value = null; hidden.value = []; kb.value = null; // sub-chart starts clean
        props.ondrilldown?.(key, drillPath.value.length);
        return true;
    };
    /** Pop the drill stack back to `level` frames (0 = top level). */
    const drillTo = (level: number): void => {
        if (level >= drillPath.value.length) return;
        drillPath.value = drillPath.value.slice(0, level);
        zoomRange.value = null; hidden.value = []; kb.value = null;
        props.ondrillup?.(drillPath.value.length);
    };

    const fire = (point: NormPoint, seriesIndex: number, pointIndex: number): void => {
        // a click on a point that has a drilldown entry descends instead of just firing
        const key = point.name || model.value.categories[pointIndex] || '';
        tryDrill(key);
        props.onpointclick?.(point, { seriesIndex, pointIndex });
    };

    /** Format a value: `valueformat` wins, else compact/plain + decimals + units. */
    const fmt = (n: number): string => {
        const f = props.valueformat.value as ((n: number) => unknown) | undefined;
        if (typeof f === 'function') return String(f(n));
        const dec = props.decimals.value as number | undefined;
        const core = props.compact.value !== false
            ? compact(n, dec)
            : plain(n, dec, props.thousands.value === true);
        return String(props.valueprefix.value || '') + core + String(props.valuesuffix.value || '');
    };

    /* ----- cursor-following tooltip (one shared overlay, state-driven) ----- */
    interface Tip { title: string; rows: TipRow[]; x: number; y: number; below: boolean; }
    const tip = state<Tip | null>(null);
    const hoverCol = state<number | null>(null); // highlighted column (shared tooltip)

    /** Place the tip at the cursor/touch, clamped to stay inside the chart bounds. */
    const showTip = (e: MouseEvent, title: string, rows: TipRow[]): void => {
        if (!model.value.tooltip) return;
        const root = (e.currentTarget as Element).closest('.lm-chart');
        if (!root) return;
        const t = (e as MouseEvent & { touches?: Array<{ clientX: number; clientY: number }> }).touches;
        const cx = t && t[0] ? t[0].clientX : e.clientX;
        const cy = t && t[0] ? t[0].clientY : e.clientY;
        // tooltipcontainer 'body': the tip is placed in the window's own
        // coordinates, in a layer that no container of the chart can clip
        if (bodyTips()) {
            ensureTipLayer(root);
            const half = 70;
            tip.value = { title, rows, x: Math.max(half, Math.min(cx, window.innerWidth - half)), y: cy, below: cy < 56 };
            queueMicrotask(fitTipToWindow);
            return;
        }
        const r = root.getBoundingClientRect();
        // a scaled chart (transform: scale on an ancestor): the pointer is in
        // painted pixels, the tip is placed in the chart's own layout pixels
        const ow = (root as HTMLElement).offsetWidth;
        const k = ow > 0 && r.width > 0 ? r.width / ow : 1;
        const x = (cx - r.left) / k;
        const y = (cy - r.top) / k;
        // keep the (centered) pill off the left/right walls; flip below near the top
        const clampedX = Math.max(64, Math.min(x, r.width / k - 64));
        tip.value = { title, rows, x: clampedX, y, below: y < 44 };
    };
    /* the layer over the page (tooltipcontainer 'body'): one per chart, made on its first tooltip */
    let tipLayer: HTMLElement | null = null;
    let tipMount: { unmount: () => void } | null = null;
    const bodyTips = (): boolean => props.tooltipcontainer.value === 'body' && typeof document !== 'undefined' && !!document.body;
    const ensureTipLayer = (root: Element): void => {
        if (tipLayer) return;
        const layer = document.createElement('div');
        layer.className = 'lm-chart-tiplayer';
        // the tip keeps the chart's font and its tooltip colours
        if (typeof getComputedStyle === 'function') {
            const cs = getComputedStyle(root);
            layer.style.fontFamily = cs.fontFamily;
            layer.style.fontSize = cs.fontSize;
            for (const v of ['--lm-chart-tip-bg', '--lm-chart-tip-text']) {
                const val = cs.getPropertyValue(v);
                if (val) layer.style.setProperty(v, val.trim());
            }
        }
        document.body.appendChild(layer);
        tipLayer = layer;
        tipMount = mount(() => html`<div class="lm-chart-tiphost">${tooltip}</div>`, layer) as unknown as { unmount: () => void };
    };
    /** Once drawn, a tip that would leave the window is moved back inside it (and under the pointer near the top). */
    const fitTipToWindow = (): void => {
        const el = tipLayer && tipLayer.querySelector('.lm-chart-tooltip');
        const tp = tip.value;
        if (!el || !tp) return;
        const r = el.getBoundingClientRect();
        if (!(r.width > 0)) return;
        let dx = 0;
        if (r.left < 6) dx = 6 - r.left;
        else if (r.right > window.innerWidth - 6) dx = window.innerWidth - 6 - r.right;
        const below = tp.below || r.top < 6;
        if (dx !== 0 || below !== tp.below) tip.value = { ...tp, x: tp.x + dx, below };
    };
    onUnmount(() => {
        if (tipMount) tipMount.unmount();
        if (tipLayer && tipLayer.parentNode) tipLayer.parentNode.removeChild(tipLayer);
        tipLayer = null;
        tipMount = null;
    });

    const hideTip = (): void => {
        if (tip.value) tip.value = null;
        if (hoverCol.value != null) hoverCol.value = null;
    };

    /* ----- interactive legend state ----- */
    // keys of series/slices the user has toggled off; the highlighted key
    const hidden = state<string[]>([]);
    const hover = state<string | null>(null);
    const isHidden = (key: string): boolean => hidden.value.includes(key);

    // zoom-to-explore: a category-index window into the data + the live drag fraction
    const zoomRange = state<[number, number] | null>(null);
    const zsel = state<{ a: number; b: number } | null>(null);
    // heatmap row/column cross-highlight
    const heatHover = state<{ r: number; c: number } | null>(null);
    /** arc diagram plot aspect (W/H), measured once when the plot attaches */
    const arcAspect = state<number | null>(null);
    /** the chart's computed font, for the measured value-axis gutters. Read
     *  once after mount: no prop sets the root font (only page CSS does), so
     *  neither a prop change nor a resize can change it. Left null (the
     *  defaults the renderers assume) when it matches them, so a default
     *  chart does not render twice. */
    const fontMetrics = state<ChartFontMetrics | null>(null);
    onMount((node) => {
        const el = node as HTMLElement;
        if (!el || !el.isConnected || typeof getComputedStyle !== 'function') return;
        const cs = getComputedStyle(el);
        const fm: ChartFontMetrics = {
            fontSize: parseFloat(cs.fontSize) > 0 ? parseFloat(cs.fontSize) : 16,
            fontFamily: cs.fontFamily || DEFAULT_CHART_FONT,
            rootFontSize: docRootFontPx(el.ownerDocument),
        };
        const bare = (f: string): string => f.replace(/["'\s]/g, '');
        if (fm.fontSize !== 16 || fm.rootFontSize !== 16 || bare(fm.fontFamily) !== bare(DEFAULT_CHART_FONT)) fontMetrics.value = fm;
    });
    /** The plot's px size, for the layouts that depend on it. A renderer
     *  that reads it registers what it derives from it (ctx.fit); a
     *  ResizeObserver on the chart re-measures the plot, and the chart
     *  re-renders only when that derived answer changes, not on every px.
     *  No ResizeObserver (jsdom, SSR): no size, the size-free layout. */
    const plot = { w: 0, h: 0 };
    const plotRev = state(0);
    let fitKey: ((w: number, h: number) => string) | null = null;
    let fitAt = '';
    let fitQueued = false;
    let chartEl: HTMLElement | null = null;
    let observer: ResizeObserver | null = null;
    // the layouts already tried since the chart last changed size: a
    // re-render can move the plot edges itself (a gutter widening for an
    // angled label narrows the columns, which changes the labels again), and
    // two layouts that each ask for the other would re-render for ever
    let fitSeen: string[] = [];
    const settle = (): void => {
        // a re-render can move the plot edges itself (gutters, label rows):
        // re-measure until the answer holds (bounded, so it cannot oscillate)
        for (let i = 0; i < 3 && fitKey && chartEl; i++) {
            const cols = chartEl.querySelector('.lm-chart-cols');
            if (!cols) return;
            // layout pixels (offsetWidth), not the painted box: inside a
            // scaled container (transform: scale) the two differ, and the
            // text the plot is fitted to is measured in layout pixels
            const r = cols.getBoundingClientRect();
            const box = cols as HTMLElement;
            plot.w = box.offsetWidth > 0 ? box.offsetWidth : r.width;
            plot.h = box.offsetHeight > 0 ? box.offsetHeight : r.height;
            const next = fitKey(plot.w, plot.h);
            if (next === fitAt) return;
            // a layout seen twice since the last resize is a cycle: keep this one
            if (fitSeen.filter((k) => k === next).length >= 2) return;
            fitSeen.push(next);
            plotRev.value++;
        }
    };
    /* value labels that would be written over one another: the first stays,
       the one that would fall on it is not shown (labeloverlap: true shows
       them all). Read from the drawn chart, so it runs after every draw and
       every resize. */
    let rootEl: HTMLElement | null = null;
    const declutter = (): void => {
        if (!rootEl) return;
        const els = Array.from(rootEl.querySelectorAll('.lm-chart-value, .lm-chart-point-label, .lm-chart-stacktotal')) as HTMLElement[];
        for (const el of els) if (el.hasAttribute('data-crowded')) el.removeAttribute('data-crowded');
        if (props.labeloverlap.value === true) return;
        const kept: DOMRect[] = [];
        for (const el of els) {
            if (!el.textContent) continue;
            const r = el.getBoundingClientRect();
            if (!(r.width > 0 && r.height > 0)) continue;
            // (a hair of contact is not an overlap)
            if (kept.some((k) => r.left < k.right - 1 && r.right > k.left + 1 && r.top < k.bottom - 1 && r.bottom > k.top + 1)) el.setAttribute('data-crowded', 'true');
            else kept.push(r);
        }
    };
    onMount((node) => { rootEl = node as HTMLElement; declutter(); });
    onUnmount(() => { rootEl = null; });
    onMount((node) => {
        if (typeof ResizeObserver === 'undefined') return;
        chartEl = node as HTMLElement;
        observer = new ResizeObserver(() => { fitSeen = []; settle(); declutter(); });
        observer.observe(chartEl);
    });
    onUnmount(() => {
        observer?.disconnect();
        observer = null;
        chartEl = null;
    });
    // keyboard navigation: the active column index (cartesian plots), or null
    const kb = state<number | null>(null);
    // navigator strip drag: which edge/body is being dragged + the window at grab
    const navDrag = state<{ mode: 'l' | 'r' | 'm'; a: number; b: number; f0: number } | null>(null);

    const toggle = (key: string): void => {
        const set = hidden.value;
        hidden.value = set.includes(key) ? set.filter((k) => k !== key) : [...set, key];
        props.onlegendclick?.(key, !isHidden(key));
    };

    /* ----- legend (shared by all types) — real <button>s, toggle + highlight --- */
    interface LegendEntry { name: string; color: string; key: string; line: boolean; shape: string; border?: string; width?: number; dot?: string; stroke?: { color: string; width: number }; static?: boolean; }
    const legendEntries = (m: Model): LegendEntry[] => {
        // multi-series radialbar (stacked polar) legends by SERIES like bars;
        // waffle legends by CATEGORY (its cells are palette-partitioned)
        // grouped treemap: one entry per group (its parent name and colour),
        // toggling it; a flat one lists its tiles like the pie's slices
        if (m.type === 'treemap' && treemapGroups(m).length) {
            return treemapGroups(m).map((g) => ({ name: g.name || '—', key: g.name, color: g.color, line: false, shape: '' }));
        }
        // funnel / pyramid: one informative entry per series (Excel names
        // the series, not the slices); its colour, else the first slice's own
        if (m.type === 'funnel' || m.type === 'pyramid') {
            return m.series.map((s) => {
                const p0 = s.points.find((p) => !p.gap);
                const own = s.color !== m.palette[0] ? s.color : (p0 && p0.owncolor) || s.color;
                return { name: s.name, key: s.name, line: false, shape: '', static: true, color: own };
            });
        }
        if (m.type === 'pie' || m.type === 'polararea' || m.type === 'treemap' || (m.type === 'radialbar' && m.series.length < 2)
            || (m.type === 'pictogram' && m.waffle)) {
            const points = m.series[0] ? m.series[0].points : [];
            // slice swatches carry the slice border (point, else series)
            const s0 = m.series[0];
            return points.map((p, i) => ({ name: p.name || '—', color: p.color, key: p.name || '#' + i, line: false, shape: '',
                border: m.type === 'pie' && s0 ? p.bordercolor || s0.bordercolor : '', width: s0 ? s0.borderwidth : 1 }));
        }
        // bars of one series whose legend lists the categories: one
        // informative entry per bar, in its own colour
        if (m.legendpoints && (m.type === 'bar' || m.type === 'stackedbar') && m.series.length === 1) {
            const s0 = m.series[0];
            return s0.points.map((p, i) => ({ name: p.name || (m.categories[i] != null ? m.categories[i] : '—'), key: '#point' + i,
                color: p.owncolor || s0.color, line: false, shape: '', static: true, border: s0.bordercolor, width: s0.borderwidth })).filter((_, i) => !s0.points[i].gap);
        }
        // waterfall: one informative entry per kind of bar (Excel's
        // Increase / Decrease / Total), all three whatever the data holds
        if (m.type === 'waterfall') {
            const s0 = m.series[0];
            if (!s0) return [];
            const kinds: Array<[NormKind, string]> = [[s0.positive, 'var(--lm-chart-up)'], [s0.negative, 'var(--lm-chart-down)'], [s0.total, 'var(--lm-chart-total)']];
            return kinds.map(([k, token]) => ({
                name: k.name, key: '#' + k.name, line: false, shape: '', static: true,
                color: k.color || token,
                border: k.bordercolor || s0.bordercolor,
                width: k.borderwidth != null ? k.borderwidth : s0.borderwidth,
            }));
        }
        // scatter swatches mirror the marker shape (explicit or the cycled
        // default — keep the order in sync with scatterChart's CYCLE)
        const cycle = ['circle', 'diamond', 'square', 'triangle'];
        // scatter base: only 'line' series show a line swatch (the rest are
        // points); radar series are lines whatever their resolved type
        const lineSwatch = (s: NormSeries): boolean => (m.type === 'scatter' ? s.type === 'line' : m.type === 'radar' || s.type !== 'bar');
        // line swatches keep their centre dot, except for a stroked marker
        // (x/plus/dash/star), which replaces it
        const shapeOf = (s: NormSeries, i: number): string =>
            !lineSwatch(s) && m.type === 'scatter' ? s.marker || cycle[i % cycle.length]
                : lineSwatch(s) && isStrokeMarker(s.marker) ? s.marker : '';
        return m.series.filter((s) => s.inlegend).map((s) => {
            const i = m.series.indexOf(s);
            return isStrokeMarker(shapeOf(s, i)) ? {
            name: s.name, key: s.name, line: lineSwatch(s), shape: shapeOf(s, i),
            // a line swatch still draws its line in the line colour
            color: s.bordercolor || s.color,
            stroke: markerStroke(s),
        } : {
            // a line swatch draws the LINE colour (bordercolor when set)
            name: s.name, color: lineSwatch(s) ? s.bordercolor || s.color : s.color, key: s.name,
            line: lineSwatch(s),
            shape: shapeOf(s, i),
            // the outline: bars (hollow bars stay visible) and scatter points
            border: !lineSwatch(s) ? s.bordercolor : '',
            width: s.borderwidth,
            // a line with bordercolor: its marker dot keeps the fill colour
            dot: lineSwatch(s) && s.bordercolor ? s.color : '',
        }; });
    };
    const legend = (m: Model, entries: LegendEntry[]): View | false =>
        html`<div class="lm-chart-legend">${m.legendtitle ? html`<span class="lm-chart-legend-title">${m.legendtitle}</span>` : false}${entries.map(
            (e) => html`<button type="button" class="lm-chart-legend-item"
                data-hidden="${isHidden(e.key) ? 'true' : false}"
                data-dim="${hover.value && hover.value !== e.key ? 'true' : false}"
                data-static="${e.static ? 'true' : false}"
                aria-pressed="${e.static ? false : isHidden(e.key) ? 'false' : 'true'}"
                onclick="${() => { if (!e.static) toggle(e.key); }}"
                onmouseenter="${() => (hover.value = e.key)}"
                onmouseleave="${() => (hover.value = null)}">
                <span class="lm-chart-swatch" data-line="${e.line ? 'true' : false}"
                    data-shape="${e.shape || false}" data-dot="${e.dot ? 'true' : false}"
                    style="${css(e.stroke
                        // stroked shape: no fill; a line swatch keeps its line
                        ? { background: e.line ? e.color : undefined, '--lm-mk-c': e.stroke.color, '--lm-mk-w': Math.min(e.stroke.width, 2) + 'px' }
                        : { background: e.color, '--lm-swatch-dot': e.dot || undefined, '--lm-swatch-line': e.dot ? e.color : undefined,
                            boxShadow: e.line ? undefined : outline(e.border, Math.min(e.width || 1, 3)) })}"></span>
                <span class="lm-chart-legend-name">${e.name}</span>
            </button>`,
        )}</div>`;

    /** Wrap the plotting core with the legend placed per `legendposition`. */
    const layout = (m: Model, core: View): View => {
        const pos = m.legendposition
            || (['pie', 'radar', 'polararea', 'radialbar'].includes(m.type) ? 'right' : 'bottom');
        const noLegend = ['gauge', 'bullet', 'heatmap',
            'candlestick', 'ohlc', 'boxplot', 'arearange', 'columnrange', 'dumbbell',
            'sankey', 'chord', 'arcdiagram', 'network', 'sunburst', 'icicle', 'wordcloud'].includes(m.type)
            // pictogram rows carry their own labels; the WAFFLE variant needs
            // the category legend (its colours aren't labelled anywhere else)
            || (m.type === 'pictogram' && !m.waffle)
            // pie slice names live on the callout labels;
            // the legend only shows when labels are off or a position is
            // explicitly requested (it would duplicate the callouts)
            || (m.type === 'pie' && m.labels && !m.legendposition)
            // pure-line charts with endlabels name each series at its line
            // end instead (cleaner than legend + colour matching)
            || (m.type === 'line' && m.endlabels && !m.legendposition
                && m.series.every((s) => s.type === 'line'));
        const leg = m.legend && !noLegend ? legend(m, legendEntries(m)) : false;
        return html`<div class="lm-chart-content" data-legend="${pos}">
            ${pos === 'top' || pos === 'left' ? leg : false}
            <div class="lm-chart-core">${core}</div>
            ${pos === 'bottom' || pos === 'right' ? leg : false}
        </div>`;
    };

    /* ----- the render context: what the renderer files need from here ----- */
    const ctx: RenderCtx = {
        fmt, showTip, hideTip, isHidden, fire,
        hover, hoverCol, kb, zoomRange, zsel, navDrag, heatHover, arcAspect, fontMetrics,
        plotSize: () => (plotRev.value >= 0 && plot.w > 0 ? { w: plot.w, h: plot.h } : null),
        fit: (key) => {
            fitKey = key;
            fitAt = key(plot.w, plot.h);
            // a prop change can resize the plot without resizing the chart:
            // check once the new render is in the DOM
            if (observer && !fitQueued) {
                fitQueued = true;
                queueMicrotask(() => { fitQueued = false; settle(); });
            }
        },
        zoom: () => props.zoom.value === true,
        navigator: () => props.navigator.value === true,
        xformat: () => props.xformat.value as ((x: number) => unknown) | undefined,
    };

    /** xaxis.reverse on a category x axis: the renderers draw left to right,
     *  so they get the data reversed (and fire() maps the index back). Not
     *  horizontal bars (their x is the value axis, reversed in bars()), nor
     *  the waterfall (its running total depends on the order). */
    const CATEGORY_X = ['bar', 'stackedbar', 'line', 'stackedarea', 'streamgraph', 'histogram', 'pareto',
        'candlestick', 'ohlc', 'boxplot', 'arearange', 'columnrange', 'dumbbell', 'lollipop'];
    const flipsCategories = (m: Model): boolean => {
        if (!m.xreverse || !CATEGORY_X.includes(m.type)) return false;
        // mirror bars()' own decisions (visible series): horizontal only for
        // pure bars; a continuous x (line-only datetime/linear) flips its
        // positions there and must keep its data order (p.x vs index)
        const vis = m.series.filter((s) => !isHidden(s.name));
        const horizontalBars = m.horizontal && vis.every((s) => s.type === 'bar');
        const continuousX = (m.xtype === 'datetime' || m.xtype === 'linear')
            && vis.some((s) => s.type !== 'bar') && vis.every((s) => s.type !== 'bar');
        return !horizontalBars && !continuousX;
    };

    /** True when there is at least one visible, non-zero data point to draw. */
    const hasData = (m: Model): boolean => {
        if (m.type === 'treemap') {
            if (treemapGroups(m).length) return treemapGroups(m).some((g) => !isHidden(g.name));
            const pts = m.series[0] ? m.series[0].points : [];
            return pts.some((p, i) => !p.gap && p.value > 0 && !isHidden(p.name || '#' + i));
        }
        if (m.type === 'pie') {
            // slices are keyed by the first ring's names (shared across rings)
            const first = m.series[0] ? m.series[0].points : [];
            return m.series.some((s) => s.points.some((p, i) =>
                !isHidden((first[i] && first[i].name) || p.name || '#' + i) && p.value !== 0));
        }
        if (m.type === 'gauge' || m.type === 'bullet') return !!(m.series[0] && m.series[0].points[0]);
        // link diagrams need at least one complete positive link
        if (m.type === 'sankey' || m.type === 'chord' || m.type === 'arcdiagram' || m.type === 'network') {
            const pts = m.series[0] ? m.series[0].points : [];
            if (m.type === 'network') return pts.some((p) => !p.gap && (p.name !== '' || (p.from !== '' && p.to !== '')));
            return pts.some((p) => !p.gap && p.from !== '' && p.to !== '' && p.value > 0);
        }
        // any plotted point counts
        if (['scatter', 'bubble', 'radar', 'funnel', 'pyramid', 'waterfall',
            'heatmap', 'candlestick', 'ohlc', 'boxplot', 'arearange', 'columnrange',
            'dumbbell', 'lollipop', 'radialbar', 'polararea', 'treemap',
            'sunburst', 'icicle', 'packedbubble', 'wordcloud', 'pictogram'].includes(m.type)) {
            return m.series.some((s) => !isHidden(s.name) && s.points.some((p) => !p.gap));
        }
        return m.series.some((s) => !isHidden(s.name) && s.points.some((p) => p.value !== 0));
    };

    const empty = (): View => html`<div class="lm-chart-empty">No data</div>`;

    /* ----- accessibility: a summary label + a visually-hidden data table ----- */
    const describeChart = (m: Model): string => {
        const ttl = m.title ? ', titled "' + m.title + '"' : '';
        if (m.type === 'pie') {
            const pts = m.series[0] ? m.series[0].points : [];
            return 'Pie chart' + ttl + ', ' + pts.length + ' slices' + (m.series.length > 1 ? ', ' + m.series.length + ' rings' : '') + '.';
        }
        const ns = m.series.length;
        const nc = m.categories.length;
        return m.type + ' chart' + ttl + ', ' + ns + (ns === 1 ? ' series' : ' series') +
            (nc ? ', ' + nc + ' categories' : '') + '.';
    };
    const dataTable = (m: Model): View => {
        const cols = m.categories.length
            ? m.categories
            : (m.series[0] ? m.series[0].points.map((p, i) => p.name || String(i + 1)) : []);
        if (m.type === 'sankey' || m.type === 'chord' || m.type === 'arcdiagram' || m.type === 'network') {
            const pts = m.series[0] ? m.series[0].points : [];
            return html`<table class="lm-chart-a11y">
                <caption>${m.title || describeChart(m)}</caption>
                <thead><tr><th>From</th><th>To</th><th>Value</th></tr></thead>
                <tbody>${pts.filter((p) => !p.gap && p.from !== '' && p.to !== '').map((p) =>
                    html`<tr><td>${p.from}</td><td>${p.to}</td><td>${fmt(p.value)}</td></tr>`)}</tbody>
            </table>`;
        }
        // multi-series waffles and pies (rings) read as a Series × Category matrix instead
        const nameVal = ['pie', 'funnel', 'treemap', 'polararea', 'radialbar', 'sunburst', 'icicle', 'packedbubble', 'wordcloud', 'pictogram'].includes(m.type)
            && !((m.waffle || m.type === 'pie') && m.series.length > 1);
        const head = nameVal
            ? html`<tr><th>Name</th><th>Value</th></tr>`
            : html`<tr><th>Series</th>${cols.map((c) => html`<th>${String(c)}</th>`)}</tr>`;
        const body = nameVal
            ? (m.series[0] ? m.series[0].points : []).map((p, i) =>
                html`<tr><td>${p.name || String(i + 1)}</td><td>${fmt(p.value)}</td></tr>`)
            : m.series.map((s) => html`<tr><td>${s.name}</td>${
                cols.map((_, i) => html`<td>${s.points[i] && !s.points[i].gap ? fmt(s.points[i].value) : ''}</td>`)
            }</tr>`);
        return html`<table class="lm-chart-a11y">
            <caption>${m.title || describeChart(m)}</caption>
            <thead>${head}</thead><tbody>${body}</tbody>
        </table>`;
    };

    /* ----- CSV export ----- */
    const toCSV = (m: Model): string => {
        const esc = (s: string): string => (/[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s);
        const lines: string[] = [];
        const ext: Record<string, string[]> = {
            candlestick: ['Open', 'High', 'Low', 'Close'], ohlc: ['Open', 'High', 'Low', 'Close'],
            boxplot: ['Min', 'Q1', 'Median', 'Q3', 'Max'],
            arearange: ['Low', 'High'], columnrange: ['Low', 'High'], dumbbell: ['Low', 'High'],
        };
        if (m.type === 'sankey' || m.type === 'chord' || m.type === 'arcdiagram' || m.type === 'network') {
            lines.push('From,To,Value');
            (m.series[0] ? m.series[0].points : []).filter((p) => !p.gap && p.from !== '' && p.to !== '')
                .forEach((p) => lines.push([p.from, p.to, String(p.value)].map(esc).join(',')));
        } else if (m.type === 'sunburst' || m.type === 'icicle') {
            lines.push('Name,Parent,Value');
            (m.series[0] ? m.series[0].points : []).filter((p) => !p.gap)
                .forEach((p, i) => lines.push([p.name || String(i + 1), p.parent, String(p.value)].map(esc).join(',')));
        } else if (['pie', 'funnel', 'pyramid', 'treemap', 'polararea', 'radialbar', 'packedbubble', 'wordcloud', 'pictogram'].includes(m.type)
            && !((m.waffle || m.type === 'pie') && m.series.length > 1)) {
            lines.push('Name,Value');
            (m.series[0] ? m.series[0].points : []).forEach((p, i) => lines.push(esc(p.name || String(i + 1)) + ',' + p.value));
        } else if (ext[m.type]) {
            lines.push(['Category', ...ext[m.type]].map(esc).join(','));
            (m.series[0] ? m.series[0].points : []).forEach((p, i) =>
                lines.push([m.categories[i] != null ? String(m.categories[i]) : String(i + 1), ...p.extra.map(String)].map(esc).join(',')));
        } else if (m.type === 'gauge' || m.type === 'bullet') {
            lines.push('Name,Value');
            const p = m.series[0] && m.series[0].points[0];
            if (p) lines.push(esc(m.series[0].name) + ',' + p.value);
        } else {
            const cols = m.categories.length ? m.categories.map(String)
                : (m.series[0] ? m.series[0].points.map((p, i) => p.name || String(i + 1)) : []);
            lines.push(['Series', ...cols].map(esc).join(','));
            m.series.forEach((s) => lines.push([s.name, ...cols.map((_, i) =>
                s.points[i] && !s.points[i].gap ? String(s.points[i].value) : '')].map(esc).join(',')));
        }
        return lines.join('\n');
    };
    const downloadCSV = (): void => {
        const m = model.value;
        const blob = new Blob([toCSV(m)], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (m.title || 'chart') + '.csv';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    // SVG export works for the SVG-native types (the svg IS the whole chart)
    const downloadSVG = (e: MouseEvent): void => {
        const root = (e.currentTarget as Element).closest('.lm-chart');
        const svg = root && root.querySelector('svg');
        if (!svg) return;
        const clone = svg.cloneNode(true) as SVGElement;
        clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        const blob = new Blob([new XMLSerializer().serializeToString(clone)], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = (model.value.title || 'chart') + '.svg';
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    const toolbar = (): View | false => {
        if (!props.toolbar.value || props.sparkline.value) return false;
        const svgType = ['pie', 'radar', 'gauge', 'funnel', 'pyramid', 'radialbar', 'polararea',
            'sankey', 'chord', 'arcdiagram', 'sunburst', 'packedbubble', 'wordcloud'].includes(model.value.type);
        return html`<div class="lm-chart-toolbar">
            ${svgType ? html`<button type="button" class="lm-chart-tool" title="Download SVG" onclick="${downloadSVG}">⤓ SVG</button>` : false}
            <button type="button" class="lm-chart-tool" title="Download CSV" onclick="${downloadCSV}">⤓ CSV</button>
        </div>`;
    };

    /* ----- drilldown breadcrumb (only while drilled in) ----- */
    const breadcrumb = (): View | false => {
        const path = drillPath.value;
        if (!path.length || props.sparkline.value) return false;
        const home = textOf(props.title.value) || 'Home';
        return html`<nav class="lm-chart-crumbs" aria-label="Drilldown">
            <button type="button" class="lm-chart-crumb" onclick="${() => drillTo(0)}">${home}</button>
            ${path.map((f, i) => i < path.length - 1
                ? html`<button type="button" class="lm-chart-crumb" onclick="${() => drillTo(i + 1)}"><span class="lm-chart-crumb-sep">›</span>${f.label}</button>`
                : html`<span class="lm-chart-crumb" aria-current="page"><span class="lm-chart-crumb-sep">›</span>${f.label}</span>`)}
        </nav>`;
    };

    /* ----- the cursor-following tooltip overlay ----- */
    const tooltip = (): View | false => {
        const tp = tip.value;
        if (!tp || !model.value.tooltip) return false;
        // custom formatter: returns a string body (newlines preserved)
        const tf = props.tooltipformat.value as ((c: { title: string; rows: TipRow[] }) => unknown) | undefined;
        if (typeof tf === 'function') {
            // a string is text; `{ html }` is markup the caller vouches for
            // (it is written as given: never build it from user input unescaped)
            const body = tf({ title: tp.title, rows: tp.rows });
            const markup = body && typeof body === 'object' && typeof (body as { html?: unknown }).html === 'string' ? (body as { html: string }).html : null;
            if (body == null || body === false || body === '') return false;
            return html`<div class="lm-chart-tooltip" data-below="${tp.below ? 'true' : false}"
                data-custom="true" data-html="${markup != null ? 'true' : false}" style="${css({ left: tp.x, top: tp.y })}">${markup != null ? unsafe(markup) : String(body)}</div>`;
        }
        // the value as the tooltip prints it, and an optional note under the row
        const tvf = props.tooltipvalueformat.value as ((n: number, r: TipRow) => unknown) | undefined;
        const tn = props.tooltipnote.value as ((r: TipRow) => unknown) | undefined;
        const row = (r: TipRow): View => {
            const note = typeof tn === 'function' ? tn(r) : '';
            return html`<div class="lm-chart-tip-row">
                <span class="lm-chart-tip-swatch" style="${css({ background: r.color, boxShadow: outline(r.border) })}"></span>
                ${r.name ? html`<span class="lm-chart-tip-name">${r.name}</span>` : false}
                <span class="lm-chart-tip-value">${typeof tvf === 'function' && r.raw != null ? String(tvf(r.raw, r)) : r.value}</span>
            </div>${note != null && note !== '' ? html`<div class="lm-chart-tip-note">${String(note)}</div>` : false}`;
        };
        return html`<div class="lm-chart-tooltip" data-below="${tp.below ? 'true' : false}"
            style="${css({ left: tp.x, top: tp.y })}">
            ${tp.title ? html`<div class="lm-chart-tip-title">${tp.title}</div>` : false}
            ${tp.rows.map(row)}
        </div>`;
    };

    const sparkHeight = (): number | string => {
        const raw = props.height.value as number | string;
        // percentage height: fill the container (embedding hosts — a jss
        // media box, a dashboard cell — size the wrapper, the chart follows)
        if (typeof raw === 'string' && raw.indexOf('%') !== -1) return raw;
        const h = Number(raw);
        return props.sparkline.value ? (h > 0 ? h : 36) : model.value.height;
    };
    return html`<div class="lm-chart" data-type="${() => model.value.type}"
        data-spark="${() => (props.sparkline.value ? 'true' : false)}"
        role="figure" aria-label="${() => describeChart(model.value)}"
        data-animate="${() => (props.animate.value === false ? false : 'true')}"
        data-xcatgrid="${() => (grid.value.xcat ? 'true' : false)}"
        data-ycatgrid="${() => (grid.value.ycat ? 'true' : false)}"
        data-labelarea="${() => (model.value.xlabelarea != null || model.value.ylabelarea != null ? 'true' : false)}"
        style="${() => css({ height: sparkHeight(), ...fontVars(model.value.fonts), ...grid.value.vars,
            '--lm-chart-fill-opacity': model.value.fillopacity != null ? String(model.value.fillopacity) : undefined,
            '--lm-chart-legend-max': model.value.legendmax || undefined })}">${() => dataTable(model.value)}${toolbar}${breadcrumb}${() => {
        const m = model.value;
        return !props.sparkline.value && (m.title || m.subtitle)
            ? html`<div class="lm-chart-header" data-position="${m.titleposition || false}">
                ${m.title ? html`<div class="lm-chart-title">${m.title}</div>` : false}
                ${m.subtitle ? html`<div class="lm-chart-subtitle">${m.subtitle}</div>` : false}
            </div>`
            : false;
    }}${() => {
        const m = model.value;
        fitKey = null; // the renderer below registers its own, if any
        // (once this draw is in the page: the labels that collide)
        if (props.labeloverlap.value !== true) queueMicrotask(declutter);
        if (props.sparkline.value) return hasData(m) ? sparkline(m, ctx) : empty();
        const t = m.type;
        const flip = flipsCategories(m);
        const n = categoryCount(m);
        const rm = flip ? reverseCategories(m) : m;
        const rctx: RenderCtx = flip ? { ...ctx, fire: (p, si, i) => fire(p, si, n - 1 - i) } : ctx;
        const core = !hasData(m) ? empty()
            : t === 'pie' ? pie(rm, rctx)
                : t === 'scatter' || t === 'bubble' ? scatterChart(rm, rctx)
                    : t === 'sankey' ? sankeyChart(rm, rctx)
                    : t === 'network' ? networkChart(rm, rctx)
                    : t === 'arcdiagram' ? arcChart(rm, rctx)
                    : t === 'chord' ? chordChart(rm, rctx)
                    : t === 'sunburst' ? sunburstChart(rm, rctx)
                    : t === 'icicle' ? icicleChart(rm, rctx)
                    : t === 'packedbubble' ? packedbubbleChart(rm, rctx)
                    : t === 'wordcloud' ? wordcloudChart(rm, rctx)
                    : t === 'radar' ? radarChart(rm, rctx)
                        : t === 'radialbar' ? radialbarChart(rm, rctx)
                            : t === 'polararea' ? polarareaChart(rm, rctx)
                                : t === 'gauge' ? gaugeChart(rm, rctx)
                                    : t === 'funnel' || t === 'pyramid' ? funnelChart(rm, rctx)
                                        : t === 'waterfall' ? waterfallChart(rm, rctx)
                                            : t === 'bullet' ? bulletChart(rm, rctx)
                                                : t === 'lollipop' ? lollipopChart(rm, rctx)
                                                    : t === 'heatmap' ? heatmapChart(rm, rctx)
                                                        : t === 'candlestick' || t === 'ohlc' ? ohlcChart(rm, rctx)
                                                            : t === 'boxplot' ? boxplotChart(rm, rctx)
                                                                : t === 'arearange' || t === 'columnrange' || t === 'dumbbell' ? rangeChart(rm, rctx)
                                                                    : t === 'treemap' ? treemapChart(rm, rctx)
                                                                        : t === 'pictogram' ? (m.waffle ? waffleChart(rm, rctx) : pictogramChart(rm, rctx))
                                                                        : bars(rm, rctx);
        return layout(m, core);
    }}${() => (bodyTips() ? false : tooltip())}</div>`;
});

export default Charts;
