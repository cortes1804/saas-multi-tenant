import { Router } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { requireRole } from "../../middlewares/require-role.js";
import { productController } from "./product.controller.js";

export function createProductRouter(): Router {
  const router = Router();
  router.use(authenticate);

  router.get("/", requireRole("admin", "user"), productController.list);
  router.get("/:productId", requireRole("admin", "user"), productController.getById);
  router.post("/", requireRole("admin"), productController.create);
  router.patch("/:productId", requireRole("admin"), productController.update);
  router.delete("/:productId", requireRole("admin"), productController.delete);

  return router;
}
