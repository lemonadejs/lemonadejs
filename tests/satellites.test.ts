// @vitest-environment node
/**
 * Production bundle check for satellite entry points (lemonadejs/react,
 * lemonadejs/test): both must resolve the core through package exports so a
 * consumer importing a satellite alongside bare `lemonadejs` loads one core
 * and shares its contract registry.
 */
import path from 'node:path';
import { createRequire } from 'node:module';
import { describe, it, expect } from 'vitest';
import * as esbuild from 'esbuild';

const root = path.resolve(__dirname, '..');
const nodeRequire = createRequire(import.meta.url);

const bundle = async (contents: string, format: 'esm' | 'cjs') => {
    const res = await esbuild.build({
        stdin: { contents, resolveDir: root, loader: 'js' },
        absWorkingDir: root,
        tsconfigRaw: '{}',
        bundle: true,
        write: false,
        format,
        platform: format === 'cjs' ? 'node' : 'browser',
        metafile: true,
        external: ['react', 'react-dom'],
    });
    return {
        inputs: Object.keys(res.metafile!.inputs),
        code: res.outputFiles[0].text,
    };
};

describe('satellite core resolution', () => {
    for (const format of ['esm', 'cjs'] as const) {
        const expectedCore = format === 'esm' ? 'dist/lemonade.prod.mjs' : 'dist/lemonade.prod.js';

        it(`lemonadejs/react shares one production core and sees component contracts (${format})`, async () => {
            const entry = format === 'esm'
                ? `import { component, html } from 'lemonadejs';
                   import { adaptReact } from 'lemonadejs/react';
                   const Box = component('box', { label: '', api: { ping: Function } }, (p) => html\`<div>\${p.label}</div>\`);
                   export const ReactBox = adaptReact(Box);`
                : `const { component, html } = require('lemonadejs');
                   const { adaptReact } = require('lemonadejs/react');
                   const Box = component('box', { label: '', api: { ping: Function } }, (p) => html\`<div>\${p.label}</div>\`);
                   exports.ReactBox = adaptReact(Box);`;
            const { inputs, code } = await bundle(entry, format);
            const cores = inputs.filter((f) => /^dist\/lemonade(\.prod)?\.m?js$/.test(f));
            expect(cores).toEqual([expectedCore]);
            if (format === 'cjs') {
                let facade: Record<string, unknown> = {};
                const fakeReact = {
                    createElement: () => null,
                    forwardRef: (render: (props: Record<string, unknown>, ref: unknown) => unknown) => render,
                    useRef: <T,>(v: T) => ({ current: v }),
                    useEffect: () => {},
                    useImperativeHandle: (_ref: unknown, init: () => Record<string, unknown>) => {
                        facade = init();
                    },
                };
                const mod: { exports: { ReactBox?: (props: Record<string, unknown>, ref: unknown) => unknown } } = { exports: {} };
                new Function('module', 'exports', 'require', code)(mod, mod.exports, (id: string) => {
                    if (id === 'react') return fakeReact;
                    throw new Error('unexpected require: ' + id);
                });
                mod.exports.ReactBox!({ label: 'hi' }, null);
                expect(typeof facade.ping).toBe('function');
            }
        });

        it(`lemonadejs/test shares one production core and sees component contracts (${format})`, async () => {
            const entry = format === 'esm'
                ? `import { component, html } from 'lemonadejs';
                   import { verify } from 'lemonadejs/test';
                   const Box = component('box', { label: '' }, (p) => html\`<div>\${p.label}</div>\`);
                   export const report = verify(Box);`
                : `const { component, html } = require('lemonadejs');
                   const { verify } = require('lemonadejs/test');
                   const Box = component('box', { label: '' }, (p) => html\`<div>\${p.label}</div>\`);
                   exports.report = verify(Box);`;
            const { inputs, code } = await bundle(entry, format);
            const cores = inputs.filter((f) => /^dist\/lemonade(\.prod)?\.m?js$/.test(f));
            expect(cores).toEqual([expectedCore]);
            if (format === 'cjs') {
                const { JSDOM } = nodeRequire('jsdom') as { JSDOM: new (html: string) => { window: Record<string, unknown> } };
                const dom = new JSDOM('<!doctype html><html><body></body></html>');
                const prev = {
                    document: globalThis.document,
                    window: globalThis.window,
                    Node: globalThis.Node,
                    Element: globalThis.Element,
                };
                Object.assign(globalThis, {
                    document: dom.window.document,
                    window: dom.window,
                    Node: dom.window.Node,
                    Element: dom.window.Element,
                });
                try {
                    const mod: { exports: { report?: { pass: boolean } } } = { exports: {} };
                    new Function('module', 'exports', code)(mod, mod.exports);
                    expect(mod.exports.report?.pass).toBe(true);
                } finally {
                    Object.assign(globalThis, prev);
                }
            }
        });
    }
});
