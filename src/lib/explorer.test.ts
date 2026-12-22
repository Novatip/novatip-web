/**
 * src/lib/explorer.test.ts
 *
 * Unit tests for getExplorerUrl.
 *
 * Covers:
 *   - Testnet addresses link to the testnet explorer
 *   - Mainnet addresses link to the public (mainnet) explorer
 *   - The URL structure matches stellar.expert's expected format
 *   - Local networks have no explorer page, so no URL is returned
 */

import { describe, it, expect, vi } from "vitest";
import { getContractExplorerUrl, getExplorerUrl, getTxExplorerUrl } from "./explorer";

const SAMPLE_ADDRESS = "GBOUUKWI3SUIIL75NEZMVYLYU77SIXNN2RNYMNJOJX6WXOICMMAKKKB4";

// Mock config to control network value
const mockConfig = vi.hoisted(() => ({
  stellar: {
    network: "testnet" as "testnet" | "mainnet" | "local",
  },
}));

vi.mock("@/lib/config", async () => {
  const actual = await vi.importActual("@/lib/config");
  return {
    ...actual,
    config: mockConfig,
  };
});

describe("getExplorerUrl", () => {
  it("builds a testnet URL when network is testnet", () => {
    mockConfig.stellar.network = "testnet";
    const url = getExplorerUrl(SAMPLE_ADDRESS);
    expect(url).toBe(`https://stellar.expert/explorer/testnet/account/${SAMPLE_ADDRESS}`);
  });

  it("builds a public (mainnet) URL when network is mainnet", () => {
    mockConfig.stellar.network = "mainnet";
    const url = getExplorerUrl(SAMPLE_ADDRESS);
    expect(url).toBe(`https://stellar.expert/explorer/public/account/${SAMPLE_ADDRESS}`);
  });

  it("returns null when network is local (no explorer page exists)", () => {
    mockConfig.stellar.network = "local";
    expect(getExplorerUrl(SAMPLE_ADDRESS)).toBeNull();
  });
});

describe("getContractExplorerUrl", () => {
  const CONTRACT_ID = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";

  it("builds a testnet contract URL when network is testnet", () => {
    mockConfig.stellar.network = "testnet";
    expect(getContractExplorerUrl(CONTRACT_ID)).toBe(
      `https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`,
    );
  });

  it("builds a public contract URL when network is mainnet", () => {
    mockConfig.stellar.network = "mainnet";
    expect(getContractExplorerUrl(CONTRACT_ID)).toBe(
      `https://stellar.expert/explorer/public/contract/${CONTRACT_ID}`,
    );
  });

  it("returns null when network is local", () => {
    mockConfig.stellar.network = "local";
    expect(getContractExplorerUrl(CONTRACT_ID)).toBeNull();
  });
});

describe("getTxExplorerUrl", () => {
  it("builds a /tx/ URL on testnet and none on a local network", () => {
    mockConfig.stellar.network = "testnet";
    expect(getTxExplorerUrl("abc")).toBe("https://stellar.expert/explorer/testnet/tx/abc");
    mockConfig.stellar.network = "local";
    expect(getTxExplorerUrl("abc")).toBeNull();
  });
});
