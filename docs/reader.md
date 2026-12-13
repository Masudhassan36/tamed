# TAMED Reader

Article routes render one semantic manuscript on the server. `ImmersiveReader` receives it as a React child, so the interactive reader does not import the article database into its client bundle. Without JavaScript the manuscript remains a scrolling article.

Book mode opens with a dedicated cover and large title, with no manuscript text or editorial metadata. Subsequent pages use CSS column fragmentation. One page or a two-page spread fills the reading viewport. A turn advances by the viewport width **plus the column gutter**. An invisible trailing marker reserves the remaining space on an incomplete final spread. The cover is counted separately. Font changes and resizing repaginate around the same text position.

Reading position is a rendered block ID plus an offset into its text nodes, not a page number. It is restored after font loading, resizing, mode changes, and settings changes. Preferences and progress stay on the device. Guest bookmarks, coloured highlights and notes stay locally; signing in enables a private synced reading library, with explicit import of device passages. Earlier bookmarks remain visible in Contents. Public reading still works if storage is unavailable. See `writer-accounts.md` for backend setup.

## Editorial sections

Existing rendered headings populate Contents. For imported manuscripts, mark reviewed chapter/section paragraphs in `manuscript-formats.json` using the optional fields:

```json
{
  "heading": 2,
  "sectionId": "chapter-one",
  "runs": [{ "text": "Chapter One" }]
}
```

Use `heading: 3` for a subsection. Keep `sectionId` unique within a work and retain it through editorial changes. A link such as `/article/<slug>#chapter-one` opens that section in either reading mode. Unmarked imported paragraphs are not promoted to headings. Existing plain-text articles continue to use the existing heading classification. Works without headings display Beginning only.

Generated paragraph IDs remain consistent across screen/layout changes. Inserting or rearranging paragraphs can change generated IDs; explicit section IDs remain the durable editorial links. Highlights are reapplied only when the saved range text still matches. Reading positions do not sync between devices. This is not an offline ebook download system.

## Verification

Run `npm run build`, `npx tsc --noEmit`, and ESLint on the reader files. With a local server running, `node scripts/reader-smoke.mjs` exercises real article content with Playwright. Install Playwright separately or supply its absolute module directory in `PLAYWRIGHT_MODULE`; set `READER_BASE_URL` to test a different local port. Screenshots are written under `outputs/reader/`.

The smoke test covers book/article continuity, typography settings, themes, bookmarks, reload/resume, contents, first/last spread alignment, tablet/mobile resizing, keyboard and native touch page turns, vertical-gesture rejection, quiet mode, finish/discussion, poetry, Bengali, landscape, no-JavaScript rendering, and unavailable storage. Real iOS Safari and Android hardware testing remains a release check.
