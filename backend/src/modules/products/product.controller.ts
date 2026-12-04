import type { Request, Response } from "express";
import { getAuth } from "../../shared/http/auth-context.js";
import { parseInput } from "../../shared/http/parse-input.js";
import {
  createProductBodySchema,
  listProductsQuerySchema,
  productParamsSchema,
  updateProductBodySchema,
} from "./product.schemas.js";
import { productService } from "./product.service.js";

export const productController = {
  async list(request: Request, response: Response): Promise<void> {
    const { companyId } = getAuth(request);
    const query = parseInput(listProductsQuerySchema, request.query);
    response.json(await productService.list(companyId, query));
  },

  async getById(request: Request, response: Response): Promise<void> {
    const { companyId } = getAuth(request);
    const { productId } = parseInput(productParamsSchema, request.params);
    response.json(await productService.getById(companyId, productId));
  },

  async create(request: Request, response: Response): Promise<void> {
    const { companyId } = getAuth(request);
    const input = parseInput(createProductBodySchema, request.body);
    response.status(201).json(await productService.create(companyId, input));
  },

  async update(request: Request, response: Response): Promise<void> {
    const { companyId } = getAuth(request);
    const { productId } = parseInput(productParamsSchema, request.params);
    const changes = parseInput(updateProductBodySchema, request.body);
    response.json(await productService.update(companyId, productId, changes));
  },

  async delete(request: Request, response: Response): Promise<void> {
    const { companyId } = getAuth(request);
    const { productId } = parseInput(productParamsSchema, request.params);
    await productService.delete(companyId, productId);
    response.status(204).end();
  },
};
