import bcrypt from 'bcrypt';
import { MoreThan } from 'typeorm';
import { AppDataSource } from '../config/data-source.js';
import { obterClienteRedis } from '../config/redis.js';

const userRepo = AppDataSource.getRepository('Users');
const TOKEN_VERSION_TTL_SECONDS = 60 * 60;

async function invalidateUserTokens(userId) {
  const redis = obterClienteRedis();
  const key = `auth:token-version:${userId}`;
  await redis.incr(key);
  await redis.expire(key, TOKEN_VERSION_TTL_SECONDS);
}

export async function createUser({ name, password }) {
  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = userRepo.create({ name, password: hashedPassword });
  return userRepo.save(newUser);
}

export async function readAllUsers({
  page = 1,
  limit = 50,
  includeTotal = false,
  cursor,
} = {}) {
  const usesCursor = cursor !== undefined;
  const results = await userRepo.find({
    where: usesCursor ? { id: MoreThan(cursor) } : {},
    order: { id: 'ASC' },
    skip: usesCursor ? 0 : (page - 1) * limit,
    take: usesCursor ? limit + 1 : limit,
  });
  const total = includeTotal ? await userRepo.count() : undefined;
  const hasNextPage = usesCursor && results.length > limit;
  const users = hasNextPage ? results.slice(0, limit) : results;

  return {
    users,
    total,
    nextCursor: hasNextPage ? users.at(-1).id : null,
  };
}

export async function updateUser(userId, { name, password }) {
  const user = await userRepo.findOneBy({ id: userId });

  if (!user) {
    return null;
  }

  await invalidateUserTokens(userId);

  if (name) {
    user.name = name;
  }

  if (password) {
    user.password = await bcrypt.hash(password, 10);
  }

  return userRepo.save(user);
}

export async function deleteUserById(userId) {
  await invalidateUserTokens(userId);
  return userRepo.delete({ id: userId });
}
