// @ts-check
import sitemap from "@astrojs/sitemap";
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import mdx from "@astrojs/mdx";
import icon from "astro-icon";
import {
    transformerRenderWhitespace,
    transformerNotationDiff,
    transformerNotationFocus,
    transformerMetaHighlight,
} from "@shikijs/transformers";
import linkValidator from "astro-link-validator";
import { satteri } from "@astrojs/markdown-satteri";
import { contentPlugin } from "./src/utils/content-plugin.ts";
import { copyFavicons, favicon } from "./src/utils/favicon-cache.ts";

const site = "https://atomicptr.dev";

export default defineConfig({
    site,

    vite: {
        plugins: [tailwindcss()],
    },

    markdown: {
        processor: satteri({ hastPlugins: [contentPlugin({ site, favicon })] }),
        shikiConfig: {
            theme: "catppuccin-mocha",
            transformers: [
                transformerRenderWhitespace({ position: "all" }),
                transformerNotationDiff(),
                transformerNotationFocus(),
                transformerMetaHighlight(),
            ],
        },
    },

    integrations: [
        sitemap(),
        mdx(),
        icon(),
        copyFavicons(),
        linkValidator({
            checkExternal: false,
            failOnBrokenLinks: true,
        }),
    ],
});
