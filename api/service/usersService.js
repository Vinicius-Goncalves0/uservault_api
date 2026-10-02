import bcrypt from 'bcrypt';
import { AppDataSource } from '../config/data-source.js';

const userRepo = AppDataSource.getRepository('User');

export async function createUser({ name, password }) {
  const hashedPassword = await bcrypt.hash(password, 10);

  const newUser = userRepo.create({ name, password: hashedPassword });
  return userRepo.save(newUser);
}

export async function updateUser(id, { name, password }) {
  const user = await userRepo.findOneBy({ id });

  if (!user) {
    return null;
  }

  if (name) {
    user.name = name;
  }

  if (password) {
    user.password = await bcrypt.hash(password, 10);
  }

  return userRepo.save(user);
}

export async function findAllUsers() {
  return userRepo.find();
}

export async function deleteUserById(id) {
    return userRepo.delete({ id });
}