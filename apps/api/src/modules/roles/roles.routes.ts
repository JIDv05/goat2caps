import { Router } from "express";
import { PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { rolesController } from "./roles.controller.js";

export function createRolesRouter(): Router {
  const router = Router();
  router.use(requirePermission(PERMISSIONS.ROLES_MANAGE));
  router.get("/permissions", rolesController.permissions);
  router.get("/", rolesController.list);
  router.post("/", rolesController.create);
  router.patch("/:id", rolesController.update);
  return router;
}
