import { Router } from 'express';
import handler from 'express-async-handler';
import auth from '../middleware/auth.mid.js';
import VoiceOrderAgent from '../services/voiceOrderAgent.js';

const router = Router();
router.use(auth);

// Process voice input
router.post(
  '/process',
  handler(async (req, res) => {
    const { input, sessionId } = req.body;
    const userId = req.user.id;

    if (!input || typeof input !== 'string' || input.trim().length === 0) {
      return res.status(400).send({ 
        error: 'Invalid input',
        response: 'I didn\'t catch that. Could you repeat, please?'
      });
    }

    // Use user-specific session ID
    const agentSessionId = sessionId || `user_${userId}`;
    const agent = VoiceOrderAgent.getSession(agentSessionId);

    try {
      const result = await agent.process(input.trim());
      res.send(result);
    } catch (error) {
      console.error('Voice order agent error:', error);
      res.status(500).send({
        error: 'Processing error',
        response: 'Sorry, I encountered an error. Please try again.'
      });
    }
  })
);

// Get current order state
router.get(
  '/state',
  handler(async (req, res) => {
    const userId = req.user.id;
    const { sessionId } = req.query;
    const agentSessionId = sessionId || `user_${userId}`;
    const agent = VoiceOrderAgent.getSession(agentSessionId);

    const orderState = agent.getOrderState();
    res.send(orderState);
  })
);

// Clear session
router.post(
  '/clear',
  handler(async (req, res) => {
    const userId = req.user.id;
    const { sessionId } = req.query;
    const agentSessionId = sessionId || `user_${userId}`;
    const agent = VoiceOrderAgent.getSession(agentSessionId);

    agent.clearSession();
    res.send({ message: 'Session cleared', orderState: agent.getOrderState() });
  })
);

export default router;
