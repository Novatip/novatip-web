/** Webhook endpoints must use HTTPS before they can receive tip events. */
export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    return new URL(trimmed).protocol === "https:";
  } catch {
    return false;
  }
}

/** Check if a webhook URL appears to target a private or local address. */
export function isPublicWebhookUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  
  try {
    const url = new URL(trimmed);
    const hostname = url.hostname.toLowerCase();
    
    // Check for localhost
    if (hostname === "localhost" || hostname.endsWith(".local")) {
      return false;
    }
    
    // Check for IPv4 private ranges
    const ipv4Match = hostname.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (ipv4Match) {
      const [, a, b] = ipv4Match.map(Number);
      // 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 127.0.0.0/8
      if (a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168)) {
        return false;
      }
    }
    
    return true;
  } catch {
    return false;
  }
}

function normalizeHostname(rawHostname: string): string {
  // Strip IPv6 brackets and trailing FQDN dot, then lowercase.
  return rawHostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.+$/, '');
}

function isIpv4LinkLocal(ipv4: string): boolean {
  const parts = ipv4.split('.');
  if (parts.length !== 4) return false;
  const octets = parts.map((p) => Number(p));
  if (octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  return octets[0] === 169 && octets[1] === 254;
}

function isBlockedHostname(hostname: string): boolean {
  const host = normalizeHostname(hostname);
  if (!host) return true;

  // Exact loopback / unspecified hosts
  if (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    host === '::'
  ) {
    return true;
  }

  // RFC 6761 .localhost and mDNS .local domains (including name.localhost)
  if (host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }

  // IPv4-mapped IPv6 loopback/unspecified/link-local (e.g. ::ffff:127.0.0.1, ::ffff:169.254.169.254)
  if (host.startsWith('::ffff:')) {
    const mapped = host.slice('::ffff:'.length);
    if (mapped === '0.0.0.0' || mapped.startsWith('127.') || isIpv4LinkLocal(mapped)) {
      return true;
    }
  }

  // IPv6 link-local (fe80::/10) and unique local (fc00::/7)
  if (
    host.startsWith('fe80:') ||
    host.startsWith('fe9') ||
    host.startsWith('fea') ||
    host.startsWith('feb') ||
    host.startsWith('fc') ||
    host.startsWith('fd')
  ) {
    return true;
  }

  // IPv4 link-local 169.254.0.0/16 (covers 169.254.169.254 cloud metadata)
  if (isIpv4LinkLocal(host)) {
    return true;
  }

  return false;
}

export function isPublicWebhookUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return false;
  }

  if (isBlockedHostname(parsed.hostname)) {
    return false;
  }

  return true;
}