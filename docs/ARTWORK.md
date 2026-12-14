# Whitey drawing references

The new drawing guides adapt two Innerscene models made from MakeHuman/MPFB. Innerscene releases both under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). This also covers their use in the website practice examples.

| Download | Local input name | SHA-256 |
| --- | --- | --- |
| [Posable anatomical right hand](https://www.innerscene.com/tools/library/3d-parts/posable-anatomical-right-hand-f6098b4f) | `hand.glb` | `4e9a6219f4147f80fbd29cd4c349e1ae1d59d436d81822a0da8247984cb2d4e9` |
| [Human base mesh with editable 53-bone rig](https://www.innerscene.com/tools/library/3d-parts/human-base-mesh-with-editable-53-bone-rig-8e7c8ab1) | `body.glb` | `f3cd655e44af0a79786b1b4349c4acf1ae342fe6bd0d5fc714e68470dea1b429` |

The normal build uses the ready-to-use files in `src/model/`. To regenerate them, save each GLB above with its local name in one folder and run these commands from the repository root.

```sh
npm ci
node scripts/prepare-poses.mjs path/to/folder
```

The converter checks the hashes, welds UV seams, simplifies the body with meshoptimizer and packs positions, four joint influences per vertex, inverse bind matrices and triangle indices. The hand retains 12,728 source triangles before wrist shaping. The simplified body has 33,254 triangles. No textures or animation clips are required.

Whitey uses Three.js math to pose the meshes. The app adds a flexible wrist, maps nail accents onto the hand, and uses its own joint limits, lighting and outlines. Both meshes work offline.
