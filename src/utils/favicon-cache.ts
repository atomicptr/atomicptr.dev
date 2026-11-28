import { cp } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import type { AstroIntegration } from "astro";
import { createFaviconResolver } from "./favicons.ts";

const dir = pathToFileURL(join(process.cwd(), "public", "favicons") + "/");

export const favicon = createFaviconResolver(dir);

export const copyFavicons = (): AstroIntegration => ({
    name: "copy-favicons",
    hooks: {
        "astro:build:done": ({ dir: outDir }) =>
            cp(dir, new URL("favicons/", outDir), { recursive: true }),
    },
});
