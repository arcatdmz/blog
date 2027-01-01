// Textarea offsets and line endings are always based on the live DOM value.
export function planFootnote(body: string, start: number, end: number) {
  const markers = [...body.matchAll(/\[\^([^\s[\]]+)\]/g)];
  const existing = markers.find(match => {
    const left = match.index;
    const right = left + match[0].length;
    return start === end
      ? left <= start && start <= right
      : start === left && end === right;
  });

  if (existing) {
    for (const match of body.matchAll(/^ {0,3}\[\^([^\s[\]]+)\]:.*$/gm)) {
      if (match[1].toLowerCase() === existing[1].toLowerCase())
        return { caret: match.index + match[0].length };
    }
  }

  const used = new Set(markers.map(match => match[1]));
  let number = 1;
  while (used.has(String(number))) number++;
  const marker = existing?.[0] ?? "[^" + number + "]";
  // Replace through EOF once so reference and definition share one native undo.
  const at = existing ? body.length : end;
  const tail = existing ? "" : marker + body.slice(at);
  const ending = existing ? body : tail;
  const gap = ending.endsWith("\n\n")
    ? ""
    : ending.endsWith("\n")
      ? "\n"
      : "\n\n";
  const text = tail + gap + marker + ": ";
  return {
    caret: at + text.length,
    replacement: { start: at, end: body.length, text }
  };
}
