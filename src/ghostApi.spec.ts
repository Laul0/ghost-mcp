import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('axios', () => ({
    default: vi.fn(),
}));

vi.mock('./config', () => ({
    GHOST_API_URL: 'https://example.ghost.io',
    GHOST_ADMIN_API_KEY: 'fallback-id:fallback-secret',
    GHOST_API_VERSION: 'v5.0',
}));

describe('ghostApi', () => {
    beforeEach(() => {
        vi.resetModules();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('bounds every request with a timeout', async () => {
        const axios = (await import('axios')).default as unknown as ReturnType<typeof vi.fn>;
        (axios as any).mockResolvedValue({ data: { ok: true } });

        const { makeRequestWithTimeout, REQUEST_TIMEOUT_MS } = await import('./ghostApi');
        await makeRequestWithTimeout({ url: 'https://example.ghost.io/ghost/api/admin/posts/', method: 'GET' });

        expect(axios).toHaveBeenCalledWith(
            expect.objectContaining({ timeout: REQUEST_TIMEOUT_MS })
        );
    });

    it('retries a transient connection failure once for reads', async () => {
        vi.useFakeTimers();
        const axios = vi.mocked((await import('axios')).default);
        axios.mockReset();
        axios.mockRejectedValueOnce(Object.assign(new Error('connection failed'), { code: 'ETIMEDOUT' }));
        axios.mockResolvedValueOnce({ data: { ok: true } });
        const { makeRequestWithTimeout } = await import('./ghostApi');

        const result = makeRequestWithTimeout({ url: 'https://example.ghost.io/posts/', method: 'GET' });
        await vi.runAllTimersAsync();
        await expect(result).resolves.toEqual({ ok: true });
        expect(axios).toHaveBeenCalledTimes(2);
    });

    it('retries a dual-stack aggregate connection failure at most once', async () => {
        vi.useFakeTimers();
        const axios = vi.mocked((await import('axios')).default);
        axios.mockReset();
        const error = new AggregateError([
            Object.assign(new Error('IPv4 timed out'), { code: 'ETIMEDOUT' }),
            Object.assign(new Error('IPv6 unreachable'), { code: 'ENETUNREACH' }),
        ]);
        axios.mockRejectedValue(error);
        const { makeRequestWithTimeout } = await import('./ghostApi');

        const result = makeRequestWithTimeout({ url: 'https://example.ghost.io/posts/', method: 'get' });
        const assertion = expect(result).rejects.toBe(error);
        await vi.runAllTimersAsync();
        await assertion;
        expect(axios).toHaveBeenCalledTimes(2);
    });

    it.each([
        { method: 'PUT', error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) },
        { method: 'POST', error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) },
        { method: 'DELETE', error: Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' }) },
        { method: 'GET', error: Object.assign(new Error('rate limited'), { response: { status: 429 }, code: 'ETIMEDOUT' }) },
        { method: 'GET', error: Object.assign(new Error('invalid request'), { code: 'ERR_BAD_REQUEST' }) },
    ])('does not retry $method errors that are unsafe or not transient network failures', async ({ method, error }) => {
        const axios = vi.mocked((await import('axios')).default);
        axios.mockReset();
        axios.mockRejectedValue(error);
        const { makeRequestWithTimeout } = await import('./ghostApi');

        await expect(makeRequestWithTimeout({ url: 'https://example.ghost.io/posts/', method })).rejects.toBe(error);
        expect(axios).toHaveBeenCalledTimes(1);
    });

    it('falls back to the server-configured admin key when no per-request context is set', async () => {
        const { getRuntimeCredentials } = await import('./ghostApi');
        expect(getRuntimeCredentials()).toEqual({ key: 'fallback-id:fallback-secret', version: 'v5.0' });
    });

    it('prefers per-request credentials from the request context over the fallback key', async () => {
        const { getRuntimeCredentials } = await import('./ghostApi');
        const { runWithGhostRequestContext } = await import('./requestContext');

        const result = await runWithGhostRequestContext(
            { adminApiKey: 'client-id:client-secret', apiVersion: 'v6.0' },
            async () => getRuntimeCredentials()
        );

        expect(result).toEqual({ key: 'client-id:client-secret', version: 'v6.0' });
    });

    it('throws a clear error when no admin key is available from any source', async () => {
        vi.doMock('./config', () => ({
            GHOST_API_URL: 'https://example.ghost.io',
            GHOST_ADMIN_API_KEY: '',
            GHOST_API_VERSION: 'v5.0',
        }));

        const { getRuntimeCredentials } = await import('./ghostApi');
        expect(() => getRuntimeCredentials()).toThrow(/GHOST_ADMIN_API_KEY is missing/);
    });

    it('authenticates image uploads with each request context', async () => {
        const axios = vi.mocked((await import('axios')).default);
        axios.mockReset();
        axios.mockResolvedValue({ data: { images: [{ url: 'https://example.ghost.io/image.png' }] } });
        const FormData = (await import('form-data')).default;
        const { ghostApiClient, REQUEST_TIMEOUT_MS } = await import('./ghostApi');
        const { runWithGhostRequestContext } = await import('./requestContext');
        const ids = ['1'.repeat(24), '2'.repeat(24)];

        await Promise.all(ids.map(id => runWithGhostRequestContext(
            { adminApiKey: `${id}:${'a'.repeat(64)}`, apiVersion: 'v5.0' },
            async () => {
                const form = new FormData();
                form.append('file', Buffer.from('image'), { filename: 'image.png', contentType: 'image/png' });
                form.append('purpose', 'image');
                return ghostApiClient.images.upload(form);
            },
        )));

        expect(axios).toHaveBeenCalledTimes(2);
        const requests = axios.mock.calls.map(([request]) => request);
        const keyIds = requests.map(request => {
            expect(request).toMatchObject({
                url: 'https://example.ghost.io/ghost/api/admin/images/upload/',
                method: 'POST',
                timeout: REQUEST_TIMEOUT_MS,
                headers: { 'Content-Type': expect.stringMatching(/^multipart\/form-data; boundary=/) },
            });
            const token = request.headers.Authorization.replace(/^Ghost /, '');
            return JSON.parse(Buffer.from(token.split('.')[0], 'base64url').toString()).kid;
        });
        expect(keyIds.sort()).toEqual(ids);
    });
});
