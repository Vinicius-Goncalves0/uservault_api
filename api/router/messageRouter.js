import { Router } from 'express';

import { messageQuerySchema } from '../validator/schema/messageSchema.js';
import { accessValidator, isValidId, validateQuery } from '../validator/validator.js';
import { validateAuth } from '../middleware/authMiddleware.js';

import * as messageService from '../service/messageService.js';

const messageRouter = Router();

function toMessageResponse({ id, order, status, update_status_date }) {
  return { id, order, status, update_status_date };
}

messageRouter.get('/', validateAuth, validateQuery(messageQuerySchema), async (req, res) => {
  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  const { order_id: orderId, status, page, limit, include_total: includeTotal, cursor } = req.validatedQuery;

  try {
    const { messages, total, nextCursor } = await messageService.readAllMessages({
      orderId, status, page, limit, includeTotal, cursor,
    });

    if (messages.length === 0) {
      return res.status(404).json({ error: 'No messages found.' });
    }

    const pagination = cursor === undefined
      ? { page, limit }
      : { cursor, limit, next_cursor: nextCursor };
    if (total !== undefined) {
      pagination.total = total;
      pagination.total_pages = Math.ceil(total / limit);
    }

    return res.status(200).json({
      data: messages.map(toMessageResponse),
      pagination,
    });
  } catch (error) {
    console.error('Error fetching messages:', error);
    return res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

messageRouter.get('/:messageId', validateAuth, async (req, res) => {
  if (!accessValidator(req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied!' });
  }

  const messageId = Number(req.params.messageId);

  if (!isValidId(messageId)) {
    return res.status(400).json({ error: 'Invalid message id' });
  }

  try {
    const message = await messageService.readMessageById(messageId);

    if (!message) {
      return res.status(404).json({ error: 'Message not found' });
    }

    return res.status(200).json(toMessageResponse(message));
  } catch (error) {
    console.error('Error fetching message:', error);
    return res.status(500).json({ error: 'Failed to fetch message' });
  }
});

export { messageRouter };
