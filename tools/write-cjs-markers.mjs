// "type": "module" in each package.json makes Node treat every .js file as ESM. This writes a nested
// package.json into each dist/cjs folder so that Node treats the CJS output as CommonJS.
import { existsSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";

const packagesDir = "packages";

for (const name of readdirSync(packagesDir)) {
    const cjsDir = join(packagesDir, name, "dist", "cjs");

    if (existsSync(cjsDir)) {
        writeFileSync(join(cjsDir, "package.json"), JSON.stringify({ type: "commonjs" }, null, 4) + "\n");
    }
}
