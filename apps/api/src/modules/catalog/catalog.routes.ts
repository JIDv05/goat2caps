import { Router, type Request, type Response } from "express";
import {
  CreateBrandSchema, CreateCategorySchema, CreateProductSchema, ListProductsQuerySchema, PERMISSIONS,
  UpdateBrandSchema, UpdateCategorySchema, UpdateProductSchema
} from "@goat2caps/shared";
import { z } from "zod";
import { actorOf } from "../../middleware/authenticate.js";
import { requirePermission } from "../../middleware/require-permission.js";
import { parseInput } from "../../middleware/validate.js";
import { objectIdParam } from "../params.js";
import { createProduct, getProduct, listProducts, updateProduct } from "./products.service.js";
import { brandsService, categoriesService } from "./taxonomy.service.js";

const ActiveFilterSchema = z.object({ active: z.enum(["true", "false"]).optional() });

function taxonomyRouter(
  service: typeof brandsService,
  schemas: { create: typeof CreateBrandSchema | typeof CreateCategorySchema; update: typeof UpdateBrandSchema | typeof UpdateCategorySchema },
  notFoundMessage: string
): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.CATALOG_READ);
  const write = requirePermission(PERMISSIONS.CATALOG_WRITE);
  router.get("/", read, async (request: Request, response: Response) => {
    const query = parseInput(ActiveFilterSchema, request.query);
    response.json({ data: await service.list({ active: query.active === undefined ? undefined : query.active === "true" }) });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const input = parseInput(schemas.create, request.body, "INVALID_INPUT");
    response.status(201).json({ data: await service.create(input, actorOf(request)) });
  });
  router.patch("/:id", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", notFoundMessage);
    const input = parseInput(schemas.update, request.body, "INVALID_INPUT");
    response.json({ data: await service.update(id, input, actorOf(request)) });
  });
  return router;
}

export const createBrandsRouter = () => taxonomyRouter(brandsService, { create: CreateBrandSchema, update: UpdateBrandSchema }, "La marca no existe");
export const createCategoriesRouter = () => taxonomyRouter(categoriesService, { create: CreateCategorySchema, update: UpdateCategorySchema }, "La categoría no existe");

export function createProductsRouter(): Router {
  const router = Router();
  const read = requirePermission(PERMISSIONS.CATALOG_READ);
  const write = requirePermission(PERMISSIONS.CATALOG_WRITE);
  router.get("/", read, async (request: Request, response: Response) => {
    response.json({ data: await listProducts(parseInput(ListProductsQuerySchema, request.query)) });
  });
  router.post("/", write, async (request: Request, response: Response) => {
    const input = parseInput(CreateProductSchema, request.body, "INVALID_PRODUCT");
    response.status(201).json({ data: await createProduct(input, actorOf(request)) });
  });
  router.get("/:id", read, async (request: Request, response: Response) => {
    response.json({ data: await getProduct(objectIdParam(request, "id", "El producto no existe")) });
  });
  router.patch("/:id", write, async (request: Request, response: Response) => {
    const id = objectIdParam(request, "id", "El producto no existe");
    const input = parseInput(UpdateProductSchema, request.body, "INVALID_PRODUCT");
    response.json({ data: await updateProduct(id, input, actorOf(request)) });
  });
  return router;
}
