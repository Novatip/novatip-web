import { describe, it, expect } from "vitest";
import { isPublicWebhookUrl } from "./webhooks";

describe("isPublicWebhookUrl", () => {
  it("accepts a public host", () => {
    expect(isPublicWebhookUrl("https://example.com/hook")).toBe(true);
    expect(isPublicWebhookUrl("https://8.8.8.8/hook")).toBe(true);
  });

  it("rejects localhost and .local names", () => {
    expect(isPublicWebhookUrl("https://localhost/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://LOCALHOST:3000/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://printer.local/hook")).toBe(false);
  });

  it("rejects the 127.0.0.0/8 loopback range", () => {
    expect(isPublicWebhookUrl("https://127.0.0.1/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://127.255.255.255/hook")).toBe(false);
  });

  it("rejects the 10.0.0.0/8 range", () => {
    expect(isPublicWebhookUrl("https://10.0.0.1/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://10.255.255.255/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://9.255.255.255/hook")).toBe(true);
    expect(isPublicWebhookUrl("https://11.0.0.1/hook")).toBe(true);
  });

  it("rejects the 192.168.0.0/16 range", () => {
    expect(isPublicWebhookUrl("https://192.168.0.1/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://192.168.255.255/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://192.167.0.1/hook")).toBe(true);
    expect(isPublicWebhookUrl("https://192.169.0.1/hook")).toBe(true);
  });

  it("tests the edges of the 172.16.0.0/12 range", () => {
    expect(isPublicWebhookUrl("https://172.15.255.255/hook")).toBe(true);
    expect(isPublicWebhookUrl("https://172.16.0.0/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://172.20.1.1/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://172.31.255.255/hook")).toBe(false);
    expect(isPublicWebhookUrl("https://172.32.0.0/hook")).toBe(true);
  });

  it("rejects invalid input", () => {
    expect(isPublicWebhookUrl("")).toBe(false);
    expect(isPublicWebhookUrl("   ")).toBe(false);
    expect(isPublicWebhookUrl("not a url")).toBe(false);
  });
});
