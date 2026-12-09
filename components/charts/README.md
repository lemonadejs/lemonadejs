# `<Charts />` — @lemonadejs/charts

LemonadeJS charts block — 35 chart types from one data definition, responsive with no resize code.

**✓ verified** — 165 contract checks · framework-agnostic · zero dependencies

## Overview

A chart component for LemonadeJS v6. One component draws 35 chart types,
selected by the `type` prop, from a single data definition: `series` and
`categories`. Everything else is a plain prop.

```js
const categories = ['Jan', 'Feb', 'Mar'];
const series = [
    { name: 'Product A', data: [3, 5, 2] },
    { name: 'Product B', data: [1, 2, 4] },
];

html`<${Charts} type="bar" title="Sales" categories="${categories}" series="${series}" />`;
```

### Chart types

| Family | `type` |
|---|---|
| Bars and columns | `bar`, `stackedbar`, `histogram`, `pareto`, `waterfall`, `bullet`, `lollipop`, `dumbbell`, `columnrange` |
| Lines and areas | `line`, `stackedarea`, `streamgraph`, `arearange` |
| Parts of a whole | `pie`, `funnel`, `pyramid`, `treemap`, `sunburst`, `icicle`, `pictogram` |
| Radial | `radar`, `radialbar`, `polararea`, `gauge` |
| Points and distributions | `scatter`, `bubble`, `packedbubble`, `boxplot`, `heatmap` |
| Financial | `candlestick`, `ohlc` |
| Flows and relations | `sankey`, `chord`, `arcdiagram`, `network` |
| Text | `wordcloud` |

A treemap whose points carry `parent` (`{ name, parent, value }`, one per
leaf) groups them as Excel does: the groups are laid out first, each
with a header band naming the parent, and the leaves inside; a group's
leaves share its colour (the palette by group, or the series `color` for
all) unless a leaf has its own, and the legend lists the groups. Without
`parent` the treemap is flat and the legend lists the tiles.
A donut is a `pie` with `innerradius`. An area chart is a `line` with `area`.
Pie slices take a `bordercolor` per point (`{ name, value, color,
bordercolor }`), with the series `bordercolor` as the fallback and its
`borderwidth` (px, default 1; 0 = no border); unset, a thin
surface-coloured seam separates the slices.
A `pie` with several series draws one ring per series, the first
outermost (a solid pie keeps a disc in the middle); slice k of every
ring shares colour k, the legend lists the slices once, and the
tooltip names the ring.

### Data

A series is `{ name, data, color? }`. Each entry of `data` is one point:

- a number, one per category: `[3, 5, 2]`
- a tuple: `[x, y]` for scatter, `[x, y, z]` for bubble, `[low, high]` for
  the range types, `[open, high, low, close]` (or `[high, low, close]`)
  for candlestick and ohlc, `[min, q1, median, q3, max]` for boxplot, or
  the raw sample of any other size and the box is computed (Excel's
  exclusive median method)
- an object: `{ name, value, color? }` for slices, `{ from, to, value }`
  for sankey, chord and arcdiagram links, `{ name, parent, value }` for
  sunburst and icicle
- `null`, a gap in a line

A series can set its own `type` (`bar`, `line`, `area` or `scatter`) to
build a combo chart, and `axis: 'right'` to use a secondary y-axis.
`color` is the fill and `bordercolor` the outline, with `borderwidth`
(px, default 1): on bars the outline (`color: 'transparent'` draws hollow
bars), on lines the line and the marker ring while the markers keep
`color` as their fill, on scatter the point outline. Line
series take `width`, `dashed` (`true`, `'dashed'`, `'dotted'` or
`'dashdot'`), `markers`, `markersize`, `marker` and `connectgaps`, and a
`trendline`: `'linear'`, `'exponential'`, `'logarithmic'`, `'power'`,
`'polynomial'` (`order`) or `'movingAverage'` (`period`), as a type or
`{ type, order?, period?, color?, dashed?, width? }`. Any series takes
`labels` (its value labels, overriding the chart `labels`; unset =
follow the chart).

A waterfall styles its bars by kind: `positive` (the increases),
`negative` and `total` on the series, each `{ color, border: { color,
width } }`. A kind's missing fields take the series' own `color`,
`bordercolor` and `borderwidth`; an unset colour takes the
`--lm-chart-up`, `-down` or `-total` token; a point's own `color` and
`bordercolor` win. `totals` lists the indices of the total points, drawn
from zero to their own value — the total, as in Excel; a null total takes
the running sum — with the running sum continuing from them. Its legend
is one entry per kind (`name`: "Increase", "Decrease", "Total" by
default), informative only, all three whatever the data holds.

A candlestick or ohlc styles its candles the same way: `positive` (close
> open) and `negative` (close <= open, as in Excel) on the series, each `{ color, border: { color,
width } }` — the body's `color` (unset: the `--lm-chart-up` / `-down`
token), its outline `border.color` (unset: the body) and `border.width`
(default 1). The wick (the high–low line) takes the series' `bordercolor`,
unset the outline; an ohlc, with no fill, draws its lines in the outline
colour. Excel's look is `bordercolor: '#000', positive: { color: '#fff',
border: { color: '#000' } }, negative: { color: '#000' }`.

Fills (an area, a stacked area, a filled radar, a range band) are
translucent by default (0.16; stacked 0.85). `fillopacity` (0–1) on the
chart sets them all, and a series' own `fillopacity` wins for it; the
CSS variable `--lm-chart-fill-opacity` carries the value.

`marker` (line, radar and scatter points) is a filled `'circle'`, `'square'`,
`'triangle'` or `'diamond'`, or a stroked `'x'`, `'plus'`, `'dash'` or
`'star'` (the Excel asterisk, plus and x together): no fill, drawn in
`bordercolor` (else `color`), `borderwidth` px wide (at least 1.5; 2
without a `bordercolor`). `markersize` is the radius in px. Unset, scatter
series cycle circle, diamond, square, triangle. A radar series keeps its
small vertex dots until it asks for markers (`markers: true`, a `marker`
or a `markersize`), and `markers: false` hides them; its polygon takes
`bordercolor` as the stroke and `color` as the fill, like a line.

### Features

- Legend that shows and hides series, hover tooltip, shared tooltip with
  a crosshair
- Value labels, axis titles and number formatting: prefix, suffix,
  compact notation, decimals or a custom formatter
- Category, datetime and linear x-axes; logarithmic, reversed, fixed-step
  and secondary y-axes; trendlines
- Histogram binning by count (`bins`, default Sturges' rule) or by a
  fixed width from the minimum (`binwidth`); Excel's bins, closed on the
  right — `[28, 33]`, `(33, 38]`… — a boundary value counts in the lower
- Reference lines, reference bands and annotations pinned to data points
- Zoom by drag selection, a navigator strip and drilldown with a breadcrumb
- Sparkline mode for inline charts, and a toolbar with CSV download
- Four built-in palettes, or your own colors
- Responsive: the width is fluid and the chart follows its container
  through CSS and the SVG viewBox, with no resize listeners
- Accessible: a text summary and a hidden data table for screen readers,
  and animations that respect reduced motion

### Title, legend and axes

`title`, `subtitle`, `legend`, `xaxis`, `yaxis` and `y2axis` take an
object that groups the text with its font:

```js
title: { text: 'Sales', font: { size: 35, color: '#595959' } },
subtitle: { text: '2026', font: { italic: true } },
legend: { position: 'bottom', title: 'Products', font: { size: 12 }, titlefont: { bold: true } },
xaxis: { title: 'Month', titlefont: { size: 13 }, font: { size: 12, color: '#595959' } },
yaxis: { title: 'Revenue', font: { size: 12 } },
y2axis: { labels: false },               // hide the right-axis tick labels
```

A font is `{ size, color, family, bold, italic }`; `size` is px when a
number, or any CSS length as a string. On an axis, `font` styles its tick
labels and `titlefont` its title. The axes are physical: `xaxis` is the
bottom one, `yaxis` the left and `y2axis` the right, which falls back to
the `yaxis` fonts. With `horizontal` the categories are on `yaxis` and
the values on `xaxis`; the category column fits the longest name, up to
150px (a longer name wraps to two lines when every name fits in two and
the rows have the height, else it ends in an ellipsis).
`legend: { show: false }` hides the legend, and
`labels: false` on an axis hides its tick labels and frees their space
(the gridlines, the title and the scale stay). The left and right value
axes are as wide as their longest tick label, measured in its font
(44px and 40px at least: `--lm-chart-gutter` and `--lm-chart-gutter-r`).
When a plot is too short (or a horizontal one too narrow) for its tick
labels, the auto scale takes fewer, wider steps, one per 72px up the axis
(100px across); the gridlines go with them and zero stays.
`ymin`/`ymax`/`ystep` keep their ticks.

`grid` on `xaxis` styles the vertical lines and on `yaxis` the
horizontal ones: `{ show, color, width, dash }`, with `dash` `'dashed'`,
`'dotted'` or `'dashdot'` (drawn dashed). On a value axis `show: false`
hides the lines and keeps the zero line and the ticks, and `show: true`
overrides `gridlines: false`. A category axis has no lines by default; a
`grid` on it draws one at each category boundary. With `horizontal` the
categories are on `yaxis`. The fields are the CSS variables
`--lm-chart-xgrid-color`, `-width` and `-style` (and `ygrid`).

In vertical charts, scatter and bubble included, the `axis: 'right'`
series use the right axis (`y2axis`, whose `reverse` and fonts fall back
to `yaxis`) on a scale of their own, its ticks aligned to the gridlines.
When every visible series is on the right, stacked included, only the
right axis is drawn: the left one, its title and its gutter go.

A vertical `stackedbar` stacks per axis: series on the left axis form
one stack and series on the right another, side by side in each
category, each on its own scale. A series with its own `type`
(`'line'`, `'area'`) is drawn as that type on its axis, not stacked; a
`stackedbar` with such a series is drawn vertically (`horizontal` is
ignored, as in any bar/line combo). With `stackmode: 'percent'` each
axis' stack sums to 100%, so a lone bar series on the right fills its
column.

In horizontal bars the `axis: 'right'` series (the secondary axis) get
a value axis of their own at the top, configured by `x2axis` (`title`,
`titlefont`, `font`, `labels`, `reverse`; fonts fall back to `xaxis`).
Its ticks share the bottom axis' gridlines, and an axis with no visible
series is not drawn: only secondary series show only the top axis.
Mirrored bars, and stacks that mix both axes, have no secondary axis (a
stack sums on one axis, a pyramid shares one centred at zero): every
series uses the bottom one. A stack whose series are all secondary is a
single stack on the top axis.

The radar's radial axis is `raxis`: `min`/`max` and `step` set the scale
and the ring spacing (else 0 to a nice maximum, 4 rings), `reverse` puts
the maximum at the centre, `labels: false` hides the category labels
(`font` styles them), `ticks` shows the ring values always (`true`) or
never (`false`; unset, they follow the chart `labels`; `tickfont`), and
`grid` and `spokes` style the rings and the spokes like a grid
(`{ show, color, width, dash }`; variables `--lm-chart-rgrid-*` and
`--lm-chart-rspokes-*`, fonts `--lm-chart-rlabels-*` and `--lm-chart-rticks-*`).

`reverse: true` reverses an axis, physically like the rest:
`yaxis.reverse` (or `yreverse`) makes the values grow downwards, or with
`horizontal` runs the categories bottom to top (the Excel default);
`xaxis.reverse` runs the categories right to left, or with `horizontal`
(and on a continuous or scatter x) makes the values grow leftwards. The
waterfall keeps its running total in data order, trendlines are fitted
in data order and mirrored, and click indices stay data indices.

The plain forms still work: `title: 'Sales'`, `legend: false`, and the
flat `legendposition`, `legendtitle`, `xtitle`, `ytitle` and `y2title`.
When both are given, the object wins.

Each font field is the CSS variable `--lm-chart-<el>-size`, `-color`,
`-family`, `-weight` or `-style`, for `<el>` = `title`, `subtitle`,
`legend`, `legendtitle`, `xtitle`, `ytitle`, `y2title`, `xlabels`,
`ylabels` or `y2labels`, so a stylesheet can set them too.

### Figures, labels and scales set by the caller

A bar takes its point's own `color` over its series' (one series, a
colour per category), and `legend: { items: 'points' }` then lists the
categories, each in its colour, instead of the one series.

`legend.maxsize` is how far the legend grows before it scrolls: its
height above or below the plot (64px by default), its width beside it;
`'none'` shows every entry, as a printed chart needs.

`headerrow: { title, values, font }` writes a second figure for each
category: a row above the columns, or a column beside horizontal bars,
one value per category in the order of `categories`.

`stacktotals` writes the sum of each stack past its end (not on a 100%
stack). `stackreverse` makes the first series end the stack (the top of
a column) instead of starting it; the legend keeps its order.

`labelfont` is the font of the value labels (`--lm-chart-values-*`), and
a series' `labelcolor` the colour of its own, e.g. white or near-black
against the segment a stacked label sits in.

On a value axis, `format: (n) => string` writes the ticks, apart from
`valueformat`: an axis in plain numbers under labels with a unit.

Under the columns, `xaxis.labelmode` lays the category labels out:
`'auto'` (flat when they fit, else wrapped or angled), `'horizontal'`,
`'rotated'` (45°), `'vertical'` (90°), `'staggered'` (two rows) or
`'wrap'` (as many lines as needed). A forced layout shows the label
whole; `truncate` cuts it with an ellipsis. `labelstep` shows every
n-th label. `labelarea` is the share of the chart the labels take, in
percent: of its height on `xaxis`, of its width on `yaxis` with
`horizontal` (the names wrap in it).

In the tooltip, `tooltipvalueformat: (n, row) => string` prints the
value (the exact one, say, where the label is rounded) and
`tooltipnote: (row) => string` adds a muted line under a row. `row` is
`{ name, value, color, raw, data }`: `raw` the number and `data` the
entry of `series[].data` as it was given, so a point can carry what the
note needs (`{ value: 31, count: 56, base: 180 }`).

Pie: `slicelabels: { value, position, names, center }` — `value` is
`'percent'` (the share of the ring) or `'value'` (the slice's own,
formatted); `position` is `'auto'` (a chip on the big slices, the name
outside), `'inside'` (on the slice, no chip, no connector) or
`'outside'` (on a connector); `names: false` leaves the names to the
legend; `center: false` hides the total in a donut.

Gauge: `gauge: { solid, startangle, endangle, thickness, ticks }` —
`solid` is a filled arc with no needle and no tick ring; the angles are
in degrees, 0 up, clockwise (default -135 to 135); `thickness` is a
percentage of the radius; `ticks` is `'all'`, `'ends'` (the two bounds
under the ends of the arc) or `'none'`. `colorstops: [{ value, color }]`
colours the value by threshold, blended between two stops.

Heatmap: `coloraxis: { min, max, mincolor, maxcolor }` sets the ends of
the colour scale and their colours (unset: the data's range and a tint
of the series colour). The row names take the width of the longest, up
to a third of the chart, and wrap.

### Updating

The chart is derived from its props. Assign a new array to `series` or
`categories`, or change any other prop, and the chart updates. Mutating
an array in place does not trigger an update.

## Install

```bash
npm install @lemonadejs/charts
```

```js
import Charts from '@lemonadejs/charts';
import '@lemonadejs/charts/style.css';
```

## Usage

```js
import { html, mount } from 'lemonadejs';

const App = () => html`<div>
    <${Charts} />
</div>`;

mount(App, document.getElementById('root'));
```

Three deployment forms, one component:

```js
html`<${Charts} />`                       // by value (no registration)
setComponents({ Charts });               // then <Charts /> by name anywhere
createWebComponent(Charts);              // <lm-charts> in plain HTML/any framework
```

## Props

Every declared prop arrives as a **live state** — pass a value for a snapshot or a
state for a two-way live wire. Attribute strings are coerced to the declared type.

| Prop | Type | Default | Description |
|---|---|---|---|
| `type` | string | `"bar"` | bar \| stackedbar \| line \| stackedarea \| streamgraph \| pie \| scatter \| bubble \| radar \| radialbar \| polararea \| gauge \| funnel \| pyramid \| waterfall \| bullet \| lollipop \| dumbbell \| histogram \| heatmap \| candlestick \| ohlc \| boxplot \| arearange \| columnrange \| treemap \| sunburst \| icicle \| sankey \| chord \| arcdiagram \| network \| packedbubble \| pareto \| wordcloud \| pictogram (aka pictorial/isotype/waffle) |
| `series` | array | — | [{ name, data, color? }]; pie: one ring per series (the first outermost) |
| `categories` | array | — | x-axis labels (bar/stacked) / slice names (pie) |
| `title` | any | — | heading above the plot: string \| { text, font } |
| `titleposition` | string | `''` | '' above the plot \| 'bottom' |
| `subtitle` | any | — | muted line under the title: string \| { text, font } |
| `legendtitle` | string | `''` | heading of the legend (or legend.title) |
| `xtype` | string | `''` | '' category \| 'datetime' \| 'linear' (continuous x for line/area) |
| `xformat` | function | — | (x) => string; custom x-axis tick label (datetime/linear) |
| `xtitle` | string | `''` | x-axis title (or xaxis.title) |
| `ytitle` | string | `''` | y-axis (left) title (or yaxis.title) |
| `y2title` | string | `''` | secondary y-axis (right) title (or y2axis.title) |
| `xaxis` | object | — | bottom axis { title?, titlefont?, font?, labels?, grid?, reverse? } — font = its tick labels; labels: false hides them; grid = its vertical lines |
| `yaxis` | object | — | left axis { title?, titlefont?, font?, labels?, grid?, reverse? } — grid = the horizontal lines |
| `y2axis` | object | — | right axis { title?, titlefont?, font?, labels?, reverse? } (falls back to yaxis fonts and reverse) |
| `x2axis` | object | — | top axis of horizontal bars (the axis: 'right' series) { title?, titlefont?, font?, labels?, reverse? } (falls back to xaxis fonts) |
| `raxis` | object | — | radar: the radial axis { min?, max?, step?, reverse?, labels?, font?, ticks?, tickfont?, grid?, spokes? } |
| `fillopacity` | number | — | opacity (0–1) of the fills: areas, filled radar, range bands (unset = 0.16, stacked 0.85); a series' own fillopacity wins |
| `markers` | boolean | `true` | line/area: show point markers |
| `smooth` | boolean | `false` | line/area: smooth (spline) curves |
| `step` | boolean | `false` | line/area: step (stairs) — true/'before' or 'mid' |
| `area` | boolean | `false` | line type: fill the area under the line |
| `toolbar` | boolean | `false` | show a small toolbar with a CSV download button |
| `zoom` | boolean | `false` | bar/line: drag-select along x to zoom in (reset button) |
| `navigator` | boolean | `false` | bar/line: overview strip below with a draggable x-window |
| `sparkline` | boolean | `false` | tiny axisless/chrome-free inline chart (line/area/bar) |
| `gridlines` | boolean | `true` | show horizontal y-gridlines |
| `valueprefix` | string | `''` | unit prefix on values (e.g. '$') |
| `valuesuffix` | string | `''` | unit suffix on values (e.g. ' USD') |
| `labelrotation` | number | — | x-label angle in deg; positive slants down-left, negative down-right, both hang below the axis (unset = fitted to the measured labels: flat when they fit, wrapped to 2 lines in columns wider than 80px, else angled 45°, showing every k-th label when even angled ones would touch; 0 never rotates) |
| `legend` | any | — | show the legend (default on): boolean \| { show?, position?, title?, font?, titlefont? } |
| `legendposition` | string | `''` | '' auto \| 'top' \| 'bottom' \| 'left' \| 'right' (or legend.position) |
| `labels` | boolean | `true` | value labels: on bars, % on slices, the value above every line/area/scatter point (set false to hide); on horizontal bars the value scale leaves room for the label past the longest bar |
| `endlabels` | boolean | `false` | line: the series name at each line's end instead of the legend |
| `horizontal` | boolean | `false` | bar/stacked: horizontal bars (categories on the y-axis) |
| `mirror` | boolean | `false` | horizontal bars: population pyramid — series[0] grows leftward, abs labels |
| `tooltip` | boolean | `true` | styled hover tooltip following the cursor |
| `sharedtooltip` | boolean | `true` | bar/stacked: hover a column → all series + crosshair |
| `animate` | boolean | `true` | CSS entrance/update animation (reduced-motion aware) |
| `stackmode` | string | `"normal"` | stackedbar only: 'normal' \| 'percent' (100%-stacked; a line/area series on the same axis plots its raw values on the 0–100% scale, e.g. a % target; put other values on the right axis) |
| `innerradius` | number | `0` | pie: donut hole as a fraction (0–0.9) or percent (10–90); ring thickness = radius × (1 − innerradius) |
| `borderradius` | any | — | corner rounding: donut segment corners / heatmap cells; default = subtle per-type value |
| `ymin` | number | — | bar/stacked: force the y-axis lower bound (auto if unset) |
| `ymax` | number | — | bar/stacked: force the y-axis upper bound (auto if unset) |
| `ylog` | boolean | `false` | logarithmic y-axis (positive values only) |
| `ystep` | number | — | distance between the y ticks (auto if unset) |
| `yreverse` | boolean | `false` | reverse the y (left) axis: values grow downwards; horizontal bars: first category at the bottom (or yaxis.reverse) |
| `xmin` | number | — | scatter/bubble: force the x-axis lower bound (auto if unset) |
| `xmax` | number | — | scatter/bubble: force the x-axis upper bound (auto if unset) |
| `bins` | number | — | histogram only: bin count (unset = Sturges' rule) |
| `binwidth` | number | — | histogram only: fixed bin width from the minimum (wins over bins; at most 200 bins) |
| `plotlines` | array | — | reference lines [{ value, color?, label?, dashed?, axis? }] |
| `plotbands` | array | — | reference bands [{ from, to, color?, label?, axis? }] |
| `annotations` | array | — | callouts [{ x, y, text, color? }] pinned to data points |
| `palette` | string | `"lemonade"` | built-in palette: lemonade \| classic \| category10 \| material |
| `colors` | array | — | custom palette (overrides `palette`) |
| `height` | number | `0` | plot height in px (width is always fluid); default 320 |
| `icon` | string | `''` | pictogram: preset ('person'\|'square'\|'circle'\|'capsule'\|'star'\|'heart') or an SVG path |
| `columns` | number | — | pictogram: glyphs across one row (default 10) |
| `iconcount` | number | — | pictogram: total glyphs per row (0 = one row of `columns`; e.g. 100 = a waffle grid) |
| `total` | number | — | pictogram: the value that fills every glyph (default 100 = percentages) |
| `valueformat` | function | — | (n) => string; override the default compact formatter |
| `compact` | boolean | `true` | compact numbers (1.2k/3.4M); false = full numbers |
| `thousands` | boolean | `false` | group full numbers with separators (1,234) when not compact |
| `decimals` | number | — | fixed decimal places (unset = auto) |
| `tooltipformat` | function | — | ({ title, rows }) => string \| { html }; custom tooltip body (a string is text; { html } is trusted markup; '' shows none) |
| `tooltipvalueformat` | function | — | (n, row) => string; the value in the tooltip (unset = as the value labels); row = { name, value, color, raw, data } |
| `labeloverlap` | boolean | `false` | value labels may be written over each other (default: a label that would fall on one already written is not shown) |
| `tooltipcontainer` | string | `''` | '' the tooltip lives in the chart (cut by a container that clips it) \| 'body': in a layer over the page, never cut, kept inside the window |
| `tooltipnote` | function | — | (row) => string; a muted line under a tooltip row (row.data = the entry of series[].data behind it) |
| `labelfont` | object | — | the value labels' font { size?, color?, family?, bold?, italic? } |
| `headerrow` | object | — | bars: a row of figures above the columns (beside the rows when horizontal) { title?, values, font? } — one value per category |
| `stacktotals` | boolean | `false` | stackedbar: the total of each stack at its end (not on a 100% stack) |
| `totalformat` | function | — | (n) => string; the text of a stack total (unset = as the value labels) |
| `stackreverse` | boolean | `false` | stackedbar: the first series ends the stack (top / right) instead of starting it; the legend keeps its order |
| `slicelabels` | object | — | pie: { value?: 'percent' \| 'value', position?: 'auto' \| 'inside' \| 'outside', names?, center? } |
| `gauge` | object | — | gauge: { solid?, startangle?, endangle?, thickness?, ticks?: 'all' \| 'ends' \| 'none' } |
| `colorstops` | array | — | gauge: [{ value, color }] the colour of the value by threshold, interpolated between two stops |
| `coloraxis` | object | — | heatmap: the colour scale { min?, max?, mincolor?, maxcolor? } |
| `drilldown` | object | — | { [category\|slice]: { series, categories?, type?, title? } } |

## Events

All event names are lowercase (the platform convention — LJS-305 warns otherwise).

- `onpointclick` — (point, { seriesIndex, pointIndex }) on bar/slice click
- `onlegendclick` — (key, visible) when a legend entry is toggled
- `ondrilldown` — (key, depth) after descending into a drilldown level
- `ondrillup` — (depth) after climbing back up via the breadcrumb

## Styling

All classes follow the `lm-charts-*` convention; visual variants are `data-*`
attributes on the root. Override freely — there is no styling engine to fight.

## Contract

The machine-readable schema ships with the package:

```js
import contract from '@lemonadejs/charts/contract.json';
```

`verify.json` carries the conformance proof produced by `verify(Charts)`.
