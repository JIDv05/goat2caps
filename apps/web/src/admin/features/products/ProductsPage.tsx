import { useState } from "react";
import { Link } from "react-router";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import type { Page, ProductView, TaxonomyView } from "@goat2caps/shared";
import { AvailabilityBadge } from "../../../components/catalog/AvailabilityBadge.js";
import { Button } from "../../../components/ui/Button.js";
import { Alert, Badge, Card, PageHeader, Spinner } from "../../../components/ui/Feedback.js";
import { errorMessage, http } from "../../../lib/api-client.js";
import { useAuth } from "../../../lib/auth.js";
import { formatCents } from "../../../lib/money.js";

const LIMIT = 24;

export function ProductsPage() {
  const auth = useAuth();
  const [filters, setFilters] = useState({ q: "", brandId: "", categoryId: "", availability: "", published: "" });
  const [page, setPage] = useState(1);
  const params = new URLSearchParams({ page: String(page), limit: String(LIMIT) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  const products = useQuery({
    queryKey: ["admin", "products", params.toString()],
    queryFn: () => http.get<Page<ProductView>>(`/api/admin/products?${params.toString()}`),
    placeholderData: keepPreviousData
  });
  const brands = useQuery({ queryKey: ["admin", "brands"], queryFn: () => http.get<TaxonomyView[]>("/api/admin/brands") });
  const categories = useQuery({ queryKey: ["admin", "categories"], queryFn: () => http.get<TaxonomyView[]>("/api/admin/categories") });
  const set = (key: keyof typeof filters) => (value: string) => { setPage(1); setFilters({ ...filters, [key]: value }); };
  const pages = products.data ? Math.max(1, Math.ceil(products.data.total / LIMIT)) : 1;
  const select = "rounded-md border border-line bg-ink px-3 py-2 text-sm";

  return (
    <>
      <PageHeader
        title="Productos"
        description="Modelos publicados en el catálogo. Las unidades físicas se manejan en Inventario."
        actions={auth.can("catalog:write") && <Link to="/admin/productos/nuevo"><Button>Nuevo producto</Button></Link>}
      />
      <Card>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input aria-label="Buscar" placeholder="Buscar por nombre, código o color" className={`${select} lg:col-span-2`} value={filters.q} onChange={(event) => set("q")(event.target.value)} />
          <select aria-label="Marca" className={select} value={filters.brandId} onChange={(event) => set("brandId")(event.target.value)}>
            <option value="">Todas las marcas</option>
            {brands.data?.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
          </select>
          <select aria-label="Categoría" className={select} value={filters.categoryId} onChange={(event) => set("categoryId")(event.target.value)}>
            <option value="">Todas las categorías</option>
            {categories.data?.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
          </select>
          <select aria-label="Disponibilidad" className={select} value={filters.availability} onChange={(event) => set("availability")(event.target.value)}>
            <option value="">Cualquier disponibilidad</option>
            <option value="IN_STOCK">Disponible</option>
            <option value="ON_DEMAND">Bajo pedido</option>
            <option value="UNAVAILABLE">No disponible</option>
          </select>
        </div>
        {products.isPending && <Spinner />}
        {products.error && <Alert>{errorMessage(products.error)}</Alert>}
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {products.data?.items.map((product) => (
            <Link key={product.id} to={`/admin/productos/${product.id}`} className="group overflow-hidden rounded-lg border border-line bg-ink transition-colors hover:border-accent">
              <div className="aspect-square bg-surface-2">
                {product.photos[0]
                  ? <img src={product.photos[0].url} alt={product.photos[0].alt || product.name} className="size-full object-cover" loading="lazy" />
                  : <div className="grid size-full place-items-center text-xs uppercase tracking-widest text-muted">Sin foto</div>}
              </div>
              <div className="space-y-2 p-4">
                <p className="text-xs uppercase tracking-wider text-muted">{product.brand.name} · {product.code}</p>
                <p className="font-semibold group-hover:text-accent">{product.name}</p>
                <p className="font-display text-xl">{formatCents(product.priceCents)}</p>
                <div className="flex flex-wrap gap-1">
                  <AvailabilityBadge availability={product.availability} leadTimeDays={product.onDemand.effectiveLeadTimeDays} />
                  {product.stock.available > 0 && <Badge>{product.stock.available} en stock</Badge>}
                  {!product.published && <Badge tone="neutral">Oculto</Badge>}
                </div>
              </div>
            </Link>
          ))}
        </div>
        {products.data?.items.length === 0 && <p className="py-8 text-center text-sm text-muted">No hay productos con esos filtros.</p>}
        <div className="mt-5 flex items-center justify-between text-sm text-muted">
          <span>{products.data?.total ?? 0} producto(s)</span>
          <div className="space-x-2">
            <Button variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Anterior</Button>
            <Button variant="secondary" disabled={page >= pages} onClick={() => setPage(page + 1)}>Siguiente</Button>
          </div>
        </div>
      </Card>
    </>
  );
}
