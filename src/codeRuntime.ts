import { getQuickJS, QuickJSDeferredPromise, QuickJSHandle } from "quickjs-emscripten";
import { performance } from "node:perf_hooks";

export const CODE_LIMITS = {
    sourceChars: 16_000,
    memoryBytes: 32 * 1024 * 1024,
    cpuMs: 100,
    wallMs: 150_000,
    calls: 32,
    argumentBytes: 64 * 1024,
    responseBytes: 1024 * 1024,
    outputBytes: 64 * 1024,
    concurrentExecutions: 8,
} as const;

let activeExecutions = 0;

export async function executeCode(
    code: string,
    call: (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>,
    callerSignal: AbortSignal,
): Promise<unknown> {
    if (activeExecutions >= CODE_LIMITS.concurrentExecutions) {
        throw new Error("Code Mode is busy. Retry this request later.");
    }
    if (code.length > CODE_LIMITS.sourceChars) throw new Error("Code exceeds the source limit.");
    callerSignal.throwIfAborted();
    activeExecutions++;
    try {
        return await runCode(code, call, callerSignal);
    } finally {
        activeExecutions--;
    }
}

async function runCode(
    code: string,
    call: (name: string, args: Record<string, unknown>, signal: AbortSignal) => Promise<unknown>,
    callerSignal: AbortSignal,
): Promise<unknown> {
    const module = await getQuickJS();
    const runtime = module.newRuntime();
    runtime.setMemoryLimit(CODE_LIMITS.memoryBytes);
    runtime.setMaxStackSize(256 * 1024);
    const controller = new AbortController();
    const signal = AbortSignal.any([callerSignal, controller.signal]);
    const timeout = setTimeout(() => controller.abort(new Error("Code execution timed out.")), CODE_LIMITS.wallMs);
    let cpuUsed = 0;
    let segmentStart = performance.now();
    runtime.setInterruptHandler(() => signal.aborted || cpuUsed + performance.now() - segmentStart > CODE_LIMITS.cpuMs);
    const context = runtime.newContext();
    const deferred: QuickJSDeferredPromise[] = [];
    const pending = new Set<Promise<void>>();
    let closed = false;
    let calls = 0;
    let promise: QuickJSHandle | undefined;
    let rejectAbort: (() => void) | undefined;
    const aborted = new Promise<never>((_resolve, reject) => {
        rejectAbort = () => reject(new Error("Code execution cancelled or timed out; completed writes are not rolled back."));
        signal.addEventListener("abort", rejectAbort, { once: true });
    });
    // Keep cancellation observed even when code completes synchronously.
    void aborted.catch(() => undefined);
    function runSegment<T>(fn: () => T): T {
        signal.throwIfAborted();
        segmentStart = performance.now();
        try {
            return fn();
        } finally {
            cpuUsed += performance.now() - segmentStart;
        }
    }
    try {
        const bridge = context.newFunction("ghostCall", (nameHandle, argsHandle) => {
            if (signal.aborted || calls >= CODE_LIMITS.calls) {
                throw new Error("Code execution cancelled or operation limit reached.");
            }
            const name = context.getString(nameHandle);
            const serialized = context.getString(argsHandle);
            if (Buffer.byteLength(serialized) > CODE_LIMITS.argumentBytes) throw new Error("Operation arguments exceed the byte limit.");
            const args: unknown = JSON.parse(serialized);
            if (!args || typeof args !== "object" || Array.isArray(args)) throw new Error("Operation arguments must be a JSON object.");
            calls++;
            const result = context.newPromise();
            deferred.push(result);
            const task = Promise.resolve().then(() => {
                signal.throwIfAborted();
                return call(name, args as Record<string, unknown>, signal);
            }).then(value => {
                if (closed) return;
                const text = JSON.stringify(value ?? null);
                if (Buffer.byteLength(text) > CODE_LIMITS.responseBytes) throw new Error("Operation response exceeds the byte limit; use smaller pages.");
                const handle = context.newString(text);
                result.resolve(handle);
                handle.dispose();
            }).catch(error => {
                if (closed) return;
                const handle = context.newError(error instanceof Error ? error.message : "Ghost operation failed.");
                result.reject(handle);
                handle.dispose();
            }).finally(() => pending.delete(task));
            pending.add(task);
            return result.handle;
        });
        context.setProp(context.global, "__ghostCall", bridge);
        bridge.dispose();
        runSegment(() => context.unwrapResult(context.evalCode(`
            {
                const callHost = __ghostCall;
                delete globalThis.__ghostCall;
                Object.defineProperty(globalThis, "ghost", {
                    value: Object.freeze({call: async (name, args = {}) =>
                        JSON.parse(await callHost(String(name), JSON.stringify(args)))}),
                    writable: false, configurable: false
                });
            }
        `)).dispose());
        promise = runSegment(() => context.unwrapResult(context.evalCode(`
            (async () => {
                const value = await (async () => { ${code}\n })();
                return JSON.stringify(value === undefined ? null : value);
            })()
        `, "ghost-code.js")));
        while (true) {
            runSegment(() => {
                const jobs = runtime.executePendingJobs();
                if (jobs.error) {
                    jobs.error.dispose();
                    throw new Error("Code execution interrupted or failed.");
                }
            });
            const state = context.getPromiseState(promise);
            if (state.type === "rejected") {
                const error: unknown = context.dump(state.error);
                state.error.dispose();
                const message = error && typeof error === "object" && "message" in error && typeof error.message === "string" ? error.message : "Code execution failed.";
                throw new Error(message);
            }
            if (state.type === "fulfilled") {
                const text: unknown = context.dump(state.value);
                state.value.dispose();
                if (typeof text !== "string" || Buffer.byteLength(text) > CODE_LIMITS.outputBytes) {
                    throw new Error("Return a JSON value within the output byte limit.");
                }
                if (pending.size) throw new Error("Await every ghost.call before returning; writes are not rolled back.");
                return JSON.parse(text);
            }
            if (!pending.size) throw new Error("Code returned a promise that cannot settle.");
            await Promise.race([...pending, aborted]);
        }
    } finally {
        closed = true;
        controller.abort();
        clearTimeout(timeout);
        if (rejectAbort) signal.removeEventListener("abort", rejectAbort);
        promise?.dispose();
        for (const result of deferred) result.dispose();
        context.dispose();
        runtime.dispose();
    }
}
