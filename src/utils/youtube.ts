interface YouTubeVideo {
    id: string;
    isShort: boolean;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function parseYouTube(input: string): YouTubeVideo | null {
    const value = input.trim();

    if (VIDEO_ID.test(value)) {
        return { id: value, isShort: false };
    }

    let url: URL;
    try {
        url = new URL(value);
    } catch {
        return null;
    }

    const host = url.hostname.replace(/^(www\.|m\.)/, "");
    const segments = url.pathname.split("/").filter(Boolean);
    let id: string | null = null;
    let isShort = false;

    if (host === "youtu.be") {
        id = segments[0] ?? null;
    } else if (host === "youtube.com" || host === "youtube-nocookie.com") {
        if (segments[0] === "watch") {
            id = url.searchParams.get("v");
        } else if (["shorts", "embed", "live"].includes(segments[0] ?? "")) {
            id = segments[1] ?? null;
            isShort = segments[0] === "shorts";
        }
    }

    return id && VIDEO_ID.test(id) ? { id, isShort } : null;
}

const titleCache = new Map<string, Promise<string | null>>();

export function fetchYouTubeTitle(id: string): Promise<string | null> {
    let title = titleCache.get(id);

    if (!title) {
        title = requestTitle(id);
        titleCache.set(id, title);
    }

    return title;
}

async function requestTitle(id: string): Promise<string | null> {
    const endpoint = new URL("https://www.youtube.com/oembed");
    endpoint.searchParams.set("url", `https://www.youtube.com/watch?v=${id}`);
    endpoint.searchParams.set("format", "json");

    try {
        const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });

        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }

        const { title } = (await response.json()) as { title?: unknown };

        return typeof title === "string" && title ? title : null;
    } catch (error) {
        console.warn(`[YouTube] could not fetch title for ${id}: ${error}`);
        return null;
    }
}
