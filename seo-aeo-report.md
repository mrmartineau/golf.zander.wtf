# SEO/AEO/GEO report: golf.zander.wtf, 2026-12-04

Audited: `http://localhost:8787/` (production build on `wrangler dev`). The site is not live yet: `golf.zander.wtf` does not resolve. Rendered check: on.

The site is one page: a game. It is a personal project, not a business, so the business-site checks are skipped.

## Top fixes
1. Put a short intro in the raw HTML. Today the raw HTML has 5 words (the H1 and "Loading the greens…"). All the copy that says what the game is comes from the `client:only` Solid island, so most AI crawlers see an empty page.
2. Add an `og:image` (about 1200 × 630) and pass it to `Layout` as `image`. Then `twitter:card` becomes `summary_large_image` on its own.
3. Add a sitemap and a `Sitemap:` line in `public/robots.txt`.
4. Add JSON-LD (`VideoGame` or `WebApplication`) that matches the intro.
5. Make the H1 a definition, not only the name.

## Findings

| # | ID | Severity | Kind | Pages | Evidence | Fix | Status |
|---|---|---|---|---|---|---|---|
| 1 | js-only-content | error | code | / | 5 words in raw HTML, 771 after JS. The course-picker intro ("Pitch and putt on the real greens of this year's four majors…", "Each hole starts off the green…") is only in `Putting` (`client:only="solid-js"`) | Add a static intro paragraph in `src/pages/index.astro`, outside the island (or in the `fallback` slot, but that text goes away on load). Reuse the intro copy. | fixed (partly): intro, courses and credits now in raw HTML (81 words). Still flagged: the rest is in-game UI (help, HUD, scorecard) |
| 2 | og-missing | warn | code | / | No `og:image`. `Layout.astro` supports an `image` prop, but `index.astro` does not pass one. No image in `public/` | Make a 1200 × 630 card (for example `public/og.png`) and pass `image="/og.png"` | fixed: `public/og.jpg`, a game screenshot with the title |
| 3 | og-image-weak / twitter-card-missing | info | code | / | `twitter:card` is `summary` because there is no image | Fixed by #2 | fixed |
| 4 | sitemap-missing | warn | code | site | `/sitemap.xml` and `/sitemap-index.xml` return 404 | One page: a static `public/sitemap.xml` is enough. `@astrojs/sitemap` is the other option | fixed: `public/sitemap.xml` |
| 5 | robots-no-sitemap | warn | code | site | `public/robots.txt` is only `User-agent: *` / `Allow: /` | Add `Sitemap: https://golf.zander.wtf/sitemap.xml` | fixed |
| 6 | jsonld-missing / schema-types-missing | info | code | / | No JSON-LD | Add `VideoGame` (name, description, url, `author` Person Zander Martineau, `gamePlatform` "Web browser", `applicationCategory` "Game") in `index.astro` | fixed: `VideoGame` + `Person` in `index.astro` |
| 7 | definition-slogan | info | copy | / | H1 is "Short Game" (visually hidden). No first paragraph in raw HTML | Make the H1 or the first paragraph say what it is: "Short Game is a free 3D pitch-and-putt browser game on the real greens of the 2026 majors." | needs user: copy |
| 8 | description-length | info | copy | / | Meta description is 192 characters | Cut to about 155: drop "Fewest shots wins." and shorten the course list, or keep it. Google truncates, it does not penalise | needs user: copy |
| 9 | robots-no-ai-policy | info | code | site | robots.txt names no AI crawler. All are allowed by `*` | Optional. Everything is allowed now, which is fine for a game you want people to find | needs user: training policy |
| 10 | llms-txt-missing | info | code | site | No `/llms.txt` | Skip. Google ignores it; low value for one page | left: low value for one page |

Not a finding for SEO, but note: the viewport has `maximum-scale=1, user-scalable=no`. This is on purpose for the game. It blocks zoom for people with low vision. Keep it only if the game needs it.

## Not checked
- Production: the domain does not resolve yet. Run the audit again on `https://golf.zander.wtf/` after the first deploy, to see the real robots.txt, headers and Cloudflare bot settings (`server-blocks-bot`).
- Cloudflare AI crawler controls and WAF rules.
- `/api/putting-scores` (an API, not a page).
- Off-site: skipped, not a business site.

## Re-audit after fixes (2026-12-04)

New findings: `sitemap-no-lastmod` (info, left: one page, and a build-time date would be false) and `sitemap-other-origin` (info, normal on a local preview).

## Script output

# SEO/AEO/GEO audit, 2026-12-04

Errors: 1. Warnings: 3. Info: 4.
Rendered check: on (/Applications/Google Chrome.app/Contents/MacOS/Google Chrome).

## Site: http://localhost:8787

- Sitemap URLs: none found
- llms.txt: none

| Crawler | Owner | Purpose | `/` allowed | Own group |
|---|---|---|---|---|---|
| Googlebot | Google | search | yes | no |
| Bingbot | Microsoft | search | yes | no |
| OAI-SearchBot | OpenAI | search | yes | no |
| Claude-SearchBot | Anthropic | search | yes | no |
| PerplexityBot | Perplexity | search | yes | no |
| meta-webindexer | Meta | search | yes | no |
| Applebot | Apple | search | yes | no |
| ChatGPT-User | OpenAI | user | yes | no |
| Claude-User | Anthropic | user | yes | no |
| Perplexity-User | Perplexity | user | yes | no |
| meta-externalfetcher | Meta | user | yes | no |
| GPTBot | OpenAI | training | yes | no |
| ClaudeBot | Anthropic | training | yes | no |
| meta-externalagent | Meta | training | yes | no |
| Google-Extended | Google | training | yes | no |
| Applebot-Extended | Apple | training | yes | no |
| CCBot | Common Crawl | training | yes | no |

### Site findings

- **warn** `robots-no-sitemap`: robots.txt has no `Sitemap:` line.
- **warn** `sitemap-missing`: No sitemap found.
  - http://localhost:8787/sitemap.xml returned 404
  - http://localhost:8787/sitemap-index.xml returned 404
- **info** `llms-txt-missing`: No /llms.txt. Google Search ignores it. Some other AI tools read it.
- **info** `robots-no-ai-policy`: robots.txt names no AI crawler. State the policy for each purpose so it is not left to defaults.

## Page: http://localhost:8787/

- Title: Short Game: pitch and putt the 2026 majors
- Description: A 3D pitch-and-putt game on the real greens of the 2026 majors: Augusta National, Aronimink, Shinnecock Hills and Royal Birkdale. Pitch on from off the green, then putt out. Fewest shots wins.
- H1: Short Game
- First H2: (none)
- First paragraph: (none)
- JSON-LD types: (none)
- Dates: published -, modified -
- Words in raw HTML: 5, after rendering: 771

### Findings

- **error** `js-only-content`: 471 of 771 words appear only after JavaScript runs. Most AI crawlers never run it.
  - The stimp reading is a gauge of how fast the greens are: the higher it is, the faster the ball rolls.
  - 8–10: a typical club course
  - 13–14: Augusta in Masters week
  - Drag anywhere and pull back to pitch it on · right-drag to look around
  - Where do you want to play?
  - Pitch and putt on the real greens of this year's four majors. The shapes come from OpenStreetMap and the slopes from 1 m
  - Each hole starts off the green: pitch it on, then putt out. 18 holes, fewest shots wins.
  - Read the green with Slope.
  - It puts arrows on the green that point downhill
  - . Aim above the hole to allow for the break.
  - and 25 more
- **warn** `og-missing`: Open Graph tags are missing.
  - og:image
- **info** `description-length`: The meta description is 192 characters. Aim for about 150-160.
  - A 3D pitch-and-putt game on the real greens of the 2026 majors: Augusta National, Aronimink, Shinnecock Hills and Royal Birkdale. Pitch on from off the green, then putt out. Fewest shots wins.
- **info** `jsonld-missing`: No JSON-LD in the raw HTML.



## Script output after fixes

# SEO/AEO/GEO audit, 2026-12-04

Errors: 1. Warnings: 1. Info: 5.
Rendered check: on (/Applications/Google Chrome.app/Contents/MacOS/Google Chrome).

## Site: http://localhost:8787

- Sitemap URLs: 1
- llms.txt: none

| Crawler | Owner | Purpose | `/` allowed | Own group |
|---|---|---|---|---|
| Googlebot | Google | search | yes | no |
| Bingbot | Microsoft | search | yes | no |
| OAI-SearchBot | OpenAI | search | yes | no |
| Claude-SearchBot | Anthropic | search | yes | no |
| PerplexityBot | Perplexity | search | yes | no |
| meta-webindexer | Meta | search | yes | no |
| Applebot | Apple | search | yes | no |
| ChatGPT-User | OpenAI | user | yes | no |
| Claude-User | Anthropic | user | yes | no |
| Perplexity-User | Perplexity | user | yes | no |
| meta-externalfetcher | Meta | user | yes | no |
| GPTBot | OpenAI | training | yes | no |
| ClaudeBot | Anthropic | training | yes | no |
| meta-externalagent | Meta | training | yes | no |
| Google-Extended | Google | training | yes | no |
| Applebot-Extended | Apple | training | yes | no |
| CCBot | Common Crawl | training | yes | no |

### Site findings

- **info** `sitemap-no-lastmod`: Most sitemap URLs have no <lastmod>. Engines use it to find fresh pages.
- **info** `sitemap-other-origin`: The sitemap lists URLs on another origin. Normal on a local preview. With --sitemap they were rewritten to http://localhost:8787.
  - https://golf.zander.wtf
- **info** `llms-txt-missing`: No /llms.txt. Google Search ignores it. Some other AI tools read it.
- **info** `robots-no-ai-policy`: robots.txt names no AI crawler. State the policy for each purpose so it is not left to defaults.

## Page: http://localhost:8787/

- Title: Short Game: pitch and putt the 2026 majors
- Description: A 3D pitch-and-putt game on the real greens of the 2026 majors: Augusta National, Aronimink, Shinnecock Hills and Royal Birkdale. Pitch on from off the green, then putt out. Fewest shots wins.
- H1: Short Game
- First H2: (none)
- First paragraph: Pitch and putt on the real greens of this year's four majors: Augusta National (The Masters), Aronimink (PGA Championship), Shinnecock Hills (U.S. Open) and Royal Birkdale (The Open). The shapes come from OpenStreetMap and the slopes from 1 m LiDAR scans, so every break is where it is on the course.
- JSON-LD types: VideoGame, Person
- Dates: published -, modified -
- Words in raw HTML: 81, after rendering: 771

### Findings

- **error** `js-only-content`: 454 of 771 words appear only after JavaScript runs. Most AI crawlers never run it.
  - The stimp reading is a gauge of how fast the greens are: the higher it is, the faster the ball rolls.
  - 8–10: a typical club course
  - 13–14: Augusta in Masters week
  - Drag anywhere and pull back to pitch it on · right-drag to look around
  - Where do you want to play?
  - Pitch and putt on the real greens of this year's four majors. The shapes come from OpenStreetMap and the slopes from 1 m
  - Read the green with Slope.
  - It puts arrows on the green that point downhill
  - . Aim above the hole to allow for the break.
  - Hole out in as few shots as you can. Each hole starts on the fairway or rough short of the green: pitch it on, then putt
  - and 24 more
- **warn** `og-missing`: Open Graph tags are missing.
  - og:image
- **info** `description-length`: The meta description is 192 characters. Aim for about 150-160.
  - A 3D pitch-and-putt game on the real greens of the 2026 majors: Augusta National, Aronimink, Shinnecock Hills and Royal Birkdale. Pitch on from off the green, then putt out. Fewest shots wins.

