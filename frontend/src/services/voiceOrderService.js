import axios from 'axios';

export async function processVoiceInput(input, sessionId) {
  try {
    const response = await axios.post('/api/voice-order/process', {
      input,
      sessionId
    });
    return response.data;
  } catch (error) {
    console.error('Error processing voice input:', error);
    throw error;
  }
}

export async function getVoiceOrderState(sessionId) {
  try {
    const response = await axios.get('/api/voice-order/state', {
      params: { sessionId }
    });
    return response.data;
  } catch (error) {
    console.error('Error getting voice order state:', error);
    throw error;
  }
}

export async function clearVoiceOrderSession(sessionId) {
  try {
    const response = await axios.post('/api/voice-order/clear', null, {
      params: { sessionId }
    });
    return response.data;
  } catch (error) {
    console.error('Error clearing voice order session:', error);
    throw error;
  }
}
