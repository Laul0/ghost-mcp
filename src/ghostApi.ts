import axios from 'axios';
import GhostAdminAPI from '@tryghost/admin-api';
import { GHOST_API_URL, GHOST_ADMIN_API_KEY, GHOST_API_VERSION } from './config';
import { getGhostRequestContext } from './requestContext';

const clientsByCredential = new Map<string, any>();
const MAX_CACHED_CLIENTS = 100;

// @tryghost/admin-api's default makeRequest has no timeout, so a slow/unreachable
// Ghost instance would hang tool calls indefinitely. Bound every request.
export const REQUEST_TIMEOUT_MS = 15_000;

const TRANSIENT_NETWORK_CODES = new Set([
    'ETIMEDOUT', 'ECONNABORTED', 'ECONNRESET', 'ECONNREFUSED',
    'EAI_AGAIN', 'ENETUNREACH', 'EHOSTUNREACH', 'EPIPE',
]);

function isTransientNetworkError(error: unknown): boolean {
    if (!error || typeof error !== 'object' || ('response' in error && error.response)) return false;
    if ('code' in error && typeof error.code === 'string' && TRANSIENT_NETWORK_CODES.has(error.code)) return true;
    return 'errors' in error && Array.isArray(error.errors)
        && error.errors.some((nested: unknown) =>
            nested !== null && typeof nested === 'object'
            && 'code' in nested && typeof nested.code === 'string'
            && TRANSIENT_NETWORK_CODES.has(nested.code));
}

export async function makeRequestWithTimeout({ url, method, data, params = {}, headers = {} }: {
    url: string;
    method: string;
    data?: unknown;
    params?: Record<string, unknown>;
    headers?: Record<string, string>;
}) {
    const request = {
        url,
        method,
        params,
        data,
        headers,
        timeout: REQUEST_TIMEOUT_MS,
        maxContentLength: Infinity,
        maxBodyLength: Infinity,
        paramsSerializer(parameters: any) {
            return Object.keys(parameters).reduce((parts: string[], key) => {
                const val = encodeURIComponent(([] as unknown[]).concat(parameters[key]).join(','));
                return parts.concat(`${key}=${val}`);
            }, [] as string[]).join('&');
        }
    } as any;

    try {
        return (await axios(request)).data;
    } catch (error) {
        if (method.toUpperCase() !== 'GET' || !isTransientNetworkError(error)) throw error;
        // Jitter reduces synchronized retries when several clients lose connectivity.
        await new Promise(resolve => setTimeout(resolve, 250 + Math.random() * 250));
        return (await axios(request)).data;
    }
}

export function getRuntimeCredentials(): { key: string; version: string } {
    const context = getGhostRequestContext();

    const key = context?.adminApiKey || GHOST_ADMIN_API_KEY;
    const version = context?.apiVersion || GHOST_API_VERSION;

    if (!key) {
        throw new Error(
            'GHOST_ADMIN_API_KEY is missing. For HTTP transport, send an Authorization bearer token (or legacy x-ghost-admin-api-key) in MCP client headers. For stdio transport, set GHOST_ADMIN_API_KEY in the client env.'
        );
    }

    return { key, version };
}

function getGhostApiClient(): any {
    const { key, version } = getRuntimeCredentials();
    const cacheKey = `${version}::${key}`;

    if (!clientsByCredential.has(cacheKey)) {
        if (clientsByCredential.size >= MAX_CACHED_CLIENTS) {
            const oldestKey = clientsByCredential.keys().next().value;
            if (oldestKey) {
                clientsByCredential.delete(oldestKey);
            }
        }

        // Initialize lazily so the MCP server can boot even when no key is set yet.
        clientsByCredential.set(cacheKey, new GhostAdminAPI({
            url: GHOST_API_URL,
            key,
            version,
            makeRequest: makeRequestWithTimeout
        }));
    }

    return clientsByCredential.get(cacheKey);
}

export const ghostApiClient = new Proxy({} as any, {
    get(_target, prop) {
        const client = getGhostApiClient() as unknown as Record<PropertyKey, unknown>;
        const value = Reflect.get(client, prop, client);
        if (typeof value === 'function') {
            return (value as Function).bind(client);
        }
        return value;
    }
});

// You can add helper functions here to wrap API calls and handle errors
// For example:
/*
export async function getPostById(postId: string): Promise<any> {
    try {
        const post = await ghostApiClient.posts.read({ id: postId });
        return post;
    } catch (error) {
        console.error(`Error fetching post ${postId}:`, error);
        throw new Error(`Failed to fetch post ${postId}`);
    }
}
*/
