import { Router } from "express";
import { validateAuth } from '../middleware/authMiddleware.js';
import * as messageService from "../service/messageService.js";

const messageRouter = Router();

messageRouter.post('/', validateAuth, async (req, res) => {
  const { order } = req.body;

  if (!order) {
    return res.status(400).json({ error: 'Order is required' });
  }

  try {
    const message = await messageService.createMessage({ order });
    return res.status(201).json(message);
  } catch (error) {
    console.error('Error creating message/order:', error);
    return res.status(500).json({ error: 'Failed to create message' });
  }
});

messageRouter.get('/', validateAuth, async (req, res) => {
  try {
    const messages = await messageService.readAllMessages();

    if (messages.length === 0) {
      return res.status(404).json({ error: 'No messages found.' });
    }

    return res.status(200).json(messages);
  } catch (error) {
    console.error('Error fetching messages:', error);
    return res.status(500).json({ error: 'Failed to fetch messages' });
  }
});

messageRouter.patch('/:id', validateAuth, async (req, res) => {
  const id = Number(req.params.id);
  const { status } = req.body;

  if (isNaN(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid message id' });
  }

  if (!status) {
    return res.status(400).json({ error: 'Status is required' });
  }

  try {
    const updatedMessage = await messageService.updateMessageStatus(id, { status });

    if (!updatedMessage) {
      return res.status(404).json({ error: 'Message not found' });
    }

    return res.status(200).json(updatedMessage);
  } catch (error) {
    console.error('Error updating message status:', error);
    return res.status(500).json({ error: 'Failed to update message status' });
  }
});

export { messageRouter };
