import { AppDataSource } from '../config/data-source.js';

function getMessageRepository(manager = null) {
  return manager
    ? manager.getRepository('Messages')
    : AppDataSource.getRepository('Messages');
}

export async function publishMessage({ orderId, status, manager = null }) {
  const messageRepo = getMessageRepository(manager);

  const message = messageRepo.create({
    order: orderId,
    status,
    update_status_date: new Date(),
  });

  const savedMessage = await messageRepo.save(message);

  console.log(`[messaging] queued order_id=${orderId ?? '-'} status=${status}`);

  return savedMessage;
}

export async function readAllMessages({ orderId, status } = {}) {
  const messageRepo = getMessageRepository();
  const where = {};

  if (orderId !== undefined) {
    where.order = orderId;
  }

  if (status !== undefined) {
    where.status = status;
  }

  return messageRepo.find({
    where,
    order: {
      update_status_date: 'DESC',
      id: 'DESC',
    },
  });
}

export async function readMessageById(messageId) {
  const messageRepo = getMessageRepository();

  return messageRepo.findOneBy({ id: messageId });
}
