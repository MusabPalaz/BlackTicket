# L1 Analyst Runbook: source

[`../L1-Analyst-Runbook.pdf`](../L1-Analyst-Runbook.pdf) is made from this folder.

| File | What it holds |
|---|---|
| `runbook.html` | The text. This is the file to edit. |
| `runbook.css` | The look |
| `runbook.js` | Page breaks, section and figure numbers, contents, footers |
| `img/`, `marks.js` | The screenshots, and where their numbered marks go |
| `build-pdf.swift` | Writes the PDF |

## Changing the text

1. Edit `runbook.html`. Open it in a browser to see the finished pages.
   - `<a href="#tasks"></a>` becomes "section 11", whatever number that section has.
   - `class="break"` starts a new page.
   - Each `<li>` of a `legend` explains the mark with the same number.
2. Raise the version on the cover and in `data-footer`.
3. On a Mac with the Xcode command line tools, from the repository root:

   ```bash
   swift docs/runbook/build-pdf.swift
   ```

If a section or a mark is missing, the page and the command say which one.

## Changing a screenshot

Replace the file in `img/`. If the size or the marked places changed, update its line in
`marks.js`: left, top, width and height of each mark, in percent of the picture.

Take screenshots from a test installation with sample data, never from a live one: this
repository is public. The people, accounts and events in the current ones are invented.
