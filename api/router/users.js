import { Router } from 'express';
import { AppDataSource } from '../config/data-source.js';

const usersRouter = Router();

usersRouter.post('/', async (req, res) => {
  const { name, password } = req.body;
  const usuarioRepo = AppDataSource.getRepository("User");
  
  const novoUsuario = usuarioRepo.create({ name, password });
  await usuarioRepo.save(novoUsuario);
  
  res.status(201).json(novoUsuario);
});

usersRouter.get('/all', async (req, res) => {
  const usuarioRepo = AppDataSource.getRepository("User");
  const usuarios = await usuarioRepo.find();
  res.json(usuarios);
});

export { usersRouter };