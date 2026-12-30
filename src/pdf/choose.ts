import { PDF_ACCEPT } from "./limits";

/**
 * Open the OS file dialog filtered to PDFs. The `<input type="file">` is made for this one pick
 * and put outside the view, so it is never a hidden control inside Settings
 * (US-040-AC7 checks that every Settings control can be reached). `key` marks which control asked.
 */
export function choosePdf(key: string, onFile: (file: File) => void) {
  document.querySelectorAll("input[data-pdf-picker]").forEach((old) => old.remove());
  const input = document.createElement("input");
  input.type = "file";
  input.accept = PDF_ACCEPT;
  input.hidden = true;
  input.setAttribute("data-pdf-picker", key);
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    input.remove();
    if (file) onFile(file);
  });
  input.addEventListener("cancel", () => input.remove());
  document.body.appendChild(input);
  input.click();
}
