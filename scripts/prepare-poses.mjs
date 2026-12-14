// Offline converter for the two pinned Innerscene CC0 models. See docs/ARTWORK.md.
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { MeshoptSimplifier } from "meshoptimizer";
await MeshoptSimplifier.ready;
function prepare(name, hash) {
  const data = readFileSync(join(process.argv[2], name + ".glb"));
  if (createHash("sha256").update(data).digest("hex") !== hash) throw Error("Unexpected source for " + name);
  const js = data.readUInt32LE(12),
    g = JSON.parse(data.subarray(20, 20 + js)),
    bin = data.subarray(28 + js);
  const read = (i) => {
    const a = g.accessors[i],
      b = g.bufferViews[a.bufferView],
      C = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }[a.componentType];
    return new C(
      bin.buffer,
      bin.byteOffset + (b.byteOffset || 0) + (a.byteOffset || 0),
      a.count * { VEC3: 3, VEC4: 4, VEC2: 2, MAT4: 16, SCALAR: 1 }[a.type],
    );
  };

  const skin = g.skins[0],
    primitive = g.meshes[0].primitives[0],
    attrs = primitive.attributes;
  const positions = read(attrs.POSITION),
    weights = read(attrs.WEIGHTS_0),
    ids = read(attrs.JOINTS_0),
    inverse = read(skin.inverseBindMatrices);
  const bones = skin.joints.map((node, i) => [g.nodes[node].name, Array.from(inverse.slice(16 * i, 16 * i + 16))]);
  // Weld UV seams and discard textures. The full hand retains its original triangle count.
  const unique = new Map();
  let faces = Uint32Array.from(read(primitive.indices), (i) => {
    const key = positions.subarray(3 * i, 3 * i + 3).join();
    if (!unique.has(key)) unique.set(key, i);
    return unique.get(key);
  });
  if (name === "body") [faces] = MeshoptSimplifier.simplify(faces, positions, 3, 96000, 0.0015);
  const vertices = new Map();
  const triangles = Uint16Array.from(faces, (i) => {
    if (!vertices.has(i)) vertices.set(i, vertices.size);
    return vertices.get(i);
  });
  const count = vertices.size;
  if (count > 65535) throw Error("Too many vertices");
  const coords = new Float32Array(3 * count),
    joints = new Uint8Array(4 * count),
    influence = new Uint8Array(4 * count);
  for (const [i, k] of vertices) {
    coords.set(positions.subarray(3 * i, 3 * i + 3), 3 * k);
    joints.set(ids.subarray(4 * i, 4 * i + 4), 4 * k);
    for (let j = 0; j < 4; j++) influence[4 * k + j] = Math.round(255 * weights[4 * i + j]);
  }
  const json = Buffer.from(JSON.stringify({ bones, count }));
  const header = Buffer.alloc(4 + Math.ceil(json.length / 4) * 4, 32);
  header.writeUInt32LE(header.length);
  json.copy(header, 4);
  const bytes = Buffer.concat([header, ...[coords, joints, influence, triangles].map((v) => Buffer.from(v.buffer))]);
  writeFileSync("src/model/" + name + ".bin", bytes);
  console.log(name, count, faces.length / 3, bytes.length);
}
prepare("hand", "4e9a6219f4147f80fbd29cd4c349e1ae1d59d436d81822a0da8247984cb2d4e9");
prepare("body", "f3cd655e44af0a79786b1b4349c4acf1ae342fe6bd0d5fc714e68470dea1b429");
