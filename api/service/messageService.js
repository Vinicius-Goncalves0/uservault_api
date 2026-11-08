import { AppDataSource } from '../config/data-source.js';
import { MoreThan } from 'typeorm';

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

export async function readAllMessages({
  orderId,
  status,
  page = 1,
  limit = 50,
  includeTotal = false,
  cursor,
} = {}) {
  const messageRepo = getMessageRepository();
  const where = {};

  if (orderId !== undefined) {
    where.order = orderId;
  }

  if (status !== undefined) {
    where.status = status;
  }
  const usesCursor = cursor !== undefined;
  if (usesCursor) {
    where.id = MoreThan(cursor);
  }

  const results = await messageRepo.find({
    where,
    order: usesCursor ? { id: 'ASC' } : { update_status_date: 'DESC', id: 'DESC' },
    skip: usesCursor ? 0 : (page - 1) * limit,
    take: usesCursor ? limit + 1 : limit,
  });
  const totalWhere = { ...where };
  delete totalWhere.id;
  const total = includeTotal ? await messageRepo.count({ where: totalWhere }) : undefined;
  const hasNextPage = usesCursor && results.length > limit;
  const messages = hasNextPage ? results.slice(0, limit) : results;

  return {
    messages,
    total,
    nextCursor: hasNextPage ? messages.at(-1).id : null,
  };
}

export async function readMessageById(messageId) {
  const messageRepo = getMessageRepository();

  return messageRepo.findOneBy({ id: messageId });
}
