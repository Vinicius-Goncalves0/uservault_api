import { EntitySchema } from "typeorm";

export const productEntity = new EntitySchema({
  name: "Products",
  tableName: "products",
  columns: {
    id: {
      type: "int",
      primary: true,
      generated: true,
    },
    name: {
      type: "varchar",
    },
    price: {
      type: "int",
    },
    created_at: {
      type: "timestamptz",
      default: () => "CURRENT_TIMESTAMP",
    }
  }
})