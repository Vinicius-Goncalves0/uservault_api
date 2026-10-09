import { Router } from 'express';

import { validateAuth } from '../service/authMiddleware.js'
import { createUserSchema, updateUserSchema } from '../validator/userValidators/userSchema.js';
import * as userValidator from "../validator/userValidators/userValidator.js"

import * as usersService from '../service/usersService.js';

const usersRouter = Router();

//create new user
usersRouter.post('/', async (req, res) => {
  const result = createUserSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const { name, password } = result.data;

  try {
    const user = await usersService.createUser({ name, password });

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
    const users = await usersService.readAllUsers();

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

  if (!userValidator.isValidId(id)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  if (!userValidator.canManageUser(id, req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied! You can only update your own account.' });
  }

  const result = updateUserSchema.safeParse(req.body);

  if (!result.success) {
    return res.status(400).json({ error: result.error.issues[0].message });
  }

  const { name, password } = result.data;

  try {
    const user = await usersService.updateUser(id, { name, password });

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

  if (!userValidator.isValidId(id)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  if (!userValidator.canManageUser(id, req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied! You can only delete your own account.' });
  }

  try {
    const result = await usersService.deleteUserById(id);

    if (result.affected === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    return res.status(204).send();
  } catch (error) {
    console.error('Error deleting user:', error);
    return res.status(500).json({ error: 'Failed to delete user' });
  }
});

export { usersRouter };