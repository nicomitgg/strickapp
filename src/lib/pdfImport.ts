interface Item {
  str: string
  transform: number[]
  width: number
  height: number
  hasEOL: boolean
}

interface Line {
  text: string
  y: number
  right: number
  size: number
}

/** Setzt Textstücke zu Zeilen und umbrochene Zeilen wieder zu Absätzen zusammen. */
export function itemsToText(items: Item[]): string {
  const lines: Line[] = []
  let current: Line | undefined
  for (const it of items) {
    const x = it.transform[4]!
    const y = it.transform[5]!
    const size = it.height || Math.abs(it.transform[3]!) || 10
    if (current && Math.abs(current.y - y) > size * 0.5) current = undefined
    if (it.str) {
      if (!current) {
        current = { text: '', y, right: x, size }
        lines.push(current)
      }
      const gap = x - current.right
      if (current.text && gap > size * 0.15 && !/\s$/.test(current.text) && !/^\s/.test(it.str)) current.text += ' '
      current.text += it.str
      current.right = x + it.width
      if (it.str.trim()) current.size = size
    }
    if (it.hasEOL) current = undefined
  }
  const full = lines.filter((l) => l.text.trim())
  const right = Math.max(0, ...full.map((l) => l.right))
  let out = ''
  full.forEach((l, i) => {
    const text = l.text.replace(/\s+/g, ' ').trim()
    const prev = full[i - 1]
    if (!prev) {
      out = text
      return
    }
    const gap = prev.y - l.y
    const wrapped = gap > 0 && gap < l.size * 1.9 && prev.right > right * 0.8
    if (!wrapped) out += (gap > l.size * 1.9 ? '\n\n' : '\n') + text
    else if (/\p{Ll}-$/u.test(out) && /^\p{Ll}/u.test(text) && !/^(?:und|oder|bzw)\b/.test(text)) out = out.slice(0, -1) + text
    else out += (/\d\s?[-–]$/.test(out) ? '' : ' ') + text
  })
  return out
}

export async function readPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const worker = await import('pdfjs-dist/legacy/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdfjs.getDocument({ data })
  try {
    const doc = await task.promise
    const pages: string[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const content = await (await doc.getPage(i)).getTextContent()
      pages.push(itemsToText(content.items.filter((x) => 'str' in x) as Item[]))
    }
    return pages.filter(Boolean).join('\n\n')
  } finally {
    await task.destroy()
  }
}
