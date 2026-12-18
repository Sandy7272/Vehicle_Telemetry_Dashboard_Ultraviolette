// Regenerates public/demo_rides.csv from the seeded generator: bun scripts/generate-demo.ts
import { writeFileSync } from "node:fs";
import { generateDemoCsv } from "../src/data/generator";

writeFileSync(new URL("../public/demo_rides.csv", import.meta.url), generateDemoCsv());
console.log("Wrote public/demo_rides.csv");
