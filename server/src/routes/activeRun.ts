import { Router } from 'express';
import { prisma } from '../prisma.js';
import { serializeActiveRun } from './responses.js';

const router = Router();

/**
 * The keyword run in progress, or null: the RunManager allows one at a time. Read from the
 * database, where a run stays Running until it ends (and start-up stops any left over).
 */
router.get('/', async (_req, res) => {
  const run = await prisma.keywordRun.findFirst({
    where: { status: 'Running' },
    orderBy: { date: 'desc' },
    include: { keyword: { select: { text: true, project: { select: { id: true, name: true } } } } },
  });
  res.json(run ? serializeActiveRun(run) : null);
});

export default router;
