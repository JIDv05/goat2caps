import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { AuditView, Page } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { formatDateTime } from "../../../lib/format.js";

const LIMIT = 50;

export function AuditPage() {
  const [page, setPage] = useState(1);
  const [action, setAction] = useState("");
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  if (action) params.set("action", action);
  const audit = useQuery({
    queryKey: ["admin", "audit", page, action],
    queryFn: () => http.get<Page<AuditView>>(`/api/admin/audit?${params.toString()}`),
    placeholderData: keepPreviousData
  });
  const pages = audit.data ? Math.max(1, Math.ceil(audit.data.total / LIMIT)) : 1;

  return (
    <>
      <PageHeader title="Auditoría" description="Registro de solo lectura de cada acción administrativa: quién, cuándo, qué cambió." />
      <Card
        actions={
          <input
            aria-label="Filtrar por acción"
            placeholder="Acción, p. ej. user.created"
            className="rounded-md border border-line bg-ink px-3 py-2 text-sm"
            value={action}
            onChange={(event) => { setPage(1); setAction(event.target.value.trim()); }}
          />
        }
      >
        {audit.isPending && <Spinner />}
        {audit.error && <Alert>{errorMessage(audit.error)}</Alert>}
        {audit.data && (
          <>
            <ul className="divide-y divide-line">
              {audit.data.items.map((entry) => (
                <li key={entry.id} className="grid gap-1 py-3 text-sm sm:grid-cols-[11rem_1fr]">
                  <span className="text-muted">{formatDateTime(entry.occurredAt)}</span>
                  <div>
                    <p><span className="font-semibold">{entry.actor?.name ?? "Sistema"}</span> · <code className="text-accent">{entry.action}</code></p>
                    {(entry.before || entry.after) && (
                      <details className="mt-1 text-xs text-muted">
                        <summary className="cursor-pointer">Ver cambios</summary>
                        <pre className="mt-2 overflow-x-auto rounded bg-ink p-3">{JSON.stringify({ antes: entry.before, despues: entry.after }, null, 2)}</pre>
                      </details>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {audit.data.items.length === 0 && <p className="py-6 text-sm text-muted">Sin registros.</p>}
            <div className="mt-4 flex items-center justify-between text-sm text-muted">
              <span>{audit.data.total} registro(s) · página {page} de {pages}</span>
              <div className="space-x-2">
                <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
                <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </>
  );
}
