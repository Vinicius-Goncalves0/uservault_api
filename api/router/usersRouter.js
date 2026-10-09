import { Router } from 'express';

import { createUserSchema, updateUserSchema } from '../validator/schema/userSchema.js';
import { isValidId, selfAccessValidator, validateBody } from "../validator/validator.js";
import { validateAuth } from '../middleware/authMiddleware.js';

import * as usersService from '../service/usersService.js';

const usersRouter = Router();

//create new user
usersRouter.post('/', validateBody(createUserSchema), async (req, res) => {
  const { name, password } = req.body;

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
usersRouter.patch('/:userId', validateAuth, validateBody(updateUserSchema),async (req, res) => {
  const { name, password } = req.body;
  const userId = Number(req.params.userId);

  if (!isValidId(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  if (!selfAccessValidator(userId, req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied! You can only update your own account.' });
  }

  try {
    const user = await usersService.updateUser(userId, { name, password });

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
usersRouter.delete('/:userId', validateAuth, async (req, res) => {
  const userId = Number(req.params.userId);

  if (!isValidId(userId)) {
    return res.status(400).json({ error: 'Invalid user id' });
  }

  if (!selfAccessValidator(userId, req.loggedUser)) {
    return res.status(403).json({ error: 'Access denied! You can only delete your own account.' });
  }

  try {
    const result = await usersService.deleteUserById(userId);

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