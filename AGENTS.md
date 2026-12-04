# AGENTS.md

Guidance for AI agents working in this repo. See `README.md` for what this is,
the structure and the commands.

- Built with Astro (static, plus one server route: `src/pages/api/putting-scores.ts`)
  on Cloudflare Workers. UI is Solid; tsconfig defaults JSX to `solid-js`.
- **UI library is ZUI** (`@mrmartineau/zui`). CSS comes from
  `@mrmartineau/zui/css` (imported once in `Layout.astro`), Solid components
  from `@mrmartineau/zui/solid`.
- **Always use ZUI design tokens** — never hard-code colours, spacing, radii,
  shadows or font sizes. The site theme lives on `:root` in `Layout.astro`.
- **Icons are Phosphor** — `<i class="ph ph-icon-name"></i>`. Never inline SVG.
- Bump `RULES_VERSION` in `green.ts` when a change to the rules makes old
  scores incomparable; the API rejects rounds from the old version.
- Run `pnpm build` and `pnpm check` after changes.
- **Keep `README.md` up to date** when structure, commands or conventions change.
