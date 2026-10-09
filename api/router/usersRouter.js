import { Router } from 'express';
import { z } from 'zod';

import { createUser, findAllUsers, updateUser, deleteUserById } from '../service/usersService.js';
import { validateAuth } from '../service/authMiddleware.js'

const usersRouter = Router();

//create new user
usersRouter.post('/', async (req, res) => {
  const result = userSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      errors: result.error.issues,
    });
  }

  const { name, password } = req.body ?? {};

  try {
    const user = await createUser({ name, password });

    res.status(201).json({
      id: user.id,
      name: user.name,
    });
  } catch (error) {
    console.error('Error creating user:', error);
    return res.status(500).json({ error: 'Failed to create user' });
  }
});

//get all users
usersRouter.get('/all', validateAuth, async (req, res) => {
  try {
    const users = await findAllUsers();

    if (users.length === 0) {
      return res.status(404).json({ error: 'No users found.' });
    }

    res.status(200).json(
      users.map(({ id, name }) => ({ id, name }))
    );
  } catch (error) {
    console.error('Error fetching users:', error);
    return res.status(500).json({ error: 'Failed to fetch users' });
  }
});

//update user
usersRouter.patch('/:id', validateAuth, async (req, res) => {
  const id = Number(req.params.id);
  const idLoggedUser = req.loggedUser.id;
  const roleLoggedUser = req.loggedUser.role;

  if (idLoggedUser !== id && roleLoggedUser !== 'admin') {
    return res.status(403).json({ error: 'Access denied! You can only update your own account.' });
  }

  const result = userSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({
      errors: result.error.issues,
    });
  }

  const { name, password } = req.body ?? {};

  try {
    const user = await updateUser(id, { name, password });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(200).json({
      id: user.id,
      name: user.name,
    });
  } catch (error) {
    console.error('Error updating user:', error);
    return res.status(500).json({ error: 'Failed to update user' });
  }

});

//delete user
usersRouter.delete('/:id', validateAuth, async (req, res) => {
  const id = Number(req.params.id);
  const idLoggedUser = req.loggedUser.id;
  const roleLoggedUser = req.loggedUser.role;

  if (idLoggedUser !== id && roleLoggedUser !== 'admin') {
    return res.status(403).json({ error: 'Access denied! You can only delete your own account.' });
  }

  try {
    const result = await deleteUserById(id);

    if (result.affected === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(204).send();
  } catch (error) {
    console.error('Error deleting user:', error);
    return res.status(500).json({ error: 'Failed to delete user' });
  }
});

const userSchema = z.object({
  name: z
    .string({ error: 'Name and password are required' })
    .refine((name) => name.trim().length > 0, 'Name and password are required')
    .refine((name) => !/\p{N}/u.test(name), 'Name must not contain numbers')
    .min(3, 'Name must be between 3 and 99 characters long')
    .max(99, 'Name must be between 3 and 99 characters long'),

  password: z
    .string({ error: 'Name and password are required' })
    .refine((password) => password.trim().length > 0, 'Name and password are required')
    .min(6, 'Password must be between 6 and 16 characters long')
    .max(16, 'Password must be between 6 and 16 characters long')
    .regex(/[A-Z]/, 'Password must contain an uppercase letter')
    .regex(/[a-z]/, 'Password must contain a lowercase letter')
    .regex(/\d/, 'Password must contain a number')
    .regex(/[^A-Za-z0-9\s]/, 'Password must contain a symbol'),
});

export { usersRouter };