import { Router } from 'express';
import { pool } from '../db.js';
import { ah } from '../middleware/auth.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  const { rows } = await pool.query('select * from categories order by sort_order');
  res.json(rows);
}));

export default router;
