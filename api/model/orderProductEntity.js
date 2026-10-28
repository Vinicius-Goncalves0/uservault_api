import { EntitySchema } from "typeorm";

export const orderProductEntity = new EntitySchema({
  name: "OrderProducts",
  tableName: "order_products",
  columns: {
    id: {
      type: "int",
      primary: true,
      generated: true,
    },
    order_id: {
      type: "int",
      nullable: true,
    },
    product_id: {
      type: "int",
      nullable: true,
    },
    quantity: {
      type: "int",
      nullable: true,
    },
    total_price: {
      type: "numeric",
      precision: 10,
      scale: 2,
      nullable: true,
    },
  },
  foreignKeys: [
    {
      target: "Orders",
      columnNames: ["order_id"],
      referencedColumnNames: ["id"],
    },
    {
      target: "Products",
      columnNames: ["product_id"],
      referencedColumnNames: ["id"],
    },
  ],
});
