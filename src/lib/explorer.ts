/**
 * lib/explorer.ts
 *
 * Helper to build stellar.expert URLs for the configured network.
 *
 * stellar.expert is the canonical Stellar block explorer. It supports both
 * testnet and mainnet (public), and the URL structure is straightforward:
 *   https://stellar.expert/explorer/testnet/account/{address}
 *   https://stellar.expert/explorer/public/account/{address}
 *
 * The network name in the URL is "public" for mainnet, not "mainnet", so
 * the helper maps config.stellar.network to the explorer's naming. Networks
 * the explorer does not serve (e.g. "local") have no page, so no URL is built.
 */

import { config } from "./config";

/**
 * Build a stellar.expert URL for the given address on the configured network.
 *
 * @param address - Stellar public key (G...) to link to
 * @returns Full URL to the account page on stellar.expert, or null when the
 *          configured network is not served by the explorer (e.g. local)
 */
export function getExplorerUrl(address: string): string | null {
  switch (config.stellar.network) {
    case "mainnet":
      // stellar.expert uses "public" for mainnet, not "mainnet"
      return `https://stellar.expert/explorer/public/account/${address}`;
    case "testnet":
      return `https://stellar.expert/explorer/testnet/account/${address}`;
    default:
      return null;
  }
}

/**
 * Build a stellar.expert URL for a contract on the configured network.
 *
 * @param contractId - Soroban contract id (C...) to link to
 * @returns Full URL to the contract page on stellar.expert, or null when the
 *          configured network is not served by the explorer (e.g. local)
 */
export function getContractExplorerUrl(contractId: string): string | null {
  switch (config.stellar.network) {
    case "mainnet":
      return `https://stellar.expert/explorer/public/contract/${contractId}`;
    case "testnet":
      return `https://stellar.expert/explorer/testnet/contract/${contractId}`;
    default:
      return null;
  }
}

/**
 * Build a stellar.expert URL for a transaction on the configured network.
 *
 * @param txHash - Transaction hash to link to
 * @returns Full URL to the transaction page on stellar.expert, or null when the
 *          configured network is not served by the explorer (e.g. local)
 */
export function getTxExplorerUrl(txHash: string): string | null {
  switch (config.stellar.network) {
    case "mainnet":
      return `https://stellar.expert/explorer/public/tx/${txHash}`;
    case "testnet":
      return `https://stellar.expert/explorer/testnet/tx/${txHash}`;
    default:
      return null;
  }
}
