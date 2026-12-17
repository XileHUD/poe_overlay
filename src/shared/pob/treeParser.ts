/**
 * Parse PoB passive tree URLs to extract allocated nodes
 * Based on: https://github.com/HeartofPhos/exile-leveling/blob/main/web/src/state/tree/url-tree.ts
 */

export interface ParsedTreeUrl {
  version: number;
  classId: number;
  ascendancyId: number;
  nodes: string[];
  masteries: Record<string, string>; // nodeId -> effectId
}

function read_u16(buffer: Uint8Array, offset: number): number {
  return (buffer[offset] << 8) | buffer[offset + 1];  // BIG ENDIAN (like exile-leveling)
}

function read_u32(buffer: Uint8Array, offset: number): number {
  return (
    (buffer[offset] << 24) |
    (buffer[offset + 1] << 16) |
    (buffer[offset + 2] << 8) |
    buffer[offset + 3]
  );
}

function decodeBase64Url(data: string): Uint8Array {
  // PoB uses URL-safe base64 variant
  const base64 = data.replace(/-/g, '+').replace(/_/g, '/');
  const binaryString = atob(base64);
  const bytes = new Uint8Array(binaryString.length);
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function parseTreeUrl(url: string): ParsedTreeUrl {
  // Extract the base64 data after the last slash
  const match = /\/([^/]+)$/.exec(url.split(/[?#]/, 1)[0]);
  if (!match?.[1]) {
    throw new Error('Invalid tree URL');
  }

  const data = match[1];
  const buffer = decodeBase64Url(data);

  if (buffer.length < 6) throw new Error('Incomplete tree URL header');
  const version = read_u32(buffer, 0);
  if (version < 1 || version > 6) throw new Error(`Unsupported tree URL version: ${version}`);
  const classId = buffer[4];
  // The next two bits carry a separate, secondary ascendancy.
  const ascendancyId = version >= 4 ? buffer[5] & 3 : 0;

  // v4 and earlier store all remaining words as node IDs. v5 introduced
  // section lengths and cluster nodes, and v6 added mastery pairs.
  const offset = version >= 4 ? 7 : 6;
  const count = version >= 5 ? buffer[6] : (buffer.length - offset) / 2;
  const end = offset + count * 2;
  if (!Number.isInteger(count) || count < 0 || end > buffer.length) {
    throw new Error('Incomplete tree URL nodes');
  }
  const nodes: string[] = [];
  for (let i = offset; i < end; i += 2) nodes.push(String(read_u16(buffer, i)));

  const masteries: Record<string, string> = {};
  if (version >= 5 && end < buffer.length) {
    const clusterEnd = end + 1 + buffer[end] * 2;
    if (clusterEnd > buffer.length) throw new Error('Incomplete tree URL clusters');
    if (version >= 6 && clusterEnd < buffer.length) {
      const masteryEnd = clusterEnd + 1 + buffer[clusterEnd] * 4;
      if (masteryEnd > buffer.length) throw new Error('Incomplete tree URL masteries');
      for (let i = clusterEnd + 1; i < masteryEnd; i += 4) {
        masteries[read_u16(buffer, i + 2)] = String(read_u16(buffer, i));
      }
    }
  }

  return {
    version,
    classId,
    ascendancyId,
    nodes,
    masteries,
  };
}
