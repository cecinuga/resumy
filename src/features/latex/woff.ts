/**
 * WOFF 1.0 to plain OpenType/TrueType. XeTeX reads .ttf and .otf files only,
 * while the fonts the app already ships (and caches for offline use) are
 * .woff: the same tables, each one zlib-compressed. Unpacking them in the
 * browser keeps a single set of font files for the sheet and the PDF.
 * https://www.w3.org/TR/WOFF/
 */

const WOFF_SIGNATURE = 0x774f4646 // "wOFF"
const WOFF_HEADER = 44
const WOFF_ENTRY = 20
const SFNT_HEADER = 12
const SFNT_ENTRY = 16

interface Table {
  tag: number
  checksum: number
  data: Uint8Array
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream('deflate'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

const padded = (length: number) => (length + 3) & ~3

export async function woffToSfnt(woff: Uint8Array): Promise<Uint8Array<ArrayBuffer>> {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength)
  if (woff.byteLength < WOFF_HEADER || view.getUint32(0) !== WOFF_SIGNATURE) throw new Error('Not a WOFF 1.0 font')
  const flavor = view.getUint32(4)
  const numTables = view.getUint16(12)

  const tables: Table[] = []
  for (let index = 0; index < numTables; index += 1) {
    const entry = WOFF_HEADER + index * WOFF_ENTRY
    const offset = view.getUint32(entry + 4)
    const compLength = view.getUint32(entry + 8)
    const origLength = view.getUint32(entry + 12)
    const stored = woff.subarray(offset, offset + compLength)
    const data = compLength < origLength ? await inflate(stored) : stored
    if (data.byteLength !== origLength) throw new Error('Damaged WOFF table')
    tables.push({ tag: view.getUint32(entry), checksum: view.getUint32(entry + 16), data })
  }

  // The table records stay in tag order, as the WOFF directory already lists them.
  const size = SFNT_HEADER + numTables * SFNT_ENTRY + tables.reduce((total, table) => total + padded(table.data.byteLength), 0)
  const sfnt = new Uint8Array(size)
  const out = new DataView(sfnt.buffer)
  const entrySelector = Math.floor(Math.log2(numTables))
  const searchRange = 2 ** entrySelector * 16
  out.setUint32(0, flavor)
  out.setUint16(4, numTables)
  out.setUint16(6, searchRange)
  out.setUint16(8, entrySelector)
  out.setUint16(10, numTables * 16 - searchRange)

  let offset = SFNT_HEADER + numTables * SFNT_ENTRY
  tables.forEach((table, index) => {
    const record = SFNT_HEADER + index * SFNT_ENTRY
    out.setUint32(record, table.tag)
    out.setUint32(record + 4, table.checksum)
    out.setUint32(record + 8, offset)
    out.setUint32(record + 12, table.data.byteLength)
    sfnt.set(table.data, offset)
    offset += padded(table.data.byteLength)
  })
  return sfnt
}
