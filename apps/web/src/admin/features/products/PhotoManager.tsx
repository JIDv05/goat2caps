import { useState } from "react";
import { FILE_RULES, type FileView } from "@goat2caps/shared";
import { Alert } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";

export interface EditablePhoto {
  fileId: string;
  url: string;
  alt: string;
}

/** Fotos del producto: subir (validadas en el servidor), ordenar y quitar. La primera es la portada. */
export function PhotoManager({ photos, onChange, disabled }: { photos: EditablePhoto[]; onChange: (photos: EditablePhoto[]) => void; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const maxMb = FILE_RULES.PRODUCT_PHOTO.maxBytes / 1024 / 1024;

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setError(null);
    const added: EditablePhoto[] = [];
    try {
      for (const file of Array.from(files).slice(0, 10 - photos.length)) {
        const stored = await http.upload<FileView>("/api/admin/files?kind=PRODUCT_PHOTO", file);
        if (!photos.some((photo) => photo.fileId === stored.id)) added.push({ fileId: stored.id, url: stored.url, alt: "" });
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      onChange([...photos, ...added]);
      setBusy(false);
    }
  }

  const move = (index: number, delta: number) => {
    const next = [...photos];
    const [item] = next.splice(index, 1);
    if (!item) return;
    next.splice(index + delta, 0, item);
    onChange(next);
  };

  return (
    <div className="space-y-3">
      {error && <Alert>{error}</Alert>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
        {photos.map((photo, index) => (
          <figure key={photo.fileId} className="overflow-hidden rounded-md border border-line bg-ink">
            <img src={photo.url} alt={photo.alt || `Foto ${index + 1}`} className="aspect-square w-full object-cover" />
            <figcaption className="space-y-2 p-2">
              <input
                aria-label={`Descripción de la foto ${index + 1}`}
                placeholder="Descripción (opcional)"
                className="w-full rounded border border-line bg-surface px-2 py-1 text-xs"
                value={photo.alt}
                disabled={disabled}
                onChange={(event) => onChange(photos.map((item) => item.fileId === photo.fileId ? { ...item, alt: event.target.value } : item))}
              />
              <div className="flex justify-between text-xs">
                <button type="button" disabled={disabled || index === 0} onClick={() => move(index, -1)} className="text-muted hover:text-paper disabled:opacity-30">← Mover</button>
                <button type="button" disabled={disabled} onClick={() => onChange(photos.filter((item) => item.fileId !== photo.fileId))} className="text-accent">Quitar</button>
              </div>
              {index === 0 && <p className="text-[10px] uppercase tracking-wider text-muted">Portada</p>}
            </figcaption>
          </figure>
        ))}
        {photos.length < 10 && !disabled && (
          <label className="grid aspect-square cursor-pointer place-items-center rounded-md border border-dashed border-line text-center text-xs uppercase tracking-wider text-muted hover:border-accent hover:text-paper">
            <span className="whitespace-pre-line px-2">{busy ? "Subiendo…" : `+ Agregar fotos\nJPG, PNG o WebP · máx. ${maxMb} MB`}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" disabled={busy} onChange={(event) => void upload(event.target.files)} />
          </label>
        )}
      </div>
    </div>
  );
}
