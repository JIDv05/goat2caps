import { Router } from "express";
import { PERMISSIONS } from "@goat2caps/shared";
import { requirePermission } from "../../middleware/require-permission.js";
import { usersController } from "./users.controller.js";

export function createUsersRouter(): Router {
  const router = Router();
  router.use(requirePermission(PERMISSIONS.USERS_MANAGE));
  router.get("/", usersController.list);
  router.post("/", usersController.create);
  router.get("/:id", usersController.get);
  router.patch("/:id", usersController.update);
  router.post("/:id/reset-password", usersController.resetPassword);
  return router;
}
