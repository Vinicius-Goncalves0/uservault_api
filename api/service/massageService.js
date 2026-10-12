import { AppDataSource } from "../config/data-source.js";

const messageRepo = AppDataSource.getRepository('Messages');

export async function createMessage({ order }) {
  const newMessage = messageRepo.create({ 
    order, 
    status: "Processando pedido" 
  });
  return messageRepo.save(newMessage);
};

export async function updateMessageStatus(messageId, { status }) {
  const message = await messageRepo.findOneBy({ id: messageId });

  if (!message) {
    return null;
  }

  if (status) {
    message.status = status;
  }

  message.update_status_date = new Date();

  return messageRepo.save(message);
};

export async function readAllMessages() {
  return messageRepo.find();
};