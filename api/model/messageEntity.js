import { EntitySchema } from "typeorm";

export const messageEntity = new EntitySchema({
  name: "Messages",
  tableName: "messages",
  columns: {
    id: {
      type: "int",
      primary: true,
      generated: true,
    },
    order: {
      type: "int",
      nullable: true,
    },
    status: {
      type: "varchar",
      length: 30,
      nullable: true,
    },
    update_status_date: {
      type: "timestamptz",
      nullable: true,
      default: () => "CURRENT_TIMESTAMP",
    },
  },
  foreignKeys: [
    {
      target: "Orders",
      columnNames: ["order"],
      referencedColumnNames: ["id"],
    },
  ],
});
