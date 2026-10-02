import { Router } from 'express';

const indexRouter = Router();

indexRouter.get('/', (req, res) => {
  res.send('Welcome to the API!');
});

export { indexRouter };