import { EntitySchema } from 'typeorm';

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
        },
        status: {
            type: "varchar",
            default:() => "'Processando pedido'",
        },
        update_status_date: {
            type: "timestamptz",
            default:() => "CURRENT_TIMESTAMP",
        }
    }
})