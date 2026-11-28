import { Router } from 'express';
import { pool } from '../db.js';
import { ah } from '../middleware/auth.js';

const router = Router();

router.get('/', ah(async (req, res) => {
  // Real per-category inventory count (left join so empty categories still
  // list) — the homepage collection cards must never show invented numbers.
  // Archived listings are excluded: the count has to match what the catalog
  // actually offers when the card is tapped.
  const { rows } = await pool.query(`
    select c.*, count(p.id)::int as plant_count
    from categories c
    left join plants p on p.category_id = c.id and p.archived_at is null
    group by c.id
    order by c.sort_order
  `);
  res.json(rows);
}));

export default router;
