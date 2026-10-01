import express, { json } from 'express';
import 'dotenv/config';
import DataSource from './config/data-source.js';

const app = express();
app.use(json());

const PORT = process.env.PORT || 3000;

DataSource.initialize()
  .then(() => {
    console.log("Connected on PostgreSQL Supabase successfully!");

    app.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Error during Data Source initialization:", err);
  });

app.post('/user', async (req, res) => {
  const { name, password } = req.body;
  const usuarioRepo = DataSource.getRepository("User");
  
  const novoUsuario = usuarioRepo.create({ name, password });
  await usuarioRepo.save(novoUsuario);
  
  res.status(201).json(novoUsuario);
});

app.get('/users', async (req, res) => {
  const usuarioRepo = DataSource.getRepository("User");
  const usuarios = await usuarioRepo.find();
  res.json(usuarios);
});