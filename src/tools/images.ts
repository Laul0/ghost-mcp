import FormData from "form-data";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { ghostApiClient } from "../ghostApi";

const MAX_IMAGE_BYTES = 700 * 1024;
const MAX_BASE64_LENGTH = Math.ceil(MAX_IMAGE_BYTES / 3) * 4;

const extensions = {
  "image/jpeg": [".jpg", ".jpeg"],
  "image/png": [".png"],
  "image/gif": [".gif"],
  "image/webp": [".webp"],
  "image/svg+xml": [".svg"],
  "image/x-icon": [".ico"],
} as const;

const uploadParams = z.strictObject({
  filename: z.string().min(1).max(128)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/)
    .describe("Image filename, without a path; its extension must match content_type, e.g. \"cover.png\"."),
  content_type: z.enum(["image/jpeg", "image/png", "image/gif", "image/webp", "image/svg+xml", "image/x-icon"])
    .describe("Image MIME type; image/x-icon is only allowed for purpose \"icon\"."),
  data_base64: z.string().min(4).max(MAX_BASE64_LENGTH)
    .refine((value) => {
      if (value.length > MAX_BASE64_LENGTH || value.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(value)) {
        return false;
      }
      const bytes = Buffer.from(value, "base64");
      return bytes.length > 0 && bytes.length <= MAX_IMAGE_BYTES && bytes.toString("base64") === value;
    }, "Provide canonical base64 for an image of at most 700 KiB.")
    .describe("Canonical base64-encoded image bytes, without a data URL prefix; maximum decoded size 700 KiB."),
  purpose: z.enum(["image", "profile_image", "icon"]).optional()
    .describe("Ghost image purpose; defaults to \"image\". Profile images and icons must be square."),
  ref: z.string().max(256).optional()
    .describe("Optional reference returned by Ghost with the uploaded image, up to 256 characters."),
}).superRefine((args, ctx) => {
  const filename = args.filename.toLowerCase();
  if (!extensions[args.content_type].some(extension => filename.endsWith(extension))) {
    ctx.addIssue({ code: "custom", path: ["filename"], message: "Filename extension must match content_type." });
  }
  if (args.content_type === "image/x-icon" && args.purpose !== "icon") {
    ctx.addIssue({ code: "custom", path: ["purpose"], message: "ICO images require purpose \"icon\"." });
  }
});

export function registerImageTools(server: McpServer) {
  server.registerTool("images_upload", {
    description: "Upload one image to Ghost and return its URL and optional ref. Use the URL as a post or page feature_image or in content. Provide complete base64 image bytes, a matching filename and MIME type; Ghost validates the image and purpose. Maximum image size is 700 KiB. Example: filename: \"cover.png\", content_type: \"image/png\". Uploading stores a file on the Ghost site.",
    inputSchema: uploadParams,
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async (args) => {
    const form = new FormData();
    form.append("file", Buffer.from(args.data_base64, "base64"), {
      filename: args.filename,
      contentType: args.content_type,
    });
    form.append("purpose", args.purpose ?? "image");
    if (args.ref !== undefined) {
      form.append("ref", args.ref);
    }

    const image = await ghostApiClient.images.upload(form);
    return { content: [{ type: "text", text: JSON.stringify(image, null, 2) }] };
  });
}
