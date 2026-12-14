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
- Used for: removing the visible Gemini sparkle watermark from images the app
  generates.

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
