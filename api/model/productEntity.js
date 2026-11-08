import { EntitySchema, JoinColumn } from "typeorm";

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
      type: 'numeric',
      precision: 10,
      scale: 2,
    },
    quantity: {
      type: 'int4',
      default: 0,
    },
    created_at: {
      type: "timestamptz",
      default: () => "CURRENT_TIMESTAMP",
    },
  },
});
