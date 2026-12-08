import { describe, expect, it, vi } from "vitest";
import { executeCode } from "./codeRuntime";

const signal = () => new AbortController().signal;

describe("isolated Code Mode runtime", () => {
    it("awaits host calls and projects JSON without exposing host globals", async () => {
        const call = vi.fn().mockResolvedValue([{ title: "Synthetic", large: "unused" }]);
        await expect(executeCode(`
            const posts = await ghost.call("posts_browse", {limit:1});
            return {title:posts[0].title,process:typeof process,require:typeof require,fetch:typeof fetch};
        `, call, signal())).resolves.toEqual({
            title: "Synthetic", process: "undefined", require: "undefined", fetch: "undefined",
        });
        expect(call).toHaveBeenCalledWith("posts_browse", { limit: 1 }, expect.any(AbortSignal));
    });

    it("isolates globals between executions", async () => {
        await executeCode("globalThis.secret = 123; return true;", vi.fn(), signal());
        await expect(executeCode("return typeof secret;", vi.fn(), signal())).resolves.toBe("undefined");
    });

    it("interrupts infinite synchronous code and can execute again afterward", async () => {
        await expect(executeCode("while(true){}", vi.fn(), signal())).rejects.toThrow();
        await expect(executeCode("return 1;", vi.fn(), signal())).resolves.toBe(1);
    });

    it("interrupts an infinite promise-job loop", async () => {
        await expect(executeCode("while(true){await Promise.resolve();}", vi.fn(), signal())).rejects.toThrow();
    });

    it("limits backend operations even if guest code catches errors", async () => {
        const call = vi.fn().mockResolvedValue(null);
        const result = await executeCode(`
            let errors=0;
            for(let i=0;i<35;i++){try{await ghost.call("posts_browse",{});}catch(e){errors++;}}
            return errors;
        `, call, signal());
        expect(call).toHaveBeenCalledTimes(32);
        expect(result).toBe(3);
    });

    it("rejects oversized output", async () => {
        await expect(executeCode('return "x".repeat(70000);', vi.fn(), signal())).rejects.toThrow(/output byte limit/);
    });

    it("bounds guest memory and leaves the runtime usable afterward", async () => {
        await expect(executeCode('return "x".repeat(40*1024*1024);', vi.fn(), signal())).rejects.toThrow();
        await expect(executeCode("return 2;", vi.fn(), signal())).resolves.toBe(2);
    });

    it("rejects oversized arguments before invoking a host operation", async () => {
        const call = vi.fn();
        await expect(executeCode('return await ghost.call("posts_add",{title:"x".repeat(70000)});', call, signal())).rejects.toThrow(/arguments exceed/);
        expect(call).not.toHaveBeenCalled();
    });

    it("rejects oversized backend responses instead of silently truncating", async () => {
        await expect(executeCode('return await ghost.call("posts_read",{});', async () => "x".repeat(1024 * 1024 + 1), signal())).rejects.toThrow(/response exceeds/);
    });

    it("rejects non-JSON/circular output", async () => {
        await expect(executeCode("const x={};x.x=x;return x;", vi.fn(), signal())).rejects.toThrow();
    });

    it("fails explicitly for a promise that cannot settle", async () => {
        await expect(executeCode("return await new Promise(()=>{});", vi.fn(), signal())).rejects.toThrow(/cannot settle/);
    });

    it("cancels a waiting execution without using disposed handles on late completion", async () => {
        const controller = new AbortController();
        let finish: (value: unknown) => void = () => { throw new Error("Host call not started"); };
        let started: () => void = () => undefined;
        const ready = new Promise<void>(resolve => { started = resolve; });
        const call = () => new Promise<unknown>(resolve => { finish = resolve; started(); });
        const result = executeCode('return await ghost.call("posts_read",{});', call, controller.signal);
        await ready;
        controller.abort();
        await expect(result).rejects.toThrow(/cancelled/);
        finish({ id: "late" });
        await new Promise(resolve => setImmediate(resolve));
        await expect(executeCode("return true;", vi.fn(), signal())).resolves.toBe(true);
    });

    it("rejects unawaited calls instead of claiming completion", async () => {
        await expect(executeCode('ghost.call("posts_add",{});return true;', async () => new Promise(() => undefined), signal())).rejects.toThrow(/Await every/);
    });

    it("does not turn a guest constructor into Node access", async () => {
        await expect(executeCode('return ghost.call.constructor("return typeof process")();', vi.fn(), signal())).resolves.toBe("undefined");
    });
});
