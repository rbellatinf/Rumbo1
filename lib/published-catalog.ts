import products from "./published-catalog.json";

// Public fields from the 2026-12-20 export. Never use these records for checkout.
export const catalogPreview = {
  mode: "snapshot",
  asOf: "2026-12-20",
  message: "Catálogo de consulta. Las fechas, los precios y las reservas aún no están disponibles.",
  packages: products.map(product => ({
    ...product, provider: "Rumbo", bookable: false, imagePosition: "center",
    price: "", previousPrice: "", rating: "", reviews: "",
  })),
};
