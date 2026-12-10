// Each call creates an independent Mulberry32 stream; only order generation
// consumes it, so animations, bots and network timing cannot change the menu.
export function seededRandom(seed) {
  let value = seed >>> 0;
  return () => {
    value = (value + 0x6d2b79f5) >>> 0;
    let hash = Math.imul(value ^ (value >>> 15), value | 1);
    hash ^= hash + Math.imul(hash ^ (hash >>> 7), hash | 61);
    return ((hash ^ (hash >>> 14)) >>> 0) / 4294967296;
  };
}
