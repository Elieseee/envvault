export interface EnvEntry {
  key: string;
  value: string;
  line: number;
}

export interface ParsedEnv {
  entries: EnvEntry[];
  values: Record<string, string>;
  duplicates: Array<{ key: string; lines: number[] }>;
}

const KEY_RE = /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/;

function stripInlineComment(raw: string): string {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle && raw[i - 1] !== "\\") inDouble = !inDouble;
    else if (ch === "#" && !inSingle && !inDouble && (i === 0 || /\s/.test(raw[i - 1]))) {
      return raw.slice(0, i).trim();
    }
  }
  return raw.trim();
}

function unescapeDoubleQuoted(text: string): string {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function parseQuotedValue(
  rawValue: string,
  quote: '"' | "'",
  lines: string[],
  startIdx: number,
): { value: string; nextIdx: number } {
  const afterOpen = rawValue.slice(1);
  let buf = "";
  let current = afterOpen;
  let idx = startIdx;

  while (true) {
    let closePos = -1;
    for (let i = 0; i < current.length; i++) {
      if (current[i] === quote && (quote === "'" || current[i - 1] !== "\\")) {
        closePos = i;
        break;
      }
    }
    if (closePos !== -1) {
      buf += current.slice(0, closePos);
      const value = quote === '"' ? unescapeDoubleQuoted(buf) : buf;
      return { value, nextIdx: idx };
    }
    buf += current + "\n";
    idx += 1;
    if (idx >= lines.length) {
      const value = quote === '"' ? unescapeDoubleQuoted(buf.trimEnd()) : buf.trimEnd();
      return { value, nextIdx: idx - 1 };
    }
    current = lines[idx];
  }
}

export function parseEnv(content: string): ParsedEnv {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const entries: EnvEntry[] = [];
  const values: Record<string, string> = {};
  const lineMap = new Map<string, number[]>();

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const match = KEY_RE.exec(trimmed);
    if (!match) continue;

    const key = match[1];
    const rawRest = match[2];
    let value: string;

    if (rawRest.startsWith('"') || rawRest.startsWith("'")) {
      const quote = rawRest[0] as '"' | "'";
      const parsed = parseQuotedValue(rawRest, quote, lines, i);
      value = parsed.value;
      i = parsed.nextIdx;
    } else {
      value = stripInlineComment(rawRest);
    }

    entries.push({ key, value, line: i + 1 });
    values[key] = value;
    const prevLines = lineMap.get(key) ?? [];
    prevLines.push(i + 1);
    lineMap.set(key, prevLines);
  }

  const duplicates = [...lineMap.entries()]
    .filter(([, ls]) => ls.length > 1)
    .map(([key, ls]) => ({ key, lines: ls }));

  return { entries, values, duplicates };
}

export function serializeEnv(values: Record<string, string>): string {
  const lines: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    const needsQuotes =
      value.includes("\n") ||
      value.includes(" ") ||
      value.includes("#") ||
      value.includes('"') ||
      value.includes("'");
    if (needsQuotes) {
      const escaped = value
        .replace(/\\/g, "\\\\")
        .replace(/"/g, '\\"')
        .replace(/\n/g, "\\n")
        .replace(/\r/g, "\\r")
        .replace(/\t/g, "\\t");
      lines.push(`${key}="${escaped}"`);
    } else {
      lines.push(`${key}=${value}`);
    }
  }
  return lines.join("\n") + (lines.length > 0 ? "\n" : "");
}

export function redactValue(value: string): string {
  if (!value) return "<empty>";
  if (value.length <= 4) return "***";
  if (value.length <= 8) return `${value[0]}***${value[value.length - 1]}`;
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
}
