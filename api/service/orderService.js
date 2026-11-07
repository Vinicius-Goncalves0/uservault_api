import { In, MoreThan, MoreThanOrEqual } from 'typeorm';

import { AppDataSource } from '../config/data-source.js';
import { authorizePayment } from '../integration/paymentGateway.js';
import { publishMessage } from './messageService.js';

export const ORDER_STATUS = {
  PROCESSING: 'Processing pedido',
  CREATED: 'Pedido efetuado',
  APPROVED: 'Aprovado',
  PACKING: 'Em separação',
  SHIPPED: 'Enviado',
  OUT_FOR_DELIVERY: 'Em rota de entrega',
  DELIVERED: 'Entregue',
  PAYMENT_FAILED: 'Pagamento recusado',
};

export const ORDER_STATUS_VALUES = Object.values(ORDER_STATUS);

export const AWAITING_PAYMENT_STATUSES = [ORDER_STATUS.PROCESSING, ORDER_STATUS.CREATED];

const FULFILMENT_TRANSITIONS = {
  [ORDER_STATUS.APPROVED]: [ORDER_STATUS.PACKING],
  [ORDER_STATUS.PACKING]: [ORDER_STATUS.SHIPPED],
  [ORDER_STATUS.SHIPPED]: [ORDER_STATUS.OUT_FOR_DELIVERY],
  [ORDER_STATUS.OUT_FOR_DELIVERY]: [ORDER_STATUS.DELIVERED],
  [ORDER_STATUS.DELIVERED]: [],
  [ORDER_STATUS.PAYMENT_FAILED]: [],
};

export class OrderError extends Error {
  constructor(status, body) {
    super(body.error);

    this.name = 'OrderError';
    this.status = status;
    this.body = body;
  }
}

const currencyFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

const MAX_ITEM_QUANTITY = 1000;
const MAX_ORDER_TOTAL = 99999999.99;

function toMoney(value) {
  return Number(Number(value ?? 0).toFixed(2));
}

function toOrderView(order, items = []) {
  return {
    id: order.id,
    user_id: order.user_id,
    status: order.status,
    order_price: toMoney(order.order_price),
    order_price_formatted: currencyFormatter.format(toMoney(order.order_price)),
    items: items.map(({ product_id, quantity, total_price }) => ({
      product_id: Number(product_id),
      quantity: Number(quantity),
      unit_price: toMoney(Number(total_price) / Number(quantity)),
      total_price: toMoney(total_price),
    })),
    created_at: order.created_at,
    paid_at: order.paid_at ?? null,
  };
}

function groupItemsByOrder(items) {
  const itemsByOrder = new Map();

  for (const item of items) {
    const orderId = Number(item.order_id);
    const orderItems = itemsByOrder.get(orderId) ?? [];

    orderItems.push(item);
    itemsByOrder.set(orderId, orderItems);
  }

  return itemsByOrder;
}

export async function createOrder(userId, { items }) {
  const quantities = new Map();

  for (const item of items) {
    const productId = Number(item.product_id);

    quantities.set(productId, (quantities.get(productId) ?? 0) + item.quantity);
  }

  for (const [productId, quantity] of quantities) {
    if (quantity > MAX_ITEM_QUANTITY) {
      throw new OrderError(400, {
        error: 'Quantity per product must not exceed 1000',
        product_id: productId,
      });
    }
  }

  const productIds = [...quantities.keys()];
  const products = await AppDataSource.getRepository('Products').find({
    where: { id: In(productIds) },
  });
  const productsById = new Map(products.map((product) => [Number(product.id), product]));

  for (const productId of productIds) {
    if (!productsById.has(productId)) {
      throw new OrderError(404, { error: 'Product not found', product_id: productId });
    }
  }

  const orderProducts = productIds.map((productId) => {
    const product = productsById.get(productId);
    const quantity = quantities.get(productId);
    const unitPrice = toMoney(product.price);
    const totalPrice = toMoney(unitPrice * quantity);

    if (totalPrice > MAX_ORDER_TOTAL) {
      throw new OrderError(400, { error: 'Order total is too high' });
    }

    return {
      product_id: productId,
      quantity,
      total_price: totalPrice,
    };
  });

  const orderPrice = toMoney(
    orderProducts.reduce((total, item) => total + item.total_price, 0),
  );

  if (orderPrice > MAX_ORDER_TOTAL) {
    throw new OrderError(400, { error: 'Order total is too high' });
  }

  const saved = await AppDataSource.transaction(async (manager) => {
    const orderRepo = manager.getRepository('Orders');
    const orderProductRepo = manager.getRepository('OrderProducts');

    const order = await orderRepo.save(
      orderRepo.create({
        user_id: userId,
        status: ORDER_STATUS.PROCESSING,
        order_price: orderPrice,
      }),
    );

    const savedItems = await orderProductRepo.save(
      orderProducts.map((item) => orderProductRepo.create({ ...item, order_id: order.id })),
    );

    await publishMessage({
      orderId: order.id,
      status: ORDER_STATUS.PROCESSING,
      manager,
    });

    return { order, items: savedItems };
  });

  return toOrderView(saved.order, saved.items);
}

export async function readOrders(loggedUser, {
  page = 1,
  limit = 50,
  includeTotal = false,
  cursor,
} = {}) {
  const usesCursor = cursor !== undefined;
  const where = {
    ...(loggedUser.role === 'admin' ? {} : { user_id: loggedUser.id }),
    ...(usesCursor ? { id: MoreThan(cursor) } : {}),
  };
  const orderRepo = AppDataSource.getRepository('Orders');
  const results = await orderRepo.find({
    where,
    order: usesCursor ? { id: 'ASC' } : { created_at: 'DESC', id: 'DESC' },
    skip: usesCursor ? 0 : (page - 1) * limit,
    take: usesCursor ? limit + 1 : limit,
  });
  const totalWhere = loggedUser.role === 'admin' ? {} : { user_id: loggedUser.id };
  const total = includeTotal ? await orderRepo.count({ where: totalWhere }) : undefined;
  const hasNextPage = usesCursor && results.length > limit;
  const orders = hasNextPage ? results.slice(0, limit) : results;

  if (orders.length === 0) {
    return { orders: [], total, nextCursor: null };
  }

  const items = await AppDataSource.getRepository('OrderProducts').find({
    where: { order_id: In(orders.map((order) => order.id)) },
  });
  const itemsByOrder = groupItemsByOrder(items);

  return {
    orders: orders.map((order) => toOrderView(order, itemsByOrder.get(Number(order.id)) ?? [])),
    total,
    nextCursor: hasNextPage ? orders.at(-1).id : null,
  };
}

export async function readOrderById(orderId, loggedUser) {
  const order = await AppDataSource.getRepository('Orders').findOneBy({ id: orderId });

  if (!order) {
    return null;
  }

  if (order.user_id !== loggedUser.id && loggedUser.role !== 'admin') {
    throw new OrderError(403, { error: 'Access denied! You can only access your own orders.' });
  }

  const items = await AppDataSource.getRepository('OrderProducts').find({
    where: { order_id: orderId },
  });

  return toOrderView(order, items);
}

async function claimOrder(manager, orderId, changes) {
  const claim = await manager.getRepository('Orders').update(
    { id: orderId, status: In(AWAITING_PAYMENT_STATUSES) },
    changes,
  );

  if (claim.affected === 0) {
    const current = await manager.getRepository('Orders').findOneBy({ id: orderId });

    throw new OrderError(409, {
      error: 'Order is not awaiting payment',
      status: current?.status ?? 'unknown',
    });
  }
}

export async function updateOrderStatus(orderId, status) {
  const orderRepo = AppDataSource.getRepository('Orders');
  const order = await orderRepo.findOneBy({ id: orderId });

  if (!order) {
    throw new OrderError(404, { error: 'Order not found' });
  }

  const allowed = FULFILMENT_TRANSITIONS[order.status] ?? [];

  if (!allowed.includes(status)) {
    throw new OrderError(409, {
      error: 'Invalid status transition',
      from: order.status,
      to: status,
    });
  }

  await AppDataSource.transaction(async (manager) => {
    const result = await manager.getRepository('Orders').update(
      { id: orderId, status: order.status },
      { status },
    );

    if (result.affected === 0) {
      throw new OrderError(409, {
        error: 'Invalid status transition',
        from: order.status,
        to: status,
      });
    }

    await publishMessage({ orderId, status, manager });
  });

  const refreshed = await orderRepo.findOneBy({ id: orderId });
  const items = await AppDataSource.getRepository('OrderProducts').find({
    where: { order_id: orderId },
  });

  return toOrderView(refreshed ?? order, items);
}

export async function checkoutOrder(orderId, loggedUser, { method, cardNumber, holderName }) {
  const orderRepo = AppDataSource.getRepository('Orders');
  const order = await orderRepo.findOneBy({ id: orderId });

  if (!order) {
    throw new OrderError(404, { error: 'Order not found' });
  }

  if (order.user_id !== loggedUser.id && loggedUser.role !== 'admin') {
    throw new OrderError(403, { error: 'Access denied! You can only access your own orders.' });
  }

  if (!AWAITING_PAYMENT_STATUSES.includes(order.status)) {
    throw new OrderError(409, {
      error: 'Order is not awaiting payment',
      status: order.status,
    });
  }

  const orderProducts = await AppDataSource.getRepository('OrderProducts').find({
    where: { order_id: orderId },
  });

  if (orderProducts.length === 0) {
    throw new OrderError(409, { error: 'Order has no items' });
  }

  const productIds = orderProducts.map((item) => Number(item.product_id));
  const products = await AppDataSource.getRepository('Products').find({
    where: { id: In(productIds) },
  });
  const productsById = new Map(products.map((product) => [Number(product.id), product]));
  const quantitiesById = new Map();

  for (const item of orderProducts) {
    const productId = Number(item.product_id);
    const product = productsById.get(productId);

    if (!product) {
      throw new OrderError(404, { error: 'Product not found', product_id: productId });
    }

    const quantity = Number(item.quantity);

    if (!Number.isSafeInteger(quantity) || quantity <= 0 || product.quantity < quantity) {
      throw new OrderError(409, {
        error: 'Insufficient stock.',
        product_id: productId,
        available: product.quantity,
      });
    }

    quantitiesById.set(productId, quantity);
  }

  const paymentInput = {
    amount: toMoney(order.order_price),
    method,
    cardNumber,
  };

  if (holderName !== undefined) {
    paymentInput.holderName = holderName;
  }

  const payment = await authorizePayment(paymentInput);

  if (payment.status === 'error') {
    throw new OrderError(502, {
      error: 'Payment gateway unavailable',
      reason: payment.reason,
    });
  }

  if (!payment.approved) {
    await AppDataSource.transaction(async (manager) => {
      await claimOrder(manager, orderId, { status: ORDER_STATUS.PAYMENT_FAILED });

      await publishMessage({
        orderId,
        status: ORDER_STATUS.PAYMENT_FAILED,
        manager,
      });
    });

    throw new OrderError(402, {
      error: 'Payment declined',
      reason: payment.reason,
      transaction_id: payment.transactionId,
    });
  }

  await AppDataSource.transaction(async (manager) => {
    await claimOrder(manager, orderId, {
      status: ORDER_STATUS.APPROVED,
      paid_at: () => 'CURRENT_TIMESTAMP',
    });

    const transactionProductRepo = manager.getRepository('Products');

    for (const item of orderProducts) {
      const productId = Number(item.product_id);
      const product = productsById.get(productId);
      const quantity = quantitiesById.get(productId);

      const result = await transactionProductRepo.update(
        { id: productId, quantity: MoreThanOrEqual(quantity) },
        { quantity: () => `quantity - ${quantity}` },
      );

      if (result.affected === 0) {
        throw new OrderError(409, {
          error: 'Insufficient stock.',
          product_id: productId,
          available: product.quantity,
        });
      }
    }

    await publishMessage({
      orderId,
      status: ORDER_STATUS.APPROVED,
      manager,
    });
  });

  const refreshedOrder = await orderRepo.findOneBy({ id: orderId });
  const refreshedItems = await AppDataSource.getRepository('OrderProducts').find({
    where: { order_id: orderId },
  });

  return {
    order: toOrderView(refreshedOrder ?? order, refreshedItems),
    payment: {
      transaction_id: payment.transactionId,
      status: payment.status,
      method,
    },
  };
}
