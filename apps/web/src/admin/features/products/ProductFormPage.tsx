import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProductView, SettingsView, TaxonomyView } from "@goat2caps/shared";
import { AvailabilityBadge } from "../../../components/catalog/AvailabilityBadge.js";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Card, Notice, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { TextField } from "../../../components/ui/Field.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { centsToInput, formatCents } from "../../../lib/money.js";
import { PhotoManager, type EditablePhoto } from "./PhotoManager.js";

export function ProductFormPage() {
  const { id } = useParams();
  const isNew = !id || id === "nuevo";
  const product = useQuery({
    queryKey: ["admin", "product", id],
    queryFn: () => http.get<ProductView>(`/api/admin/products/${id}`),
    enabled: !isNew
  });
  if (!isNew && product.isPending) return <Spinner />;
  if (product.error) return <Alert>{errorMessage(product.error)}</Alert>;
  return <ProductForm key={product.data?.updatedAt ?? "new"} product={isNew ? null : product.data ?? null} />;
}

function ProductForm({ product }: { product: ProductView | null }) {
  const auth = useAuth();
  const canWrite = auth.can("catalog:write");
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const brands = useQuery({ queryKey: ["admin", "brands"], queryFn: () => http.get<TaxonomyView[]>("/api/admin/brands") });
  const categories = useQuery({ queryKey: ["admin", "categories"], queryFn: () => http.get<TaxonomyView[]>("/api/admin/categories") });
  const settings = useQuery({ queryKey: ["admin", "settings"], queryFn: () => http.get<SettingsView>("/api/admin/settings"), enabled: auth.can("settings:manage") });
  const [photos, setPhotos] = useState<EditablePhoto[]>(product?.photos ?? []);
  const [categoryIds, setCategoryIds] = useState<string[]>(product?.categories.map((category) => category.id) ?? []);
  const [onDemand, setOnDemand] = useState(product?.onDemand.enabled ?? false);
  // Tras crear se navega a la ficha nueva: el aviso viaja en el estado de la navegación.
  const [saved, setSaved] = useState(Boolean((location.state as { created?: boolean } | null)?.created));

  const save = useMutation({
    mutationFn: (body: Record<string, unknown>) => product
      ? http.patch<ProductView>(`/api/admin/products/${product.id}`, body)
      : http.post<ProductView>("/api/admin/products", body),
    onSuccess: (saved) => {
      void queryClient.invalidateQueries({ queryKey: ["admin", "products"] });
      queryClient.setQueryData(["admin", "product", saved.id], saved);
      setSaved(true);
      if (!product) navigate(`/admin/productos/${saved.id}`, { replace: true, state: { created: true } });
    }
  });

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaved(false);
    const form = new FormData(event.currentTarget);
    const text = (name: string) => String(form.get(name) ?? "").trim();
    const leadTime = text("leadTimeDays");
    save.mutate({
      name: text("name"),
      description: text("description"),
      brandId: text("brandId"),
      categoryIds,
      price: text("price"),
      photos: photos.map((photo) => ({ fileId: photo.fileId, alt: photo.alt })),
      attributes: { color: text("color"), material: text("material"), closure: text("closure"), fit: text("fit") },
      onDemand: { enabled: onDemand, leadTimeDays: leadTime ? Number(leadTime) : null, referenceCost: text("referenceCost") },
      published: form.get("published") === "on",
      featured: form.get("featured") === "on"
    });
  }

  const activeCategories = categories.data?.filter((category) => category.active || categoryIds.includes(category.id)) ?? [];
  const defaultLead = settings.data?.defaultLeadTimeDays ?? product?.onDemand.effectiveLeadTimeDays ?? 7;

  return (
    <>
      <PageHeader
        title={product ? product.name : "Nuevo producto"}
        description={product ? `${product.code} · ${formatCents(product.priceCents)}` : "El producto se crea sin unidades; las existencias se registran en Inventario."}
        actions={<Link to="/admin/productos" className="text-sm font-semibold uppercase text-muted hover:text-paper">← Productos</Link>}
      />
      <form onSubmit={onSubmit} className="space-y-6">
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        {saved && <Notice>{(location.state as { created?: boolean } | null)?.created && !save.isSuccess ? "Producto creado. Ahora puedes registrar sus unidades en Inventario." : "Producto guardado."}</Notice>}
        {product && (
          <Card>
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <AvailabilityBadge availability={product.availability} leadTimeDays={product.onDemand.effectiveLeadTimeDays} />
              <span>{product.stock.available} disponible(s) · {product.stock.reserved} reservada(s)</span>
              {auth.can("inventory:read") && <Link to={`/admin/inventario?producto=${product.id}`} className="text-accent">Ver inventario →</Link>}
            </div>
          </Card>
        )}
        <Card title="Datos">
          <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-2">
            <TextField label="Nombre" name="name" defaultValue={product?.name} required />
            <TextField label="Precio de venta (L)" name="price" defaultValue={centsToInput(product?.priceCents)} placeholder="1,200.00" inputMode="decimal" required />
            <div className="space-y-1">
              <label htmlFor="brandId" className="block text-xs font-semibold uppercase tracking-wider text-muted">Marca</label>
              <select id="brandId" name="brandId" defaultValue={product?.brand.id ?? ""} required className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm">
                <option value="" disabled>Elige una marca</option>
                {brands.data?.filter((brand) => brand.active || brand.id === product?.brand.id).map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
              </select>
            </div>
            <fieldset className="space-y-1">
              <legend className="text-xs font-semibold uppercase tracking-wider text-muted">Categorías</legend>
              <div className="flex flex-wrap gap-2">
                {activeCategories.map((category) => {
                  const checked = categoryIds.includes(category.id);
                  return (
                    <label key={category.id} className={`cursor-pointer rounded-full border px-3 py-1 text-sm ${checked ? "border-accent bg-accent/15" : "border-line"}`}>
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={checked}
                        onChange={() => setCategoryIds(checked ? categoryIds.filter((value) => value !== category.id) : [...categoryIds, category.id])}
                      />
                      {category.name}
                    </label>
                  );
                })}
              </div>
            </fieldset>
            <div className="space-y-1 sm:col-span-2">
              <label htmlFor="description" className="block text-xs font-semibold uppercase tracking-wider text-muted">Descripción</label>
              <textarea id="description" name="description" rows={4} defaultValue={product?.description} className="w-full rounded-md border border-line bg-ink px-3 py-2 text-sm" />
            </div>
            <TextField label="Color" name="color" defaultValue={product?.attributes.color} />
            <TextField label="Material" name="material" defaultValue={product?.attributes.material} />
            <TextField label="Cierre" name="closure" defaultValue={product?.attributes.closure} placeholder="Snapback, fitted, strapback…" />
            <TextField label="Ajuste / perfil" name="fit" defaultValue={product?.attributes.fit} />
          </fieldset>
        </Card>
        <Card title="Fotos">
          <PhotoManager photos={photos} onChange={setPhotos} disabled={!canWrite} />
        </Card>
        <Card title="Venta bajo pedido">
          <fieldset disabled={!canWrite} className="grid gap-4 sm:grid-cols-3">
            <label className="flex items-center gap-2 text-sm sm:col-span-3">
              <input type="checkbox" className="accent-accent" checked={onDemand} onChange={(event) => setOnDemand(event.target.checked)} />
              Se puede encargar al proveedor aunque no haya unidades en stock
            </label>
            {onDemand && (
              <>
                <TextField label="Tiempo estimado (días)" name="leadTimeDays" type="number" min={1} max={120} defaultValue={product?.onDemand.leadTimeDays ?? ""} hint={`Vacío = ${defaultLead} días (Configuración). Estimación, no garantía.`} />
                <TextField label="Costo de referencia (L)" name="referenceCost" defaultValue={centsToInput(product?.onDemand.referenceCostCents)} hint="Opcional; el costo real se registra en cada adquisición." />
              </>
            )}
          </fieldset>
        </Card>
        <Card title="Publicación">
          <fieldset disabled={!canWrite} className="flex flex-wrap gap-6 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="published" defaultChecked={product?.published ?? false} className="accent-accent" /> Visible en la tienda</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="featured" defaultChecked={product?.featured ?? false} className="accent-accent" /> Destacado en la portada</label>
          </fieldset>
        </Card>
        {canWrite && (
          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={save.isPending}>{product ? "Guardar cambios" : "Crear producto"}</Button>
            {product && (
              <Button
                variant="danger"
                disabled={save.isPending}
                onClick={() => {
                  if (window.confirm(product.active ? "¿Archivar este producto? Se ocultará de la tienda; su historial se conserva." : "¿Restaurar este producto?")) {
                    save.mutate({ active: !product.active });
                  }
                }}
              >
                {product.active ? "Archivar" : "Restaurar"}
              </Button>
            )}
          </div>
        )}
      </form>
    </>
  );
}
