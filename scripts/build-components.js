/**
 * npm run build:components — builds a publishable dist/ for every block.
 *
 * For each components/<name>/ with a package.json:
 *   dist/index.mjs   ESM
 *   dist/index.js    CJS
 *   dist/style.css   copied from src/
 *   dist/index.d.ts  written by `npm run registry` (run it first)
 *
 * 'lemonadejs' and '@lemonadejs/*' imports stay EXTERNAL — the package
 * declares them as peer/dependencies; the source already imports by
 * package name so no rewriting happens at build time.
 */

const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const componentsDir = path.join(root, 'components');

const main = async function () {
    let count = 0;
    for (const dir of fs.readdirSync(componentsDir, { withFileTypes: true })) {
        if (!dir.isDirectory()) {
            continue;
        }
        const name = dir.name;
        const base = path.join(componentsDir, name);
        const entry = path.join(base, 'src', 'index.ts');
        if (!fs.existsSync(entry) || !fs.existsSync(path.join(base, 'package.json'))) {
            continue;
        }
        const dist = path.join(base, 'dist');
        fs.mkdirSync(dist, { recursive: true });

        const shared = {
            entryPoints: [entry],
            bundle: true,
            target: 'es2020',
            external: ['lemonadejs', '@lemonadejs/*'],
            define: { __DEV__: 'false' },
        };
        await esbuild.build({ ...shared, format: 'esm', outfile: path.join(dist, 'index.mjs') });
        await esbuild.build({ ...shared, format: 'cjs', outfile: path.join(dist, 'index.js') });

        // A block with src/react.ts also ships a SELF-CONTAINED React build:
        // the LemonadeJS core is bundled in (React stays external), so a host
        // app needs neither `lemonadejs` nor a matching major of it.
        const reactEntry = path.join(base, 'src', 'react.ts');
        if (fs.existsSync(reactEntry)) {
            const standalone = {
                entryPoints: [reactEntry],
                bundle: true,
                target: 'es2020',
                external: ['react'],
                alias: { 'lemonadejs/react': path.join(root, 'src', 'react.ts'), lemonadejs: path.join(root, 'src', 'index.ts') },
                define: { __DEV__: 'false' },
            };
            await esbuild.build({ ...standalone, format: 'esm', outfile: path.join(dist, 'react.mjs') });
            await esbuild.build({ ...standalone, format: 'cjs', outfile: path.join(dist, 'react.js') });
            fs.writeFileSync(path.join(dist, 'react.d.ts'),
                "import type { ForwardRefExoticComponent, RefAttributes } from 'react';\n" +
                "export declare const ChartsReact: ForwardRefExoticComponent<Record<string, unknown> & RefAttributes<Record<string, (...args: unknown[]) => unknown>>>;\n" +
                "export declare const PALETTES: Record<string, string[]>;\n" +
                "export default ChartsReact;\n");
        }

        const css = path.join(base, 'src', 'style.css');
        if (fs.existsSync(css)) {
            fs.copyFileSync(css, path.join(dist, 'style.css'));
        }

        const size = fs.statSync(path.join(dist, 'index.mjs')).size;
        console.log('@lemonadejs/' + name + '  dist ready  (' + (size / 1024).toFixed(1) + ' KB esm)');
        count++;
    }
    console.log(count + ' package(s) built');
};

main().catch(function (e) {
    console.error(e);
    process.exit(1);
});
