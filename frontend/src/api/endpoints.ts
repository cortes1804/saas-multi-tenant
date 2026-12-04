import { apiRequest } from "./client";
import type { ChatMessage, ChatReply, Page, Product, ProductInput, SessionUser } from "./types";

export interface RegisterInput {
  companyName: string;
  name: string;
  email: string;
  password: string;
}

export const authApi = {
  me: () => apiRequest<{ user: SessionUser }>("/api/auth/me").then((body) => body.user),
  login: (email: string, password: string) => apiRequest<undefined>("/api/auth/login", "POST", { email, password }),
  register: (input: RegisterInput) =>
    apiRequest<{ user: SessionUser }>("/api/auth/register", "POST", input).then((body) => body.user),
  logout: () => apiRequest<undefined>("/api/auth/logout", "POST"),
};

export interface ProductQuery {
  page: number;
  limit: number;
  search?: string;
}

export const productsApi = {
  list: ({ page, limit, search }: ProductQuery) => {
    const params = new URLSearchParams({ page: String(page), limit: String(limit) });
    if (search) params.set("search", search);
    return apiRequest<Page<Product>>(`/api/products?${params.toString()}`);
  },
  create: (input: ProductInput) => apiRequest<Product>("/api/products", "POST", input),
  update: (id: string, input: Partial<ProductInput>) =>
    apiRequest<Product>(`/api/products/${encodeURIComponent(id)}`, "PATCH", input),
  remove: (id: string) => apiRequest<undefined>(`/api/products/${encodeURIComponent(id)}`, "DELETE"),
};

export const chatApi = {
  send: (messages: ChatMessage[]) => apiRequest<ChatReply>("/api/chat", "POST", { messages }),
};
