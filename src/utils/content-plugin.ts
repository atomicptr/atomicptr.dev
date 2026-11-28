import { satteriCollectHastText } from "@astrojs/markdown-satteri";
import GithubSlugger from "github-slugger";
import type { Element, ElementContent } from "hast";
import type { HastPluginDefinition } from "satteri";
import type { FaviconResolver } from "./favicons.ts";

type RepoHost = "github" | "gitlab";

const REPO_HOSTS: Record<string, RepoHost> = {
    "github.com": "github",
    "gitlab.com": "gitlab",
};

const RESERVED_OWNERS: Record<RepoHost, ReadonlySet<string>> = {
    github: new Set([
        "apps",
        "collections",
        "features",
        "marketplace",
        "orgs",
        "settings",
        "sponsors",
        "topics",
        "users",
    ]),
    gitlab: new Set(["dashboard", "explore", "groups", "help", "users"]),
};

const stripWww = (hostname: string): string => hostname.replace(/^www\./, "");

const parseUrl = (href: string): URL | null => {
    try {
        return new URL(href);
    } catch {
        return null;
    }
};

export const isExternalUrl = (href: string, siteHost: string): boolean => {
    const url = parseUrl(href);

    if (!url || (url.protocol !== "http:" && url.protocol !== "https:")) {
        return false;
    }

    return stripWww(url.hostname) !== stripWww(siteHost);
};

export const parseRepoPath = (href: string): string | null => {
    const url = parseUrl(href);
    const host = url ? REPO_HOSTS[stripWww(url.hostname)] : undefined;

    if (!url || !host) {
        return null;
    }

    const segments = url.pathname.split("/").filter(Boolean);
    const separator = segments.indexOf("-");
    const repoSegments =
        host === "github"
            ? segments.slice(0, 2)
            : segments.slice(0, separator === -1 ? undefined : separator);

    if (repoSegments.length < 2 || RESERVED_OWNERS[host].has(repoSegments[0].toLowerCase())) {
        return null;
    }

    return repoSegments.join("/").replace(/\.git$/, "");
};

const X_HOSTS = new Set(["x.com", "twitter.com", "mobile.twitter.com"]);
const X_RESERVED = new Set(["explore", "hashtag", "home", "i", "intent", "search", "settings"]);

export const parseXHandle = (href: string): string | null => {
    const url = parseUrl(href);

    if (!url || !X_HOSTS.has(stripWww(url.hostname))) {
        return null;
    }

    const segments = url.pathname.split("/").filter(Boolean);
    const [handle] = segments;

    if (
        segments.length !== 1 ||
        !/^\w{1,15}$/.test(handle) ||
        X_RESERVED.has(handle.toLowerCase())
    ) {
        return null;
    }

    return `@${handle}`;
};

const isWhitespace = (node: ElementContent): boolean =>
    node.type === "text" && node.value.trim() === "";

const soleImage = (paragraph: Readonly<Element>): Element | null => {
    const content = paragraph.children.filter((child) => !isWhitespace(child));
    const [image] = content;

    return content.length === 1 && image.type === "element" && image.tagName === "img"
        ? image
        : null;
};

const containsImage = (node: Readonly<Element>): boolean =>
    node.children.some(
        (child) => child.type === "element" && (child.tagName === "img" || containsImage(child)),
    );

const faviconElement = (src: string): Element => ({
    type: "element",
    tagName: "img",
    properties: {
        src,
        alt: "",
        width: 16,
        height: 16,
        loading: "lazy",
        decoding: "async",
        className: ["link-favicon"],
    },
    children: [],
});

const nowrap = (children: ElementContent[]): Element => ({
    type: "element",
    tagName: "span",
    properties: { className: ["link-nowrap"] },
    children,
});

export const withIcon = (icon: Element, children: readonly ElementContent[]): ElementContent[] => {
    const [first, ...rest] = children;

    if (first?.type !== "text") {
        return [icon, ...children];
    }

    const [, word, tail] = first.value.match(/^(\S*)([\s\S]*)$/)!;
    const remainder: ElementContent[] = tail ? [{ type: "text", value: tail }] : [];

    return [nowrap([icon, { type: "text", value: word }]), ...remainder, ...rest];
};

const headingAnchor = (id: string, text: string): Element => ({
    type: "element",
    tagName: "a",
    properties: {
        href: `#${id}`,
        className: ["heading-anchor"],
        ariaLabel: `Link to section: ${text}`,
    },
    children: [],
});

interface ContentPluginOptions {
    site: string;
    favicon?: FaviconResolver;
}

export const contentPlugin = ({
    site,
    favicon,
}: ContentPluginOptions): (() => HastPluginDefinition) => {
    const siteUrl = parseUrl(site);

    if (!siteUrl) {
        throw new Error(`contentPlugin: invalid site URL "${site}"`);
    }

    return () => {
        const slugger = new GithubSlugger();

        return {
            name: "atomicptr-content",
            element: [
                {
                    filter: ["a"],
                    async visit(node, ctx) {
                        const href =
                            typeof node.properties.href === "string" ? node.properties.href : "";

                        if (!isExternalUrl(href, siteUrl.hostname)) {
                            return;
                        }

                        ctx.setProperty(node, "target", "_blank");
                        ctx.setProperty(node, "rel", ["noopener", "noreferrer"]);

                        const label = parseRepoPath(href) ?? parseXHandle(href);
                        const children =
                            label && ctx.textContent(node).trim() === href
                                ? [{ type: "text" as const, value: label }]
                                : node.children;

                        const src = favicon && !containsImage(node) ? await favicon(href) : null;

                        if (src) {
                            ctx.setField(node, "children", withIcon(faviconElement(src), children));
                        } else if (children !== node.children) {
                            ctx.setField(node, "children", children);
                        }
                    },
                },
                {
                    filter: ["p"],
                    visit(node, ctx) {
                        const image = soleImage(node);
                        const caption =
                            typeof image?.properties.alt === "string"
                                ? image.properties.alt.trim()
                                : "";

                        if (!image || !caption) {
                            return;
                        }

                        ctx.replaceNode(node, {
                            type: "element",
                            tagName: "figure",
                            properties: { className: ["image-figure"] },
                            children: [
                                image,
                                {
                                    type: "element",
                                    tagName: "figcaption",
                                    properties: {},
                                    children: [{ type: "text", value: caption }],
                                },
                            ],
                        });
                    },
                },
                {
                    filter: ["h1", "h2", "h3", "h4", "h5", "h6"],
                    visit(node, ctx) {
                        if (node.properties.id === "footnote-label") {
                            return;
                        }

                        const rawText = ctx.textContent(node);
                        const text = rawText.includes("frontmatter")
                            ? satteriCollectHastText(node, ctx.data.astro?.frontmatter ?? {})
                            : rawText;
                        const id =
                            typeof node.properties.id === "string"
                                ? node.properties.id
                                : slugger.slug(text);

                        ctx.setProperty(node, "id", id);
                        ctx.appendChild(node, headingAnchor(id, text.trim()));
                    },
                },
                {
                    filter: ["table"],
                    visit(node, ctx) {
                        ctx.setProperty(node, "className", ["table", "table-zebra"]);
                        ctx.wrapNode(node, {
                            type: "element",
                            tagName: "div",
                            properties: { className: ["table-wrapper"] },
                            children: [],
                        });
                    },
                },
            ],
        };
    };
};
