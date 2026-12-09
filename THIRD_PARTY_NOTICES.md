# Third-party notices

This file lists third-party code that is copied (vendored or ported) into this
repository, outside of the packages installed through `package.json`.
Dependencies installed by pnpm keep their own licenses in `node_modules/`.
The AI gateways under `gateway/` are AGPL-3.0 and carry their own `LICENSE`,
`NOTICE` and `UPSTREAM.md`.

## gemini-watermark-remover (MIT)

- Location: `vendor/gemini-watermark-remover/` (pristine copy, never edited by
  hand; see `vendor/gemini-watermark-remover/UPSTREAM.md` for the exact commit
  and the sync procedure).
- Upstream: https://github.com/GargantuaX/gemini-watermark-remover
  (npm package `@pilio/gemini-watermark-remover`). The reverse alpha blending
  algorithm originates from https://github.com/allenk/GeminiWatermarkTool (MIT).
- Used for: removing the VISIBLE Gemini sparkle watermark only. It does not
  remove invisible watermarks such as SynthID, and this project does not try to.

```
MIT License

Copyright (c) 2025 Jad
Copyright (c) 2024 AllenK (Kwyshell)

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Files derived from giapducthang/topskill (same owner, private repository)

Ported at commit `b958cc7` and adapted for this project (changes marked
`GEN-IMAGE` where the file is otherwise kept close to the source):

| File here                                                     | Source in topskill                                                         |
| ------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `vendor/watermark-worker.mjs`                                 | `vendor/watermark-worker.mjs`                                              |
| `src/server/image/watermark.ts` (+ `.test.ts`)                | `src/lib/watermark.ts`, `test/lib/watermark-remover.test.ts`               |
| `src/server/image/exif/exif-writer.ts` (+ `.test.ts`)         | `src/lib/tools/exif-writer.ts`, `test/library/exif-writer.test.ts`         |
| `src/server/image/exif/camera-profiles.ts` (+ `.test.ts`)     | `src/lib/tools/camera-profiles.ts`, `test/library/camera-profiles.test.ts` |
| `src/server/image/exif/strip-metadata.ts` (+ `.test.ts`)      | `src/lib/tools/strip-metadata.ts`, `test/library/image-tool.test.ts`       |
| `vendor/gemini-watermark-remover/UPSTREAM.md`, `package.json` | same paths                                                                 |
