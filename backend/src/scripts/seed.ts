import mongoose from "mongoose";
import { connectDatabase, disconnectDatabase } from "../config/database.js";
import { env } from "../config/env.js";
import { hashPassword } from "../modules/auth/password.js";
import { companyRepository } from "../modules/companies/company.repository.js";
import type { CreateProductInput } from "../modules/products/product.schemas.js";
import { productRepository } from "../modules/products/product.repository.js";
import { userRepository } from "../modules/users/user.repository.js";

/**
 * Seed de DESENVOLVIMENTO: apaga o banco configurado e cria duas empresas de demonstração,
 * cada uma com um admin, um usuário comum e 12 produtos. Bloqueado em produção.
 */
const SEED_PASSWORD = "Senha@123";

interface SeedCompany {
  name: string;
  admin: { name: string; email: string };
  user: { name: string; email: string };
  products: CreateProductInput[];
}

const product = (name: string, category: string, price: number, stock: number, description: string) => ({
  name,
  category,
  priceInCents: Math.round(price * 100),
  stock,
  description,
});

const companies: SeedCompany[] = [
  {
    name: "Tech Store",
    admin: { name: "Ana Admin", email: "admin@techstore.com" },
    user: { name: "Bruno Vendedor", email: "user@techstore.com" },
    products: [
      product("Notebook Pro 14", "Notebooks", 7499.9, 8, "Notebook 14 polegadas, 16 GB RAM, SSD 512 GB."),
      product("Notebook Air 13", "Notebooks", 5299, 12, "Ultrafino, 8 GB RAM, SSD 256 GB, bateria de 15 h."),
      product("Mouse Sem Fio Ergo", "Periféricos", 189.9, 40, "Mouse ergonômico sem fio com 6 botões."),
      product("Teclado Mecânico RGB", "Periféricos", 459.9, 25, "Switches marrons, layout ABNT2, iluminação RGB."),
      product("Monitor 27 4K", "Monitores", 2399, 6, "Monitor IPS 27 polegadas, resolução 4K, HDR10."),
      product("Monitor 24 Full HD", "Monitores", 899.9, 15, "Monitor 24 polegadas, 75 Hz, painel IPS."),
      product("Headset Gamer 7.1", "Áudio", 349.9, 0, "Som surround 7.1 virtual e microfone removível."),
      product("Caixa de Som Bluetooth", "Áudio", 279, 18, "Resistente à água, 12 h de bateria."),
      product("Webcam Full HD", "Periféricos", 299.9, 22, "1080p a 30 fps com microfone embutido."),
      product("SSD NVMe 1 TB", "Armazenamento", 549.9, 30, "Leitura de até 3500 MB/s."),
      product("HD Externo 2 TB", "Armazenamento", 459, 10, "USB 3.0, compatível com Windows e macOS."),
      product("Hub USB-C 7 em 1", "Acessórios", 219.9, 35, "HDMI 4K, 3 USB-A, leitor SD e carregamento PD."),
    ],
  },
  {
    name: "Casa & Café",
    admin: { name: "Carla Admin", email: "admin@casaecafe.com" },
    user: { name: "Diego Atendente", email: "user@casaecafe.com" },
    products: [
      product("Café Especial Bourbon 250 g", "Cafés", 42.9, 60, "Notas de chocolate e caramelo, torra média."),
      product("Café Gourmet Arábica 500 g", "Cafés", 64.9, 45, "Grãos 100% arábica, torra média-escura."),
      product("Café em Cápsulas (10 un.)", "Cafés", 24.9, 120, "Compatível com máquinas de cápsula padrão."),
      product("Cafeteira Italiana 6 xícaras", "Utensílios", 129.9, 14, "Alumínio, para fogão a gás e elétrico."),
      product("Prensa Francesa 600 ml", "Utensílios", 99.9, 20, "Vidro borossilicato e filtro de aço inox."),
      product("Moedor Manual de Café", "Utensílios", 189, 9, "Mós cerâmicas com ajuste de moagem."),
      product("Chaleira Bico de Ganso", "Utensílios", 219.9, 7, "Inox 1 litro, ideal para métodos filtrados."),
      product("Caneca de Cerâmica 350 ml", "Louças", 39.9, 80, "Cerâmica artesanal, pode ir ao micro-ondas."),
      product("Jogo de Xícaras (6 un.)", "Louças", 149.9, 0, "Porcelana branca com pires."),
      product("Filtro de Papel nº 103 (100 un.)", "Acessórios", 12.9, 200, "Filtros descartáveis para coador."),
      product("Coador de Pano Grande", "Acessórios", 19.9, 50, "Algodão cru com cabo de madeira."),
      product("Chá Verde Orgânico 100 g", "Chás", 34.9, 25, "Folhas soltas de cultivo orgânico."),
    ],
  },
];

async function seed(): Promise<void> {
  // Lista de permissão: o seed apaga o banco, então só roda fora de produção e contra MongoDB local.
  const host = new URL(env.MONGODB_URI.replace(/^mongodb(\+srv)?:/, "http:")).hostname;
  if (env.NODE_ENV === "production" || !["127.0.0.1", "localhost", "[::1]"].includes(host)) {
    throw new Error("Seed only runs against a local MongoDB outside production");
  }
  await connectDatabase(env.MONGODB_URI);
  await mongoose.connection.dropDatabase();

  const passwordHash = await hashPassword(SEED_PASSWORD);
  for (const company of companies) {
    const companyId = await mongoose.connection.transaction(async (session) => {
      const created = await companyRepository.create(company.name, session);
      await userRepository.create(created.id, { ...company.admin, passwordHash, role: "admin" }, session);
      await userRepository.create(created.id, { ...company.user, passwordHash, role: "user" }, session);
      return created.id;
    });
    for (const input of company.products) {
      await productRepository.create(companyId, input);
    }
    console.log(`Seeded "${company.name}": 2 users, ${company.products.length} products`);
  }
  console.log(`Seed concluído. Senha de todos os usuários: ${SEED_PASSWORD}`);
}

seed()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : "Seed failed");
    process.exitCode = 1;
  })
  .finally(() => disconnectDatabase());
