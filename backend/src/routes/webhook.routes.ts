import { Router } from 'express';
import { processEvolutionWebhook } from '../services/webhook.service';

export const webhookRouter = Router();

webhookRouter.post('/evolution', async (req, res, next) => {
  try {
    const result = await processEvolutionWebhook(req.body ?? {});
    res.status(200).json({ ok: true, ...result });
  } catch (err) {
    next(err);
  }
});
