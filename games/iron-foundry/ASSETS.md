# Iron Foundry asset ledger

Everything in Iron Foundry is **code-built** by default: shapes and procedural textures in TypeScript, sound effects in ZzFX and music in Tone.js. This ledger lists every asset that is **not** code-built.

Only three kinds are allowed: CC0 imports (Kenney, Poly Haven, ambientCG, or Quaternius kits marked CC0), the Co-designer's own drawings, and **Axel's origin art**. Axel started as a picture the Co-designer prompted in ChatGPT, so that one AI-generated image is the exception, kept as the design brief. Otherwise there are no AI-generated models, images, voices or music (see [#29](https://github.com/stoudtio/co-op-mode/issues/29)).

`specs/assets.test.ts` fails the build if a non-code asset under `public/`, `src/` or `design/` is missing from the table below. The editing platform builds each Episode's credits from it.

| Path | What it is | Source | Licence | URL |
|---|---|---|---|---|
| `design/axel.png` | Axel's origin concept art, the design brief (not shipped in the game) | The Co-designer's prompt, generated with ChatGPT (AI-generated) | Output owned by the account holder under OpenAI's Terms of Use | https://openai.com/policies/terms-of-use/ |
