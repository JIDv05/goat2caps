import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { TaxonomyView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";

/** Pantalla común para Marcas y Categorías: crear, renombrar y activar/desactivar (sin borrar). */
export function TaxonomyPage({ kind }: { kind: "brands" | "categories" }) {
  const labels = kind === "brands"
    ? { title: "Marcas", singular: "marca", description: "Marcas de las gorras. Se desactivan en lugar de borrarse para conservar el historial." }
    : { title: "Categorías", singular: "categoría", description: "Estilos o tipos de gorra. Un producto puede estar en varias." };
  const auth = useAuth();
  const canWrite = auth.can("catalog:write");
  const queryClient = useQueryClient();
  const key = ["admin", kind];
  const items = useQuery({ queryKey: key, queryFn: () => http.get<TaxonomyView[]>(`/api/admin/${kind}`) });
  const [editing, setEditing] = useState<string | null>(null);
  const refresh = () => void queryClient.invalidateQueries({ queryKey: key });

  const create = useMutation({
    mutationFn: (name: string) => http.post<TaxonomyView>(`/api/admin/${kind}`, { name }),
    onSuccess: refresh
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => http.patch<TaxonomyView>(`/api/admin/${kind}/${id}`, body),
    onSuccess: () => { setEditing(null); refresh(); }
  });

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    create.mutate(String(new FormData(form).get("name") ?? ""), { onSuccess: () => form.reset() });
  }

  return (
    <>
      <PageHeader title={labels.title} description={labels.description} />
      <div className="space-y-6">
        {canWrite && (
          <Card>
            <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
              <div className="min-w-60 flex-1"><TextField label={`Nueva ${labels.singular}`} name="name" required /></div>
              <Button type="submit" disabled={create.isPending}>Agregar</Button>
            </form>
            {create.error && <div className="mt-3"><Alert>{errorMessage(create.error)}</Alert></div>}
          </Card>
        )}
        {update.error && <Alert>{errorMessage(update.error)}</Alert>}
        <Card>
          {items.isPending && <Spinner />}
          {items.error && <Alert>{errorMessage(items.error)}</Alert>}
          <ul className="divide-y divide-line">
            {items.data?.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 py-3">
                {editing === item.id ? (
                  <form
                    className="flex flex-1 items-center gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      update.mutate({ id: item.id, body: { name: String(new FormData(event.currentTarget).get("name") ?? "") } });
                    }}
                  >
                    <input name="name" defaultValue={item.name} aria-label="Nombre" className="flex-1 rounded-md border border-line bg-ink px-3 py-2 text-sm" autoFocus />
                    <Button type="submit">Guardar</Button>
                    <Button variant="ghost" onClick={() => setEditing(null)}>Cancelar</Button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 font-semibold">{item.name}</span>
                    <span className="text-xs text-muted">{item.productCount} producto(s)</span>
                    {!item.active && <Badge>Inactiva</Badge>}
                    {canWrite && (
                      <span className="space-x-1">
                        <Button variant="ghost" onClick={() => setEditing(item.id)}>Renombrar</Button>
                        <Button variant="ghost" onClick={() => update.mutate({ id: item.id, body: { active: !item.active } })}>
                          {item.active ? "Desactivar" : "Activar"}
                        </Button>
                      </span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
          {items.data?.length === 0 && <p className="py-6 text-sm text-muted">Todavía no hay registros.</p>}
        </Card>
      </div>
    </>
  );
}
