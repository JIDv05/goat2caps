import { useState } from "react";
import type { FileView } from "@goat2caps/shared";
import { errorMessage, http } from "../../lib/api-client.js";

/** Sube comprobantes (foto o PDF) a un endpoint privado y devuelve sus ids. */
export function ProofUpload({ endpoint, files, onChange, label = "+ Comprobante (foto o PDF)" }: {
  endpoint: string; files: FileView[]; onChange: (files: FileView[]) => void; label?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function upload(list: FileList | null) {
    if (!list?.length) return;
    setBusy(true);
    setError(null);
    try {
      const stored: FileView[] = [];
      for (const file of Array.from(list).slice(0, 5 - files.length)) stored.push(await http.upload<FileView>(endpoint, file));
      onChange([...files, ...stored]);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <label className="cursor-pointer rounded-md border border-dashed border-line px-4 py-2 text-xs font-semibold uppercase text-muted hover:border-accent hover:text-paper">
        {busy ? "Subiendo…" : label}
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className="sr-only" disabled={busy} onChange={(event) => void upload(event.target.files)} />
      </label>
      {files.map((file, index) => <a key={file.id} href={file.url} target="_blank" rel="noreferrer" className="text-accent">Comprobante {index + 1}</a>)}
      {error && <span role="alert" className="text-xs text-accent">{error}</span>}
    </div>
  );
}
