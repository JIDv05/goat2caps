import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PERMISSION_GROUPS, SYSTEM_ROLE_KEYS, type RoleView } from "@goat2caps/shared";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";

const ROLES_KEY = ["admin", "roles"] as const;

export function RolesPage() {
  const queryClient = useQueryClient();
  const roles = useQuery({ queryKey: ROLES_KEY, queryFn: () => http.get<RoleView[]>("/api/admin/roles") });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const selected = roles.data?.find((role) => role.id === selectedId) ?? roles.data?.[0] ?? null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ROLES_KEY });

  return (
    <>
      <PageHeader
        title="Roles y permisos"
        description="Los permisos se aplican en el servidor en cada petición. El rol Administrador siempre tiene todos."
        actions={<Button onClick={() => setCreating(!creating)}>{creating ? "Cerrar" : "Nuevo rol"}</Button>}
      />
      {roles.isPending && <Spinner />}
      {roles.error && <Alert>{errorMessage(roles.error)}</Alert>}
      {creating && (
        <CreateRoleForm
          onCreated={(role) => {
            // El rol nuevo entra en la caché antes de seleccionarlo: así el editor nunca muestra
            // otro rol mientras se recarga la lista.
            queryClient.setQueryData<RoleView[]>(ROLES_KEY, (current) => [...(current ?? []), role]);
            setCreating(false);
            setSelectedId(role.id);
            refresh();
          }}
        />
      )}
      {roles.data && (
        <div className="mt-6 grid gap-6 lg:grid-cols-[18rem_1fr]">
          <ul className="space-y-2">
            {roles.data.map((role) => (
              <li key={role.id}>
                <button
                  type="button"
                  onClick={() => setSelectedId(role.id)}
                  className={`w-full rounded-lg border p-4 text-left transition-colors ${selected?.id === role.id ? "border-accent bg-surface-2" : "border-line bg-surface hover:border-muted"}`}
                >
                  <span className="block font-semibold">{role.name}</span>
                  <span className="mt-1 flex flex-wrap gap-1 text-xs text-muted">
                    {role.system && <Badge>Sistema</Badge>}
                    {!role.active && <Badge tone="warning">Inactivo</Badge>}
                    <span>{role.userCount} usuario(s) · {role.permissions.length} permiso(s)</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          {selected && <PermissionEditor key={selected.id + selected.permissions.join()} role={selected} onSaved={refresh} />}
        </div>
      )}
    </>
  );
}

function PermissionEditor({ role, onSaved }: { role: RoleView; onSaved: () => void }) {
  const locked = role.key === SYSTEM_ROLE_KEYS.ADMIN;
  const [granted, setGranted] = useState(() => new Set(role.permissions));
  const [saved, setSaved] = useState(false);
  const save = useMutation({
    mutationFn: () => http.patch<RoleView>(`/api/admin/roles/${role.id}`, { permissions: [...granted] }),
    onSuccess: () => { setSaved(true); onSaved(); }
  });
  const toggle = (key: string) => {
    setSaved(false);
    const next = new Set(granted);
    if (next.has(key)) next.delete(key); else next.add(key);
    setGranted(next);
  };

  return (
    <Card
      title={role.name}
      actions={!locked && <Button onClick={() => save.mutate()} disabled={save.isPending}>Guardar permisos</Button>}
    >
      {role.description && <p className="mb-4 text-sm text-muted">{role.description}</p>}
      {locked && <p className="mb-4 text-sm text-muted">El rol Administrador conserva siempre todos los permisos.</p>}
      {save.error && <Alert>{errorMessage(save.error)}</Alert>}
      {saved && <Notice>Permisos guardados. Se aplican desde la siguiente acción de cada usuario.</Notice>}
      <div className="mt-4 grid gap-5 md:grid-cols-2">
        {PERMISSION_GROUPS.map((group) => (
          <fieldset key={group.module} className="space-y-2">
            <legend className="mb-1 text-xs font-semibold uppercase tracking-wider text-muted">{group.module}</legend>
            {group.permissions.map((permission) => (
              <label key={permission.key} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  className="mt-0.5 accent-accent"
                  checked={granted.has(permission.key)}
                  disabled={locked}
                  onChange={() => toggle(permission.key)}
                />
                <span>{permission.label}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
    </Card>
  );
}

function CreateRoleForm({ onCreated }: { onCreated: (role: RoleView) => void }) {
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) => http.post<RoleView>("/api/admin/roles", body),
    onSuccess: onCreated
  });
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    create.mutate({
      key: String(form.get("key") ?? ""),
      name: String(form.get("name") ?? ""),
      description: String(form.get("description") ?? ""),
      permissions: []
    });
  }
  return (
    <Card title="Nuevo rol">
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-3">
        {create.error && <div className="sm:col-span-3"><Alert>{errorMessage(create.error)}</Alert></div>}
        <TextField label="Nombre" name="name" required />
        <TextField label="Clave" name="key" hint="Minúsculas y guiones, p. ej. ventas" required />
        <TextField label="Descripción" name="description" />
        <div className="sm:col-span-3"><Button type="submit" disabled={create.isPending}>Crear rol</Button></div>
      </form>
    </Card>
  );
}
