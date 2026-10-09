import { EntitySchema } from 'typeorm';

export const userEntity = new EntitySchema({
  name: "Users",
  tableName: "users",
  columns: {
    id: {
      type: "int",
      primary: true,
      generated: true,
    },
    name: {
      type: "varchar",
    },
    password: {
      type: "varchar",
    },
    created_at: {
      type: "timestamptz",
      default: () => "CURRENT_TIMESTAMP",
    },
    role: {
      type: "varchar",
      default: "user",
    },
  },
});