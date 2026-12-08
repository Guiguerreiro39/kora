# Skill-Tree DAG Rendering & Layout Approaches for Kora

**Status:** Research complete (Wayfinder ticket #97)  
**Target stack:** `react@19.2.3`, `react-dom@19.2.3`, `@tanstack/react-start@^1.168.49`, `@tanstack/react-router@^1.170.32`, `tailwindcss@^4.1.3`, `motion@^15.0.1`, `radix-ui@^1.8.1` ([`web/package.json`](../../web/package.json))  
**Design baseline:** [`DESIGN.md`](../../DESIGN.md), [`web/src/styles/theme.css`](../../web/src/styles/theme.css), [`web/src/shared/ui/__tests__/theme-hygiene.test.ts`](../../web/src/shared/ui/__tests__/theme-hygiene.test.ts)

---

## Executive Summary

For Kora's **Path** / **Chapter** / **Step** skill-tree DAG, **custom HTML/Tailwind nodes + SVG edge overlay powered by a deterministic layered layout (`@dagrejs/dagre` or a lightweight custom Sugiyama pass)** fits Kora's stack and `DESIGN.md` constraints significantly better than `@xyflow/react` (React Flow v12) or `elkjs`.

- **Option 1A — Custom SVG edges + HTML/Tailwind nodes + lightweight custom Sugiyama layering (or `@dagrejs/dagre` ~15.5 kB gzipped):** Zero or minimal client weight, pure synchronous SSR with zero `ResizeObserver` hydration mismatch, full semantic HTML/ARIA keyboard navigation (`roving tabindex` or WAI-ARIA `tree`/list semantics), effortless compliance with `DESIGN.md` tokens and `theme-hygiene.test.ts`, and clean desktop-to-mobile switch into a hairline branch-list fallback (`< 768px`) that preserves `12px` minimum font sizes and `44×44px` hit targets.
- **Option 1B — Custom SVG/HTML + `elkjs`:** Best-in-class nested compound graph and orthogonal edge routing, but carries a prohibitive monolithic GWT-transpiled client payload (~436.8 kB minified / ~1.3–1.6 MB `elk-worker.min.js` / `elk.bundled.js`), non-tree-shakeable ES5 packaging, and asynchronous Promise-based layout execution that complicates synchronous SSR.
- **Option 2 — `@xyflow/react` v12 (React Flow):** React 19 compatible (`peerDependencies: >=17`) and supports SSR when explicit `measured` / `width` + `height` dimensions are pre-populated, but adds ~86.3 kB minified (~255.6 kB unpacked / ~1.2 MB package unpacked with `zustand`, `@xyflow/system`, and `d3-zoom`/`d3-drag` internals), relies heavily on a client-side `ResizeObserver` (`useResizeObserver`) and `getBoundingClientRect` DOM measurement loop, injects default `--xy-*` styles/shadows (`--xy-node-boxshadow-default`, `--xy-node-border-radius-default`) that must be stripped to satisfy `DESIGN.md`, exposes canvas/node-dragging keyboard semantics (`nodesDraggable` arrow-key nudging, `Backspace`/`Delete` handlers) poorly suited to a read-mostly learning ledger, and degrades mobile usability when zooming out shrinks nodes below `DESIGN.md`'s `12px` / `44×44px` minimums.

---

## 1. Approaches Compared

### Option 1: Custom SVG Edges + Semantic HTML/Tailwind Nodes + Deterministic Layered Layout

Nodes render as native HTML elements (`<button>`, `<a>`, or interactive disclosure rows) positioned by deterministic `(x, y)` coordinates in a relative container (`div`), while prerequisite connectors render in a sibling `<svg aria-hidden="true">` layer using orthogonal or smooth-step `<path>` geometry (`stroke: var(--rule)` / `--accent`) and optional `motion` transitions respecting `<MotionConfig reducedMotion="user">` in [`web/src/routes/__root.tsx`](../../web/src/routes/__root.tsx).

Three layered-layout engines can compute node/edge coordinates:

1. **Lightweight custom Sugiyama pass (0 external dependencies):**  
   Follows the classic four-phase hierarchical DAG pipeline (cycle removal if ever needed, longest-path or Coffman–Graham layer assignment, barycenter/median crossing minimization across adjacent layers, and deterministic grid coordinate assignment; cf. Gansner et al. 1993, *"A Technique for Drawing Directed Graphs"*, [Graphviz `dot` documentation](https://graphviz.org/documentation/)). Because Kora **Paths** are bounded, authored/generated curricula with fixed card widths and predictable vertical spacing (`--s-4`, `--s-6`, `--s-8`), a ~120–200 line pure TypeScript module suffices and runs identically in Node SSR and the browser.
2. **`@dagrejs/dagre` (`@dagrejs/dagre` + `@dagrejs/graphlib`):**  
   TypeScript-rewritten ESM/CJS implementation of Sugiyama layered layout ([`dagrejs/dagre`](https://github.com/dagrejs/dagre), [`@dagrejs/dagre` on npm](https://www.npmjs.com/package/@dagrejs/dagre)). Synchronous `dagre.layout(g)` computes node center `(x, y)`, edge spline `points`, and graph bounding box `width`/`height` purely in JS with zero DOM calls ([`dagre` `layout` API docs](https://github.com/dagrejs/dagre/blob/master/_autodocs/api-reference/layout.md)). Known limitation: poor support for cross-boundary edges inside nested compound sub-flows ([React Flow Layouting Overview](https://reactflow.dev/learn/layouting/layouting)).
3. **`elkjs` (`kieler/elkjs`):**  
   GWT-compiled JavaScript port of the Eclipse Layout Kernel ([`kieler/elkjs`](https://github.com/kieler/elkjs)). Its `layered` algorithm supports compound sub-graphs, multi-port constraints, and collision-free orthogonal edge routing ([ELKjs README](https://github.com/kieler/elkjs/blob/master/README.md); [React Flow Layouting Overview](https://reactflow.dev/learn/layouting/layouting)). However, layout runs asynchronously (`elk.layout(graph)` returns a `Promise`) and requires `elk-api.js` + `elk-worker.min.js` (or `elk.bundled.js` on the main thread).

### Option 2: `@xyflow/react` (React Flow v12)

A full node-graph canvas library combining `zustand` state management, `@xyflow/system`, and `d3-zoom`/`d3-drag` viewport pan/zoom (`XYPanZoom` in [`packages/system/src/xypanzoom/XYPanZoom.ts`](https://github.com/xyflow/xyflow/blob/main/packages/system/src/xypanzoom/XYPanZoom.ts)). Supports custom React node components (`nodeTypes`), custom SVG edges (`BaseEdge`, `getSmoothStepPath`), SSR pre-rendering with explicit dimensions ([React Flow 12 release](https://xyflow.com/blog/react-flow-12-release); [React Flow SSR guide](https://reactflow.dev/learn/advanced-use/server-side-rendering)), and built-in keyboard/ARIA defaults ([React Flow Accessibility](https://reactflow.dev/learn/advanced-use/accessibility)). React Flow includes **no built-in automatic layout engine**—it still requires pairing with Dagre, ELKjs, or custom layout code ([React Flow Layouting Overview](https://reactflow.dev/learn/layouting/layouting)).

---

## 2. Evaluation Matrix

| Criterion | Custom SVG/HTML + Custom Sugiyama | Custom SVG/HTML + `@dagrejs/dagre` | Custom SVG/HTML + `elkjs` | `@xyflow/react` v12 (+ Dagre/Custom) |
|---|---|---|---|---|
| **React 19 (`19.2.3`) compatibility** | Native React 19 JSX/SVG; zero peer-dep friction | Pure JS layout + native React 19 JSX/SVG | Pure JS worker/async + native React 19 JSX/SVG | Supported (`peerDependencies: "react": ">=17"`) ([`packages/react/package.json`](https://github.com/xyflow/xyflow/blob/main/packages/react/package.json)) |
| **Client bundle weight** | **~0 kB** external | **~45.9 kB** min / **~15.5 kB** gzip ([Bundlephobia](https://bundlephobia.com/)) | **~436.8 kB** min (`elk.bundled.js` / `elk-worker.min.js` ~1.3–1.6 MB), non-tree-shakeable ([Bundlephobia](https://bundlephobia.com/); [`kieler/elkjs`](https://github.com/kieler/elkjs)) | **~86.3 kB** min (`@xyflow/react` alone, 255.6 kB Bundlephobia / ~1.2 MB npm unpacked, plus layout engine) ([Bundlephobia](https://bundlephobia.com/); [npm](https://www.npmjs.com/)) |
| **TanStack Start SSR & hydration** | Deterministic synchronous SSR; zero DOM APIs | Deterministic synchronous SSR; zero DOM APIs | Async `Promise` layout; requires `web-worker` in Node or `<ClientOnly>` | SSR possible only with pre-computed `measured` / `width`+`height` and explicit wrapper dimensions; client attaches `ResizeObserver` + `getBoundingClientRect` |
| **Keyboard & SR accessibility** | Full control: native `<button>`/`<a>` or WAI-ARIA `tree`/`region` + roving `tabindex` | Same full semantic HTML/ARIA control | Same full semantic HTML/ARIA control | Built-in `Tab` focus + `AriaLabelConfig`, but oriented around graph-editor selection/nudging/deletion |
| **Mobile touch / responsive fallback** | Easy CSS/breakpoint switch (`< 768px`) to hairline branch-list without canvas zoom penalties | Same clean breakpoint switch | Same clean breakpoint switch | Viewport pan/zoom (`panOnDrag`, `zoomOnPinch`, `preventScrolling`); zooming shrinks text `< 12px` and targets `< 44px` unless replaced on mobile |
| **`DESIGN.md` fidelity** | 100% native CSS vars (`--paper`, `--rule`, `--accent`) & Tailwind v4 `@theme inline` | 100% native CSS vars & Tailwind v4 | 100% native CSS vars & Tailwind v4 | Requires `base.css` (not `xy-theme.css`/`style.css`) and overriding `--xy-*` defaults to avoid shadows/8–12px radii |

---

## 3. Detailed Findings by Dimension

### 3.1 React 19 Compatibility (`react@19.2.3`)

- **Custom SVG/HTML + pure JS layout (`dagre` or custom Sugiyama):** Layout computation runs as pure TypeScript functions producing coordinates before or during render, with React 19 rendering standard DOM/SVG elements (`ref` as a prop, native SVG attributes, and React 19's unified hydration diff reporting; [React v19 release post](https://react.dev/blog/2024/12/05/react-19)). Zero risk of third-party React context, `findDOMNode`, or `forwardRef` legacy issues.
- **`@xyflow/react` v12:** `packages/react/package.json` declares `"react": ">=17"` and `"react-dom": ">=17"` in `peerDependencies` ([`@xyflow/react` `package.json`](https://github.com/xyflow/xyflow/blob/main/packages/react/package.json)), and the xyflow team updated their React Flow UI components for React 19 + Tailwind CSS v4 ([xyflow blog](https://xyflow.com/blog/react-flow-ui-components-updated-to-react-19-and-tailwind-css-4)). Compatibility is confirmed, though you still inherit React Flow's internal `zustand` store and external state synchronization (`useNodesState` / `useEdgesState` vs. TanStack Query server state).

### 3.2 Bundle Size & Client Weight

Kora's `web/` bundle prioritizes fast route transitions and calm performance without heavy client libraries ([`web/package.json`](../../web/package.json)):

- **Lightweight custom Sugiyama:** ~0 kB external dependencies (~120–200 LOC of pure TypeScript).
- **`@dagrejs/dagre`:** ~45.9 kB minified / ~15.5 kB minified + gzipped (including `@dagrejs/graphlib`) ([Bundlephobia](https://bundlephobia.com/); [`dagrejs/dagre` releases](https://github.com/dagrejs/dagre/releases)). Supports native ESM (`"type": "module"`) and ships bundled `.d.ts` definitions.
- **`elkjs`:** ~436.8 kB minified on Bundlephobia (~1.4 MB unpacked), with `elk.bundled.js` / `elk-worker.min.js` artifacts weighing ~1.3–1.6 MB because ELK is GWT-transpiled from Java and is **not tree-shakeable** (`"Tree-shakeable: No"`, cannot bundle only `layered`) ([Bundlephobia](https://bundlephobia.com/); [`kieler/elkjs` README](https://github.com/kieler/elkjs/blob/master/README.md)). Even when loaded lazily via `workerUrl`, downloading >1 MB of layout worker JS for a 5–30 node learning **Path** is disproportionate.
- **`@xyflow/react`:** ~86.3 kB minified (~255.6 kB Bundlephobia bundle footprint / ~1.2–1.26 MB npm unpacked size) driven by `@xyflow/system`, `zustand`, and modular `d3-zoom` / `d3-drag` / `d3-selection` / `d3-transition` dependencies ([Bundlephobia](https://bundlephobia.com/); [`@xyflow/react` on npm](https://www.npmjs.com/package/@xyflow/react))—*plus* the separate layout engine (`@dagrejs/dagre` or `elkjs`) because React Flow has no built-in auto-layout ([React Flow Layouting Overview](https://reactflow.dev/learn/layouting/layouting)).

### 3.3 SSR Compatibility with TanStack Start

Kora renders routes server-side via TanStack Start (`@tanstack/react-start`) and hydrates on the client with React 19 (`hydrateRoot`). React 19 strictly flags server/client DOM divergence (e.g., branching on `typeof window !== "undefined"`) as hydration mismatches ([React v19 release post](https://react.dev/blog/2024/12/05/react-19)), while TanStack Router recommends `<ClientOnly>` only for widgets that fundamentally require browser APIs ([TanStack Router `ClientOnly`](https://tanstack.com/router/latest/docs/framework/react/api/router/ClientOnlyComponent)).

- **Deterministic pre-sized layout (Custom Sugiyama or `@dagrejs/dagre`) + SVG/HTML:**  
  If node cards use deterministic dimensions (e.g., fixed width/height per node variant or CSS grid tracks), `dagre.layout(g)` or a custom Sugiyama pass runs **synchronously inside the React render/loader on both server and client**. The server emits complete HTML nodes and `<svg>` edge `<path>` coordinates on first paint—zero `<ClientOnly>` skeleton flash, zero `ResizeObserver` dependency, and zero hydration mismatch.
- **`elkjs`:**  
  `elk.layout()` is asynchronous (`Promise`-based) and defaults to a Web Worker (`elk-api.js` + `elk-worker.js`) or synchronous fallback bundle (`elk.bundled.js`), requiring either Node `web-worker` shimming during SSR loaders or client-only deferral via `<ClientOnly>` ([ELKjs README](https://github.com/kieler/elkjs/blob/master/README.md)).
- **`@xyflow/react` v12:**  
  React Flow v12 introduced SSR/SSG support ([React Flow SSR guide](https://reactflow.dev/learn/advanced-use/server-side-rendering); [React Flow 12 release](https://xyflow.com/blog/react-flow-12-release)), but requires explicit pre-computed `measured: { width, height }` (or `width`/`height` / `initialWidth`/`initialHeight`) on every node and explicit CSS dimensions on the wrapper for `fitView` ([`getNodeDimensions` in `packages/system/src/utils/general.ts`](https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/general.ts); [`initialState.ts`](https://github.com/xyflow/xyflow/blob/main/packages/react/src/store/initialState.ts)). On client mount, `NodeRenderer` still instantiates a shared `ResizeObserver` ([`useResizeObserver.ts`](https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/NodeRenderer/useResizeObserver.ts)) that reads `getBoundingClientRect()` and `window.getComputedStyle` / `DOMMatrixReadOnly` ([`updateNodeInternals` in `packages/system/src/utils/store.ts`](https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/store.ts)) to re-measure nodes and recalculate `handleBounds`. Variable-height text nodes can therefore shift edges after hydration unless dimensions are strictly pinned.

### 3.4 Keyboard Navigation & Screen-Reader Accessibility

- **WAI-ARIA & SVG patterns for a skill-tree DAG:**  
  - Pure `<svg>` diagrams require explicit semantic roles (`role="graphics-document"`, `role="graphics-object"`, `role="graphics-symbol"` per [WAI-ARIA Graphics Module 1.0](https://www.w3.org/TR/graphics-aria-1.0/) and [SVG-AAM 1.0](https://www.w3.org/TR/svg-aam-1.0/)), manual `tabindex` management, and lack native HTML flow/text wrapping.
  - Rendering **nodes as semantic HTML** inside a landmark (`role="region"` with `aria-label`, per [WAI-ARIA APG Landmarks](https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/)) and keeping prerequisite lines in a decorative `<svg aria-hidden="true">` layer lets screen readers and keyboard users interact with standard `<button>` / `<a href>` / disclosure controls.
  - Because a DAG allows multiple parents (a **Step** or **Chapter** having ≥2 prerequisites), it is **not** a strict single-parent tree; however, grouping nodes by **Chapter** / topological layer as ordered semantic lists (or adopting a **roving `tabindex`** grid/list navigation model inspired by [WAI-ARIA APG Tree View](https://www.w3.org/WAI/ARIA/apg/patterns/treeview/), plus explicit `aria-describedby` prerequisite/unlock status text so progress is never conveyed by color alone per `DESIGN.md`) provides predictable keyboard traversal (`Tab` between landmarks, Arrow keys across connected/adjacent nodes, `Enter`/`Space` to open the **Step** or expand details).
- **`@xyflow/react` v12 accessibility trade-offs:**  
  React Flow ships out-of-the-box `Tab` focus (`nodesFocusable`, `edgesFocusable`), `autoPanOnNodeFocus`, and `ariaLiveMessage` announcements ([React Flow Accessibility](https://reactflow.dev/learn/advanced-use/accessibility); [`NodeWrapper/index.tsx`](https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/NodeWrapper/index.tsx)). However, its default `AriaLabelConfig` and keyboard handlers are designed for **node-graph editors**: `Enter`/`Space` selects a node, Arrow keys move/nudge `nodesDraggable` coordinates (`Moved selected node left. New position, x: ...`), and `Backspace`/`Delete` deletes nodes unless explicitly disabled (`nodesDraggable={false}`, `nodesConnectable={false}`, `edgesFocusable={false}`, `deleteKeyCode={null}`, `disableKeyboardA11y` or custom overrides via `ariaLabelConfig`) ([`constants.ts`](https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/constants.ts)). For a read-mostly learning **Path** DAG, most of React Flow's interaction machinery must be turned off or overridden to avoid confusing screen-reader instructions.

### 3.5 Mobile Touch, Pan/Zoom vs. Responsive Branch-List Fallback

- **WCAG 2.2 & `DESIGN.md` mobile constraints:**  
  - [WCAG 2.2 SC 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html) requires content to reflow down to 320 CSS pixels without two-dimensional scrolling, granting an exception *only* for content whose meaning requires 2D layout (like diagrams). Even when a 2D diagram is exempt, [WCAG 2.2 SC 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html) enforces ≥24×24 CSS px targets—and `DESIGN.md` is stricter, requiring **≥44×44px (`--hit`) touch targets** and **≥12px (`--fs-12`) text everywhere**, with a single-column `16px`-gutter layout below `768px`.
  - On a `375px` phone screen, fitting a multi-branch horizontal or wide layered DAG via `fitView` / `d3-zoom` (`zoom < 1`) scales down CSS pixels inside transformed viewports, shrinking text below `12px` and interactive targets below `44×44px`. Meanwhile, `ReactFlow`'s default `preventScrolling={true}` intercepts vertical page touch-swipes over the canvas to pan the graph instead of scrolling the page ([React Flow API Reference](https://reactflow.dev/api-reference/react-flow)).
- **Recommended responsive pattern:**  
  Render the **2D layered DAG on `>= 768px`** (inside the `640px` main column or full-width container, with horizontal pan/scroll only if branch count exceeds column width—or compact vertical-first topological layering so vertical flow fits `640px` naturally), and switch cleanly at **`< 768px`** to a **responsive branch-list / topological hairline view** (grouped by **Chapter** / dependency tier, connected by lightweight 1px `--rule` branch-indentation lines and explicit `"Requires: …"` / `"Unlocks: …"` metadata). This aligns directly with Kora's existing URL-synced Plan pattern in [`web/src/routes/_app/paths.$pathId.plan.tsx`](../../web/src/routes/_app/paths.$pathId.plan.tsx) and satisfies both `DESIGN.md` mobile gutters/hit targets and WCAG 1.4.10 Reflow without trapped scroll gestures.

### 3.6 Fidelity to `DESIGN.md` & `theme-hygiene.test.ts`

- **`DESIGN.md` rules & automated checks:**  
  Kora enforces strict visual restraint: 1px `--rule` / `--rule-strong` hairlines, `--paper` / `--paper-2` surfaces, single `--accent` (`#C4460F` light / `#E8825A` dark), `--accent-wash`, `6px` (`--radius`) controls, zero card drop-shadows (`--hud-shadow` on the bottom HUD pill only), and `Switzer` + `JetBrains Mono` (`tabular-nums`). [`web/src/shared/ui/__tests__/theme-hygiene.test.ts`](../../web/src/shared/ui/__tests__/theme-hygiene.test.ts) statically fails CI on any `bg-[#...]` arbitrary hex utility, `rounded-xl`, or `shadow-sm`/`md`/`lg`/`xl`/`2xl` class in `web/src/**/*.{ts,tsx}`.
- **Custom SVG/HTML fit:**  
  Nodes use Kora's existing semantic Tailwind v4 tokens (`bg-paper`, `bg-paper-2`, `bg-accent-wash`, `border-rule`, `border-rule-strong`, `text-ink`, `text-graphite`, `text-pencil`, `rounded-md`, `font-mono tabular-nums`), while SVG connector paths directly bind `stroke="var(--rule)"` (default), `stroke="var(--rule-strong)"` (hover/branch), or `stroke="var(--accent)"` (completed/active path) with `strokeWidth={1.5}`—matching Kora's inline hairline SVG convention (`strokeWidth={1.6}` in `DESIGN.md`). Dark mode (`[data-theme="dark"]` and `@media (prefers-color-scheme: dark)`) works automatically via CSS custom properties with zero JS theme props.
- **Reduced motion:**  
  SVG stroke/opacity transitions and node state changes inherit `<MotionConfig reducedMotion="user">` already mounted at [`web/src/routes/__root.tsx`](../../web/src/routes/__root.tsx) ([Motion `MotionConfig` docs](https://motion.dev/docs/react-motion-config)), and CSS transitions explicitly name properties over `--t-press` (`120ms`) / `--t-ui` (`200ms`) with `--ease-out`.
- **`@xyflow/react` friction:**  
  React Flow's `style.css` / `xy-theme.css` ship opinionated defaults including `--xy-node-boxshadow-default` (multi-layered drop shadows), `--xy-node-border-radius-default` (`8px`–`12px`), a `Background` dot/grid canvas, `MiniMap`, `Controls` toolbar, and React Flow attribution watermark ([React Flow Theming](https://reactflow.dev/learn/customization/theming)). Matching `DESIGN.md` requires importing only `@xyflow/react/base.css` (skipping `style.css`/`xy-theme.css`), suppressing `Background`/`MiniMap`/`Controls`, configuring Tailwind v4 CSS `@layer` ordering if using React Flow 13+, and bridging Kora's `[data-theme]` attribute to `colorMode` ([ColorMode example](https://github.com/xyflow/xyflow/blob/main/examples/react/src/examples/ColorMode/index.tsx)). In short, Kora would strip out ~80% of React Flow's visual/editor surface while still paying its bundle and `ResizeObserver` runtime cost.

---

## 4. Recommendation for Kora

1. **Choose Custom HTML/Tailwind Nodes + Decorative `<svg aria-hidden="true">` Orthogonal/Smooth-Step Edges.**  
   Keep interactive nodes as real HTML `<button>` / `<a>` elements styled strictly with `DESIGN.md` tokens (`--paper`, `--accent-wash`, 1px `--rule`/`--rule-strong`, `rounded-md`, `Switzer` + `JetBrains Mono` `tabular-nums`), and draw prerequisite connectors in a synchronized SVG overlay.
2. **Use a Lightweight Custom Sugiyama Layout (Start Here) or `@dagrejs/dagre` (Fallback if Multi-Tier Crossings Grow Complex).**  
   - For typical Kora **Paths** (ordered **Chapters** with branching prerequisite **Steps**, fixed card width, predictable height/rows), a ~150-LOC pure TypeScript Sugiyama layouter (longest-path layering + barycenter pass + grid alignment to `--s-4`/`--s-6` spacing) adds **0 kB** dependencies, guarantees deterministic alignment with Kora's `640px` column, and executes synchronously in TanStack Start SSR.
   - If arbitrary dense DAGs with multi-layer edge routing are introduced later, swap in `@dagrejs/dagre` (~15.5 kB gzipped), keeping the same HTML + SVG renderer and fixed node-size SSR contract. Avoid `elkjs` (~1.3–1.6 MB worker/bundle) unless nested compound **Chapter** sub-graphs with port constraints become a hard requirement.
3. **Skip `@xyflow/react` Unless User-Editable Node Dragging/Rewiring Is Added.**  
   React Flow v12 is engineered for interactive canvas *editors* (dragging nodes, creating edges, infinite-canvas zoom/minimap). For a calm, read/navigate-focused skill-tree **Path**, it imposes unnecessary bundle weight (~86.3 kB min before layout), `ResizeObserver` hydration complexity, mobile zoom/scroll-trap trade-offs, and `DESIGN.md` styling overrides.
4. **Ship Dual Responsive Presentations (`>= 768px` DAG vs. `< 768px` Branch-List).**  
   Render the layered 2D DAG at `md:` (`768px+`) with roving-tabindex / arrow-key traversal and explicit status labels, and fall back below `768px` to a single-column hairline branch-list preserving `16px` gutters, `>= 12px` type, and `44×44px` hit targets.

---

## Primary Sources Cited

- **Kora Repository Specs & Config:** [`web/package.json`](../../web/package.json); [`DESIGN.md`](../../DESIGN.md); [`GLOSSARY.md`](../../GLOSSARY.md); [`web/src/styles/theme.css`](../../web/src/styles/theme.css); [`web/src/shared/ui/__tests__/theme-hygiene.test.ts`](../../web/src/shared/ui/__tests__/theme-hygiene.test.ts); [`web/src/routes/__root.tsx`](../../web/src/routes/__root.tsx); [`web/src/routes/_app/paths.$pathId.plan.tsx`](../../web/src/routes/_app/paths.$pathId.plan.tsx)
- **React Flow (`@xyflow/react` v12):**
  - Package peer dependencies: <https://github.com/xyflow/xyflow/blob/main/packages/react/package.json>
  - React Flow 12 release & SSR announcement: <https://xyflow.com/blog/react-flow-12-release>
  - React Flow UI React 19 & Tailwind v4 update: <https://xyflow.com/blog/react-flow-ui-components-updated-to-react-19-and-tailwind-css-4>
  - SSR guide: <https://reactflow.dev/learn/advanced-use/server-side-rendering>
  - Accessibility guide & source: <https://reactflow.dev/learn/advanced-use/accessibility>, <https://github.com/xyflow/xyflow/blob/main/packages/react/src/components/NodeWrapper/index.tsx>, <https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/constants.ts>
  - Theming & stylesheets: <https://reactflow.dev/learn/customization/theming>, <https://github.com/xyflow/xyflow/blob/main/examples/react/src/examples/ColorMode/index.tsx>
  - Layouting overview: <https://reactflow.dev/learn/layouting/layouting>
  - API reference (`preventScrolling`, `zoomOnPinch`, `panOnDrag`): <https://reactflow.dev/api-reference/react-flow>
  - Dimension measurement & `ResizeObserver` internals: <https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/general.ts>, <https://github.com/xyflow/xyflow/blob/main/packages/react/src/store/initialState.ts>, <https://github.com/xyflow/xyflow/blob/main/packages/react/src/container/NodeRenderer/useResizeObserver.ts>, <https://github.com/xyflow/xyflow/blob/main/packages/system/src/utils/store.ts>, <https://github.com/xyflow/xyflow/blob/main/packages/system/src/xypanzoom/XYPanZoom.ts>
  - Package metadata & bundle metrics: <https://www.npmjs.com/package/@xyflow/react>, <https://bundlephobia.com/>
- **Layout Engines (`elkjs`, `@dagrejs/dagre`, Sugiyama):**
  - ELKjs repository & worker/bundle docs: <https://github.com/kieler/elkjs>, <https://github.com/kieler/elkjs/blob/master/README.md>
  - Dagre repository, releases & `layout()` API: <https://github.com/dagrejs/dagre>, <https://github.com/dagrejs/dagre/releases>, <https://github.com/dagrejs/dagre/blob/master/_autodocs/api-reference/layout.md>, <https://www.npmjs.com/package/@dagrejs/dagre>
  - Hierarchical DAG layout algorithm (Gansner, Koutsofios, North, Vo, 1993, *"A Technique for Drawing Directed Graphs"*): <https://graphviz.org/documentation/>
- **React 19, TanStack Start/Router & Motion:**
  - React v19 release & hydration reporting: <https://react.dev/blog/2024/12/05/react-19>
  - TanStack Router `<ClientOnly>` API: <https://tanstack.com/router/latest/docs/framework/react/api/router/ClientOnlyComponent>
  - Motion `<MotionConfig>` & `reducedMotion`: <https://motion.dev/docs/react-motion-config>
- **W3C WAI-ARIA & WCAG 2.2:**
  - WAI-ARIA Graphics Module 1.0: <https://www.w3.org/TR/graphics-aria-1.0/>
  - SVG Accessibility API Mappings (SVG-AAM 1.0): <https://www.w3.org/TR/svg-aam-1.0/>
  - WAI-ARIA APG Tree View Pattern: <https://www.w3.org/WAI/ARIA/apg/patterns/treeview/>
  - WAI-ARIA APG Landmarks Pattern: <https://www.w3.org/WAI/ARIA/apg/patterns/landmarks/>
  - WCAG 2.2 Understanding 1.4.10 Reflow: <https://www.w3.org/WAI/WCAG22/Understanding/reflow.html>
  - WCAG 2.2 Understanding 2.5.8 Target Size (Minimum): <https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html>
