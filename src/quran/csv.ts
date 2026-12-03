/**
 * RFC 4180 CSV parser (a state machine over characters; cells hold commas, doubled quotes and
 * line breaks). Cells are returned exactly as written, with only the CSV quoting removed: no
 * trimming, no normalising (PRD "Text rule"). Records end at CRLF or LF outside quotes.
 */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  let i = 0;
  const n = text.length;
  const endCell = () => {
    row.push(cell);
    cell = "";
  };
  const endRow = () => {
    endCell();
    rows.push(row);
    row = [];
  };
  while (i < n) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 2;
          continue;
        }
        quoted = false;
        i++;
        continue;
      }
      cell += ch;
      i++;
      continue;
    }
    if (ch === '"' && cell.length === 0) {
      quoted = true;
      i++;
    } else if (ch === ",") {
      endCell();
      i++;
    } else if (ch === "\r" && text[i + 1] === "\n") {
      endRow();
      i += 2;
    } else if (ch === "\n") {
      endRow();
      i++;
    } else {
      cell += ch;
      i++;
    }
  }
  // A last record without a line break (a file ending in a line break adds no empty record).
  if (cell.length > 0 || row.length > 0) endRow();
  return rows;
}
