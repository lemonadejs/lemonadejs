/**
 * @lemonadejs/charts/react — the chart as a React component, self-contained.
 *
 * The build of this entry carries the LemonadeJS core inside it (React is
 * its only import), so an app can use the chart without installing
 * `lemonadejs` itself — and without any conflict with another major of
 * `lemonadejs` already in its tree:
 *
 *   import Charts from '@lemonadejs/charts/react';
 *   import '@lemonadejs/charts/style.css';
 *
 *   <Charts type="bar" categories={categories} series={series} height={320} />
 *
 * Every declared prop is live: a new value on a React render updates the
 * chart in place.
 */
import { adaptReact } from 'lemonadejs/react';
import { Charts } from './index';

export const ChartsReact = adaptReact(Charts);
export { Charts };
/** The built-in palettes (`lemonade` is the default one). */
export { PALETTES } from './model';
export default ChartsReact;
