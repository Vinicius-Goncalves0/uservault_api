import { Router } from 'express';
import { createUser, findAllUsers, updateUser, deleteUserById } from '../service/usersService.js';
import { validateAuth } from '../service/authMiddleware.js'

const usersRouter = Router();

//create new user
usersRouter.post('/', async (req, res) => {
  const { name, password } = req.body ?? {};
  const validationError = validateRulesNamePassword(name, password);

  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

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

  const { name, password } = req.body ?? {};
  const validationError = validateRulesNamePassword(name, password);

  if (validationError) {
    return res.status(400).json({ error: validationError });
  }

  try {
    const user = await updateUser(id, req.body);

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

function validateRulesNamePassword(name, password) {
  if (typeof name !== 'string' || typeof password !== 'string') {
    return 'Name and password are required';
  }

  const invalidRule = [
    [/\p{N}/u.test(name), 'Name must not contain numbers'],
    [name.length <= 3 || name.length >= 100, 'Name must be between 4 and 99 characters long'],
    [password.length < 6 || password.length > 16, 'Password must be between 6 and 16 characters long'],
    [!/[A-Z]/.test(password), 'Password must contain an uppercase letter'],
    [!/[a-z]/.test(password), 'Password must contain a lowercase letter'],
    [!/\d/.test(password), 'Password must contain a number'],
    [!/[^A-Za-z0-9\s]/.test(password), 'Password must contain a symbol'],
  ].find(([isInvalid]) => isInvalid);

  return invalidRule?.[1] ?? null;
}

export { usersRouter };