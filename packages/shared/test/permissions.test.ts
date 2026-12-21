import { describe, expect, it } from "vitest";
import { PERMISSION_GROUPS, PERMISSION_VALUES } from "../src/permissions.js";
import { CreateRoleSchema } from "../src/schemas/roles.js";

describe("catálogo de permisos", () => {
  it("cada permiso aparece exactamente una vez en los grupos de la pantalla", () => {
    const grouped = PERMISSION_GROUPS.flatMap((group) => group.permissions.map((item) => item.key));
    expect(grouped.sort()).toEqual([...PERMISSION_VALUES].sort());
  });

  it("un rol solo acepta permisos del catálogo y elimina duplicados", () => {
    const parsed = CreateRoleSchema.parse({ key: "ventas", name: "Ventas", permissions: ["orders:read", "orders:read"] });
    expect(parsed.permissions).toEqual(["orders:read"]);
    expect(CreateRoleSchema.safeParse({ key: "x1", name: "X", permissions: ["inventado:todo"] }).success).toBe(false);
  });
});
