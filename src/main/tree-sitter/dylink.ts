// tree-sitter-wasms ships grammars built with an older Emscripten, whose
// wasm starts with a legacy `dylink` section; web-tree-sitter now reads only
// `dylink.0`. The two hold the same facts, so this rewrites the first as the
// second before loading.

function readLeb(bytes: Uint8Array, at: number): [value: number, next: number] {
  let value = 0;
  let shift = 0;
  for (;;) {
    const byte = bytes[at++];
    value |= (byte & 0x7f) << shift;
    shift += 7;
    if (!(byte & 0x80)) return [value >>> 0, at];
  }
}

function leb(value: number): number[] {
  const out: number[] = [];
  do {
    let byte = value & 0x7f;
    value >>>= 7;
    if (value) byte |= 0x80;
    out.push(byte);
  } while (value);
  return out;
}

const MEM_INFO = 1;
const NEEDED = 2;

/** `wasm` with a legacy `dylink` section rewritten as `dylink.0`; others as they are. */
export function upgradeDylink(wasm: Uint8Array): Uint8Array {
  // A custom section (id 0) right after the 8-byte header.
  if (wasm[8] !== 0) return wasm;
  const [size, start] = readLeb(wasm, 9);
  const end = start + size;
  const [nameLength, nameAt] = readLeb(wasm, start);
  const name = new TextDecoder().decode(
    wasm.subarray(nameAt, nameAt + nameLength),
  );
  if (name !== 'dylink') return wasm;

  // Legacy: memory size and alignment, table size and alignment, then the
  // needed libraries; dylink.0 puts the same in numbered subsections.
  let at = nameAt + nameLength;
  const memInfo: number[] = [];
  for (let i = 0; i < 4; i++) {
    const [value, next] = readLeb(wasm, at);
    memInfo.push(...leb(value));
    at = next;
  }
  const [neededCount] = readLeb(wasm, at);
  const payload = [MEM_INFO, ...leb(memInfo.length), ...memInfo];
  if (neededCount > 0) {
    const needed = Array.from(wasm.subarray(at, end));
    payload.push(NEEDED, ...leb(needed.length), ...needed);
  }
  const newName = Array.from(new TextEncoder().encode('dylink.0'));
  const body = [...leb(newName.length), ...newName, ...payload];
  const section = [0, ...leb(body.length), ...body];

  const out = new Uint8Array(8 + section.length + wasm.length - end);
  out.set(wasm.subarray(0, 8));
  out.set(section, 8);
  out.set(wasm.subarray(end), 8 + section.length);
  return out;
}
