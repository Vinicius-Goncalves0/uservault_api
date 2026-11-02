import { In } from 'typeorm';

import { AppDataSource } from '../config/data-source.js';
import { obterClienteRedis } from '../config/redis.js';

const CART_TIMEOUT_SECONDS = 30 * 60;
const CART_KEY_PREFIX = 'cart:user:';
const RESERVATION_KEY_PREFIX = 'cart:reservations:product:';

export class CartError extends Error {
  constructor(status, body) {
    super(body.error);

    this.name = 'CartError';
    this.status = status;
    this.body = body;
  }
}

const addItemScript = `
local cartKey = KEYS[1]
local reservationPrefix = ARGV[1]
local userId = ARGV[2]
local productId = ARGV[3]
local addition = tonumber(ARGV[4])
local stock = tonumber(ARGV[5])
local now = tonumber(ARGV[6])
local expiresAt = tonumber(ARGV[7])
local cartItems = redis.call('HGETALL', cartKey)

for i = 1, #cartItems, 2 do
  local itemId = cartItems[i]
  local reservationIndex = reservationPrefix .. itemId
  local reservationValueKey = reservationIndex .. ':' .. userId
  local reservation = redis.call('GET', reservationValueKey)

  if reservation then
    redis.call('SET', reservationValueKey, reservation, 'EX', ${CART_TIMEOUT_SECONDS})
    redis.call('ZADD', reservationIndex, expiresAt, userId)
    local lastReservation = redis.call('ZREVRANGE', reservationIndex, 0, 0, 'WITHSCORES')
    redis.call('PEXPIREAT', reservationIndex, tonumber(lastReservation[2]))
  else
    redis.call('HDEL', cartKey, itemId)
  end
end

local reservationIndex = reservationPrefix .. productId
redis.call('ZREMRANGEBYSCORE', reservationIndex, '-inf', now)
local reservations = redis.call('ZRANGE', reservationIndex, 0, -1)
local totalReserved = 0
local ownQuantity = 0

for i = 1, #reservations do
  local reservedUserId = reservations[i]
  local reservation = redis.call('GET', reservationIndex .. ':' .. reservedUserId)

  if reservation then
    local quantity = tonumber(reservation)
    totalReserved = totalReserved + quantity
    if reservedUserId == userId then
      ownQuantity = quantity
    end
  else
    redis.call('ZREM', reservationIndex, reservedUserId)
  end
end

local available = stock - (totalReserved - ownQuantity)
local newQuantity = ownQuantity + addition

if newQuantity > available then
  if redis.call('ZCARD', reservationIndex) == 0 then
    redis.call('DEL', reservationIndex)
  end
  return {0, math.max(available, 0)}
end

redis.call('HSET', cartKey, productId, newQuantity)
redis.call('SET', reservationIndex .. ':' .. userId, newQuantity, 'EX', ${CART_TIMEOUT_SECONDS})
redis.call('ZADD', reservationIndex, expiresAt, userId)
local lastReservation = redis.call('ZREVRANGE', reservationIndex, 0, 0, 'WITHSCORES')
redis.call('PEXPIREAT', reservationIndex, tonumber(lastReservation[2]))
redis.call('EXPIRE', cartKey, ${CART_TIMEOUT_SECONDS})

return {1, available - newQuantity}
`;

const removeItemScript = `
local cartKey = KEYS[1]
local reservationPrefix = ARGV[1]
local userId = ARGV[2]
local productId = ARGV[3]
local expiresAt = tonumber(ARGV[4])
local cartItems = redis.call('HGETALL', cartKey)
local found = false

for i = 1, #cartItems, 2 do
  local itemId = cartItems[i]
  local reservationIndex = reservationPrefix .. itemId

  if itemId == productId then
    found = true
    redis.call('DEL', reservationIndex .. ':' .. userId)
    redis.call('ZREM', reservationIndex, userId)
    if redis.call('ZCARD', reservationIndex) == 0 then
      redis.call('DEL', reservationIndex)
    else
      local lastReservation = redis.call('ZREVRANGE', reservationIndex, 0, 0, 'WITHSCORES')
      redis.call('PEXPIREAT', reservationIndex, tonumber(lastReservation[2]))
    end
    redis.call('HDEL', cartKey, itemId)
  else
    local reservationValueKey = reservationIndex .. ':' .. userId
    local reservation = redis.call('GET', reservationValueKey)
    if reservation then
      redis.call('SET', reservationValueKey, reservation, 'EX', ${CART_TIMEOUT_SECONDS})
      redis.call('ZADD', reservationIndex, expiresAt, userId)
      local lastReservation = redis.call('ZREVRANGE', reservationIndex, 0, 0, 'WITHSCORES')
      redis.call('PEXPIREAT', reservationIndex, tonumber(lastReservation[2]))
    end
  end
end

if not found then
  return 0
end

if redis.call('HLEN', cartKey) == 0 then
  redis.call('DEL', cartKey)
  return 1
end

redis.call('EXPIRE', cartKey, ${CART_TIMEOUT_SECONDS})
return 1
`;

const clearCartScript = `
local cartItems = redis.call('HGETALL', KEYS[1])
local reservationPrefix = ARGV[1]
local userId = ARGV[2]

for i = 1, #cartItems, 2 do
  local reservationIndex = reservationPrefix .. cartItems[i]
  redis.call('DEL', reservationIndex .. ':' .. userId)
  redis.call('ZREM', reservationIndex, userId)

  if redis.call('ZCARD', reservationIndex) == 0 then
    redis.call('DEL', reservationIndex)
  else
    local lastReservation = redis.call('ZREVRANGE', reservationIndex, 0, 0, 'WITHSCORES')
    redis.call('PEXPIREAT', reservationIndex, tonumber(lastReservation[2]))
  end
end

redis.call('DEL', KEYS[1])
return #cartItems / 2
`;

function cartKey(userId) {
  return `${CART_KEY_PREFIX}${userId}`;
}

function getRedisClient() {
  const client = obterClienteRedis();

  if (!client.isOpen) {
    console.error('Redis client is not connected while handling a cart request.');
    throw new CartError(503, { error: 'Cart service is unavailable.' });
  }

  return client;
}

async function runRedis(command) {
  try {
    return await command(getRedisClient());
  } catch (error) {
    if (error instanceof CartError) {
      throw error;
    }

    console.error('Error accessing Redis cart data:', error);
    throw new CartError(503, { error: 'Cart service is unavailable.' });
  }
}

export async function addItem(userId, productId, quantity) {
  const product = await AppDataSource.getRepository('Products').findOneBy({ id: productId });

  if (!product) {
    throw new CartError(404, { error: 'Product not found', product_id: productId });
  }

  const now = Date.now();
  const result = await runRedis((client) =>
    client.eval(addItemScript, {
      keys: [cartKey(userId)],
      arguments: [
        RESERVATION_KEY_PREFIX,
        String(userId),
        String(productId),
        String(quantity),
        String(product.quantity),
        String(now),
        String(now + CART_TIMEOUT_SECONDS * 1000),
      ],
    }),
  );

  if (Number(result[0]) === 0) {
    throw new CartError(409, {
      error: 'Insufficient stock.',
      product_id: productId,
      available: Number(result[1]),
    });
  }

  return getCart(userId);
}

export async function removeItem(userId, productId) {
  const now = Date.now();
  const removed = await runRedis((client) =>
    client.eval(removeItemScript, {
      keys: [cartKey(userId)],
      arguments: [
        RESERVATION_KEY_PREFIX,
        String(userId),
        String(productId),
        String(now + CART_TIMEOUT_SECONDS * 1000),
      ],
    }),
  );

  if (Number(removed) === 0) {
    throw new CartError(404, { error: 'Item not found in cart.' });
  }

  return getCart(userId);
}

export async function getCart(userId) {
  const cartItems = await runRedis((client) => client.hGetAll(cartKey(userId)));
  const productIds = Object.keys(cartItems).map(Number);

  if (productIds.length === 0) {
    return { items: [], total: 0 };
  }

  const products = await AppDataSource.getRepository('Products').find({
    where: { id: In(productIds) },
  });
  const productsById = new Map(products.map((product) => [Number(product.id), product]));
  const items = [];

  for (const [productIdValue, quantityValue] of Object.entries(cartItems)) {
    const productId = Number(productIdValue);
    const product = productsById.get(productId);

    if (!product) {
      await removeItem(userId, productId);
      continue;
    }

    const quantity = Number(quantityValue);
    const unitPrice = Number(product.price);

    items.push({
      product_id: productId,
      name: product.name,
      unit_price: unitPrice,
      quantity,
      total_price: Number((unitPrice * quantity).toFixed(2)),
    });
  }

  return {
    items,
    total: Number(items.reduce((sum, item) => sum + item.total_price, 0).toFixed(2)),
  };
}

export async function clearCart(userId) {
  return runRedis((client) =>
    client.eval(clearCartScript, {
      keys: [cartKey(userId)],
      arguments: [RESERVATION_KEY_PREFIX, String(userId)],
    }),
  );
}
