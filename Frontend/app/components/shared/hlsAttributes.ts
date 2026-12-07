const VARIABLE_REFERENCE = /\{\$([A-Za-z0-9_-]+)\}/g;

type AttributeMap = Record<string, string>;

export function parseAttributes(raw: string, vars?: Map<string, string>): AttributeMap {
  const attrs: AttributeMap = {};
  let key = "";
  let value = "";
  let inValue = false;
  let inQuotes = false;
  let quoted = false;

  const flush = () => {
    const name = key.trim().toLowerCase();
    if (name) {
      const shouldSub = vars && (quoted || value.startsWith("0x") || value.startsWith("0X"));
      attrs[name] = shouldSub ? substituteVars(value, vars) : value;
    }
    key = "";
    value = "";
    inValue = false;
    quoted = false;
  };

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '"') {
      if (inValue && !inQuotes && value.length === 0) quoted = true;
      inQuotes = !inQuotes;
    } else if (ch === "=" && !inValue && !inQuotes) {
      inValue = true;
    } else if (ch === "," && !inQuotes) {
      flush();
    } else if (inValue) {
      value += ch;
    } else {
      key += ch;
    }
  }
  flush();
  return attrs;
}

export function substituteVars(text: string, vars: Map<string, string>): string {
  if (!vars.size || !text.includes("{$")) return text;
  return text.replaceAll(VARIABLE_REFERENCE, (match, name: string) => vars.get(name) ?? match);
}
