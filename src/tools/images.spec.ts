import { beforeEach, describe, expect, it, vi } from "vitest";
import FormData from "form-data";
import GhostAdminAPI from "@tryghost/admin-api";
import { createConnectedClient } from "./testUtils";

const upload = vi.hoisted(() => vi.fn());
vi.mock("../ghostApi", () => ({ ghostApiClient: { images: { upload } } }));

import { registerImageTools } from "./images";

const args = {
    filename: "cover.png",
    content_type: "image/png",
    data_base64: Buffer.from("image bytes").toString("base64"),
};

describe("images_upload", () => {
    beforeEach(() => {
        upload.mockReset();
    });

    it("uploads a multipart form through the Ghost SDK and returns the image URL", async () => {
        const makeRequest = vi.fn(async () => ({
            images: [{ url: "https://example.invalid/content/images/cover.png", ref: "cover" }],
        }));
        const sdk = new GhostAdminAPI({
            url: "https://example.invalid",
            key: `${"0".repeat(24)}:${"0".repeat(64)}`,
            version: "v5.0",
            makeRequest,
        });
        upload.mockImplementation((form: FormData) => sdk.images.upload(form));
        const { client, server } = await createConnectedClient(registerImageTools);

        const result = await client.callTool({
            name: "images_upload",
            arguments: { ...args, purpose: "profile_image", ref: "cover" },
        });

        expect(result).toMatchObject({
            content: [{ type: "text", text: JSON.stringify({ url: "https://example.invalid/content/images/cover.png", ref: "cover" }, null, 2) }],
        });
        expect(upload).toHaveBeenCalledOnce();
        const form = upload.mock.calls[0][0] as FormData;
        const body = form.getBuffer();
        expect(body.includes(Buffer.from("image bytes"))).toBe(true);
        expect(body.toString()).toContain('name="file"; filename="cover.png"');
        expect(body.toString()).toContain("Content-Type: image/png");
        expect(body.toString()).toContain('name="purpose"\r\n\r\nprofile_image');
        expect(body.toString()).toContain('name="ref"\r\n\r\ncover');
        expect(makeRequest).toHaveBeenCalledWith(expect.objectContaining({
            url: "https://example.invalid/ghost/api/admin/images/upload/",
            method: "POST",
            data: form,
            headers: expect.objectContaining({ "Content-Type": expect.stringMatching(/^multipart\/form-data; boundary=/) }),
        }));
        await client.close();
        await server.close();
    });

    it("accepts exactly 700 KiB and defaults the purpose to image", async () => {
        upload.mockResolvedValue({ url: "https://example.invalid/image.png" });
        const { client, server } = await createConnectedClient(registerImageTools);
        const result = await client.callTool({
            name: "images_upload",
            arguments: { ...args, data_base64: Buffer.alloc(700 * 1024).toString("base64") },
        });
        expect(result.isError).toBeFalsy();
        expect(upload.mock.calls[0][0].getBuffer().toString()).toContain('name="purpose"\r\n\r\nimage');
        await client.close();
        await server.close();
    });

    it.each([
        ["missing image", { filename: "cover.png", content_type: "image/png" }],
        ["invalid base64", { ...args, data_base64: "a===" }],
        ["noncanonical base64", { ...args, data_base64: "Zh==" }],
        ["data URL", { ...args, data_base64: "data:image/png;base64,YQ==" }],
        ["oversized image", { ...args, data_base64: Buffer.alloc(700 * 1024 + 1).toString("base64") }],
        ["server file path", { ...args, filename: "../cover.png" }],
        ["extension mismatch", { ...args, filename: "cover.jpg" }],
        ["unsupported type", { ...args, content_type: "text/plain" }],
        ["ICO without icon purpose", { ...args, filename: "cover.ico", content_type: "image/x-icon" }],
        ["unexpected field", { ...args, path: "/etc/passwd" }],
    ])("rejects %s without calling Ghost", async (_label, input) => {
        const { client, server } = await createConnectedClient(registerImageTools);
        const result = await client.callTool({ name: "images_upload", arguments: input });
        expect(result.isError).toBe(true);
        expect(upload).not.toHaveBeenCalled();
        await client.close();
        await server.close();
    });

    it("allows ICO for an icon", async () => {
        upload.mockResolvedValue({ url: "https://example.invalid/icon.ico" });
        const { client, server } = await createConnectedClient(registerImageTools);
        const result = await client.callTool({
            name: "images_upload",
            arguments: { ...args, filename: "icon.ico", content_type: "image/x-icon", purpose: "icon" },
        });
        expect(result.isError).toBeFalsy();
        expect(upload).toHaveBeenCalledOnce();
        await client.close();
        await server.close();
    });

    it("surfaces Ghost upload failures", async () => {
        upload.mockRejectedValue(new Error("Ghost rejected the image"));
        const { client, server } = await createConnectedClient(registerImageTools);
        const result = await client.callTool({ name: "images_upload", arguments: args });
        expect(result).toMatchObject({
            isError: true,
            content: [{ type: "text", text: expect.stringContaining("Ghost rejected the image") }],
        });
        await client.close();
        await server.close();
    });
});
