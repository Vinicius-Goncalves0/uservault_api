import { EntitySchema } from "typeorm";

export const orderEntity = new EntitySchema({
  name: "Orders",
  tableName: "orders",
  columns: {
    id: {
      type: "int",
      primary: true,
      generated: true,
    },
    order_price: {
      type: "numeric",
      precision: 10,
      scale: 2,
      nullable: true,
    },
    user_id: {
      type: "int",
    },
    status: {
      type: "varchar",
      length: 30,
      default: "Processing pedido",
    },
    created_at: {
      type: "timestamptz",
      default: () => "CURRENT_TIMESTAMP",
    },
    paid_at: {
      type: "timestamptz",
      nullable: true,
    },
  },
  foreignKeys: [
    {
      target: "Users",
      columnNames: ["user_id"],
      referencedColumnNames: ["id"],
      onDelete: "CASCADE",
    },
  ],
});
