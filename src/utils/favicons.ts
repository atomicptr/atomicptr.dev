import { execFile } from "node:child_process";
import { access, mkdir, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const HOSTNAME = /^[a-z0-9.-]+$/;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const faviconHost = (href: string): string | null => {
    try {
        const host = new URL(href).hostname.replace(/^www\./, "");

        return HOSTNAME.test(host) ? host : null;
    } catch {
        return null;
    }
};

const optimize = (file: URL): Promise<unknown> =>
    promisify(execFile)("optipng", ["-quiet", "-o7", "-strip", "all", fileURLToPath(file)]).catch(
        () => undefined,
    );

async function download(host: string, dir: URL, file: URL): Promise<boolean> {
    const endpoint = `https://www.google.com/s2/favicons?domain=${host}&sz=32`;

    try {
        const response = await fetch(endpoint, { signal: AbortSignal.timeout(5000) });
        const bytes = new Uint8Array(await response.arrayBuffer());

        if (!response.ok || !PNG_SIGNATURE.every((byte, i) => bytes[i] === byte)) {
            console.warn(`[favicons] no favicon for ${host} (HTTP ${response.status})`);
            return false;
        }

        const temp = new URL(`.${host}.${process.pid}.tmp.png`, dir);

        await mkdir(dir, { recursive: true });
        await writeFile(temp, bytes);
        await optimize(temp);
        await rename(temp, file);

        return true;
    } catch (error) {
        console.warn(`[favicons] could not fetch favicon for ${host}: ${error}`);
        return false;
    }
}

export function createFaviconResolver(dir: URL, publicPath = "/favicons/") {
    const pending = new Map<string, Promise<string | null>>();

    const resolve = async (host: string): Promise<string | null> => {
        const file = new URL(`${host}.png`, dir);
        const cached = await access(file).then(
            () => true,
            () => false,
        );

        return cached || (await download(host, dir, file)) ? `${publicPath}${host}.png` : null;
    };

    return (href: string): Promise<string | null> => {
        const host = faviconHost(href);

        if (!host) {
            return Promise.resolve(null);
        }

        let result = pending.get(host);

        if (!result) {
            result = resolve(host);
            pending.set(host, result);

            void result.then((src) => src ?? pending.delete(host));
        }

        return result;
    };
}

export type FaviconResolver = ReturnType<typeof createFaviconResolver>;
