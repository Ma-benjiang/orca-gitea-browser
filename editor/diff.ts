// Reads a unified diff, as Gitea serves it, into files and numbered lines, plus Split pairing.
export type Line = { kind: 'add' | 'del' | 'same' | 'hunk'; old: number | null; new: number | null; text: string }
export type FileDiff = { path: string; from: string | null; status: 'added' | 'deleted' | 'renamed' | 'modified'; binary: boolean; additions: number; deletions: number; lines: Line[] }
export type SplitRow = { kind: 'hunk'; text: string } | { kind: 'pair'; left: Line | null; right: Line | null }

/** Decodes Git C-quoted paths including UTF-8 octal sequences such as `\344\270\255`. */
export function decodeGitPath(raw: string): string {
  const trimmed = raw.replace(/\t$/, '')
  let inner = trimmed
  if (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) {
    inner = trimmed.slice(1, -1)
    const bytes: number[] = []
    for (let i = 0; i < inner.length; i++) {
      if (inner[i] === '\\' && i + 1 < inner.length) {
        const oct = /^[0-7]{3}/.exec(inner.slice(i + 1, i + 4))
        if (oct) {
          bytes.push(parseInt(oct[0], 8))
          i += 3
          continue
        }
        const esc = inner[i + 1]
        const mapped = esc === 'n' ? 10 : esc === 'r' ? 13 : esc === 't' ? 9 : esc === '"' ? 34 : esc === '\\' ? 92 : null
        if (mapped !== null) {
          bytes.push(mapped)
          i += 1
          continue
        }
      }
      const encoded = new TextEncoder().encode(inner[i])
      for (const byte of encoded) bytes.push(byte)
    }
    inner = new TextDecoder('utf-8', { fatal: false }).decode(new Uint8Array(bytes))
  }
  return inner.replace(/^[ab]\//, '')
}

function splitHeaderPaths(names: string): { oldPath: string; newPath: string } {
  const tokens: string[] = []
  let i = 0
  while (i < names.length && tokens.length < 2) {
    while (i < names.length && names[i] === ' ') i++
    if (names[i] === '"') {
      let end = i + 1
      while (end < names.length) {
        if (names[end] === '\\') {
          end += 2
          continue
        }
        if (names[end] === '"') {
          end++
          break
        }
        end++
      }
      tokens.push(names.slice(i, end))
      i = end
    } else {
      break
    }
  }
  if (tokens.length === 2) {
    return { oldPath: decodeGitPath(tokens[0]), newPath: decodeGitPath(tokens[1]) }
  }
  const mid = Math.floor(names.length / 2)
  return { oldPath: decodeGitPath(names.slice(0, mid)), newPath: decodeGitPath(names.slice(mid + 1)) }
}

export function parseDiff(text: string): FileDiff[] {
  const files: FileDiff[] = []
  let file: FileDiff | undefined
  let [before, after, oldLeft, newLeft] = [0, 0, 0, 0]
  for (const row of text.split('\n')) {
    // Inside a hunk its counts decide, so a removed line that reads "-- x" is not taken for a header.
    if (file && (oldLeft > 0 || newLeft > 0) && !row.startsWith('\\')) {
      const mark = row[0] ?? ' '
      const body = row.slice(1)
      if (mark === '+') file.additions++, newLeft--, file.lines.push({ kind: 'add', old: null, new: after++, text: body })
      else if (mark === '-') file.deletions++, oldLeft--, file.lines.push({ kind: 'del', old: before++, new: null, text: body })
      else oldLeft--, newLeft--, file.lines.push({ kind: 'same', old: before++, new: after++, text: body })
      continue
    }
    const start = /^diff --git (.+)$/.exec(row)
    if (start) {
      const { newPath } = splitHeaderPaths(start[1])
      file = { path: newPath, from: null, status: 'modified', binary: false, additions: 0, deletions: 0, lines: [] }
      files.push(file)
      continue
    }
    if (!file) continue
    const hunk = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(row)
    if (hunk) {
      before = Number(hunk[1])
      oldLeft = Number(hunk[2] ?? 1)
      after = Number(hunk[3])
      newLeft = Number(hunk[4] ?? 1)
      file.lines.push({ kind: 'hunk', old: null, new: null, text: row })
    } else if (row.startsWith('new file')) file.status = 'added'
    else if (row.startsWith('deleted file')) file.status = 'deleted'
    else if (row.startsWith('rename from ')) (file.status = 'renamed'), (file.from = decodeGitPath(row.slice(12)))
    else if (row.startsWith('rename to ')) file.path = decodeGitPath(row.slice(10))
    else if (row.startsWith('+++ ') && row !== '+++ /dev/null') file.path = decodeGitPath(row.slice(4))
    else if (row.startsWith('Binary files') || row.startsWith('GIT binary patch')) file.binary = true
  }
  return files
}

/** Pairs adjacent deletions and additions for side-by-side diff display. */
export function toSplitRows(lines: Line[]): SplitRow[] {
  const rows: SplitRow[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.kind === 'hunk') {
      rows.push({ kind: 'hunk', text: line.text })
      i++
    } else if (line.kind === 'same') {
      rows.push({ kind: 'pair', left: line, right: line })
      i++
    } else {
      const dels: Line[] = []
      const adds: Line[] = []
      while (i < lines.length && lines[i].kind === 'del') dels.push(lines[i++])
      while (i < lines.length && lines[i].kind === 'add') adds.push(lines[i++])
      const count = Math.max(dels.length, adds.length)
      for (let j = 0; j < count; j++) {
        rows.push({ kind: 'pair', left: dels[j] ?? null, right: adds[j] ?? null })
      }
    }
  }
  return rows
}
