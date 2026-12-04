export type UserRole = "admin" | "user";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  company: { id: string; name: string };
}

export interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  priceInCents: number;
  stock: number;
  createdAt: string;
  updatedAt: string;
}

export type ProductInput = Pick<Product, "name" | "description" | "category" | "priceInCents" | "stock">;

export interface Page<T> {
  items: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatReply {
  reply: string;
  toolsUsed: string[];
}
