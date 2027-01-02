// Writes src/lib/world/geo/us-shapes.json: the United States outlines of the Map view, drawn once (us-shapes-draw.ts).
// Source: the U.S. Census Bureau's cartographic boundary files (public domain), in TopoJSON by us-atlas 3 (ISC).
// Run after changing the drawing or us-atlas: npx tsx scripts/gen-us-shapes.ts   (tests/map.test.ts checks it is current)
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { drawUsShapes } from "../src/lib/world/geo/us-shapes-draw";

writeFileSync(join(import.meta.dirname, "../src/lib/world/geo/us-shapes.json"), JSON.stringify(drawUsShapes()) + "\n");
