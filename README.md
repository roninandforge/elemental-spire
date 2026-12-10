# Elemental Spire

A small tower defense game that runs in the browser. Defend the Spire against waves of the Hive on a 25 × 25 board
whose path grows a little after every wave.

Built with TypeScript and [Three.js](https://threejs.org/). There are no image, model or sound files: the board,
towers, enemies, effects and audio are all generated in code.

## Play

**Play it in your browser: https://elemental-spire.pages.dev**

Or run it yourself:

```bash
npm ci
npm run dev
```

Then open the address Vite prints (by default `http://127.0.0.1:5173`).

## How it works

- **Four base towers**, one per element: Arc Coil (lightning), Cryo Projector (ice), Thermite Mortar (fire) and
  Mass Driver (physical).
- **Fusion.** Two neighbouring base towers at level 3 or higher fuse into one stronger tower: different elements
  make a dual tower, two of the same make a pure one. Fused towers fuse further using the Cores that bosses drop,
  up to an Apex.
- **A shop between waves** with a small set of offers, rerolls and interest on unspent gold.
- **Walls** go beside the path and slow every enemy that passes them.
- **A boss** arrives every few waves.

## Controls

| Key | Action |
|---|---|
| `1`–`4` | Pick a base tower to place |
| `5` | Wall mode |
| `Space` | Start the next wave |
| `U` / `S` / `G` | Upgrade, sell or fuse the selected tower |
| `B` | Shop |
| `C` | Fusion chart |
| `Tab` | Side panels |
| `P` / `F` | Pause / game speed |
| `M` | Mute |
| `Esc` | Cancel |

## Develop

```bash
npm test          # unit tests (Vitest)
npm run typecheck
npm run build     # production build in dist/
```

The simulation in `src/sim` is deterministic and has no rendering code in it, so it is tested without a browser.
`src/render` draws it with Three.js, and `src/data` holds the numbers for towers, enemies, waves and the shop.

## Contributing

Issues and pull requests are welcome. Before opening a pull request, run `npm test` and `npm run typecheck`.

Pull requests here are checked by [tripline](https://tripline.decisioncircuits.com), which looks at contributor
activity and reports as a check named `tripline`. If it flags an account, it can share that account's login with
other projects that use it.

## Licence

[MIT](LICENSE)
