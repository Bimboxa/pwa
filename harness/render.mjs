// Renders declarative scenes to PNG with the real editor code of the app.
//
//   node harness/render.mjs harness/scenes/wall2m.json output/wall2m.png
//   node harness/render.mjs harness/scenes/annotations2d output/annotations2d
//
// See harness/README.md for the scene format.

import { mkdir, readdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";

import { openSession } from "./lib/session.mjs";

// <scene.json> <out.png>, or <scenes dir> <out dir> (one PNG per scene,
// sub-folders included).
async function listJobs(scenePath, outPath) {
  if (!(await stat(scenePath)).isDirectory()) {
    return [{ scenePath, outPath }];
  }
  const entries = await readdir(scenePath, { recursive: true });
  return entries
    .filter((entry) => entry.endsWith(".json"))
    .sort()
    .map((entry) => ({
      scenePath: path.join(scenePath, entry),
      outPath: path.join(outPath, entry.replace(/\.json$/, ".png")),
    }));
}

async function main() {
  const [scenePath, outPath] = process.argv.slice(2);
  if (!scenePath || !outPath) {
    console.error(
      "usage: node harness/render.mjs <scene.json | scenes dir> <out.png | out dir>"
    );
    process.exit(1);
  }
  const jobs = await listJobs(scenePath, outPath);
  const session = await openSession();
  let failures = 0;
  try {
    for (const job of jobs) {
      try {
        const scene = JSON.parse(await readFile(job.scenePath, "utf8"));
        const png = await session.render(scene);
        await mkdir(path.dirname(path.resolve(job.outPath)), {
          recursive: true,
        });
        await writeFile(job.outPath, png);
        console.log(`${job.outPath} (${png.length} bytes)`);
      } catch (error) {
        failures += 1;
        console.error(`${job.scenePath}: ${error.message ?? error}`);
      }
    }
  } finally {
    await session.close();
  }
  if (failures) process.exit(1);
}

main().catch((error) => {
  console.error(error.message ?? error);
  process.exit(1);
});
