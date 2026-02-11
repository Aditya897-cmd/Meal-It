import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useCart } from '../../hooks/useCart';
import { useAuth } from '../../hooks/useAuth';
import { processVoiceInput } from '../../services/voiceOrderService';
import { toast } from 'react-toastify';
import classes from './voiceOrdering.module.css';

export default function VoiceOrdering() {
  const { cart, addToCart, removeFromCart, changeQuantity, clearCart } = useCart();
  const { user } = useAuth();
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastResponse, setLastResponse] = useState('');
  const [sessionId, setSessionId] = useState(null);
  const recognitionRef = useRef(null);
  const synthRef = useRef(null);

  const speak = useCallback((text) => {
    if (synthRef.current) {
      synthRef.current.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 0.9;
      utterance.pitch = 1;
      utterance.volume = 1;
      synthRef.current.speak(utterance);
    }
  }, []);

  const handleAction = useCallback(async (action) => {
    switch (action.type) {
      case 'add_item':
        // Sync cart with voice order state
        action.items.forEach(item => {
          const existingItem = cart.items.find(cartItem => cartItem.food.id === item.food.id);
          if (existingItem) {
            if (existingItem.quantity !== item.quantity) {
              changeQuantity(existingItem, item.quantity);
            }
          } else {
            addToCart({
              id: item.food.id,
              name: item.food.name,
              price: item.food.price,
              imageUrl: item.food.imageUrl
            });
          }
        });
        // Remove items that are not in voice order
        cart.items.forEach(cartItem => {
          if (!action.items.find(item => item.food.id === cartItem.food.id)) {
            removeFromCart(cartItem.food.id);
          }
        });
        break;

      case 'remove_item':
        // Sync cart
        action.items.forEach(item => {
          const existingItem = cart.items.find(cartItem => cartItem.food.id === item.food.id);
          if (existingItem && existingItem.quantity !== item.quantity) {
            changeQuantity(existingItem, item.quantity);
          }
        });
        // Remove items not in voice order
        cart.items.forEach(cartItem => {
          if (!action.items.find(item => item.food.id === cartItem.food.id)) {
            removeFromCart(cartItem.food.id);
          }
        });
        break;

      case 'modify_item':
        // Sync cart
        action.items.forEach(item => {
          const existingItem = cart.items.find(cartItem => cartItem.food.id === item.food.id);
          if (existingItem) {
            changeQuantity(existingItem, item.quantity);
          } else {
            addToCart({
              id: item.food.id,
              name: item.food.name,
              price: item.food.price,
              imageUrl: item.food.imageUrl
            });
          }
        });
        break;

      case 'cancel_order':
        clearCart();
        break;

      case 'confirm_order':
        // Cart is already synced, user can proceed to checkout
        toast.success('Order ready! Proceed to checkout.');
        break;

      default:
        break;
    }
  }, [cart, addToCart, removeFromCart, changeQuantity, clearCart]);

  const handleVoiceInput = useCallback(async (input) => {
    if (!input || input.trim().length === 0) return;

    setIsProcessing(true);
    setLastResponse('');

    try {
      const result = await processVoiceInput(input, sessionId);
      
      // Update response
      setLastResponse(result.response);

      // Speak the response
      speak(result.response);

      // Handle actions
      if (result.action) {
        await handleAction(result.action);
      }

      // Handle suggestions/clarifications
      if (result.suggestion) {
        // Could show a confirmation dialog here
        console.log('Suggestion:', result.suggestion);
      }

      if (result.recommendations) {
        console.log('Recommendations:', result.recommendations);
      }

    } catch (error) {
      const errorMsg = 'Sorry, I encountered an error processing your request.';
      setLastResponse(errorMsg);
      speak(errorMsg);
      toast.error('Error processing voice input');
    } finally {
      setIsProcessing(false);
    }
  }, [sessionId, speak, handleAction]);

  useEffect(() => {
    // Initialize session ID
    if (user) {
      setSessionId(`user_${user.id}_${Date.now()}`);
    }

    // Initialize Speech Recognition
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
      const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = false;
      recognitionRef.current.interimResults = false;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onresult = async (event) => {
        const transcript = event.results[0][0].transcript;
        await handleVoiceInput(transcript);
      };

      recognitionRef.current.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        setIsListening(false);
        if (event.error === 'no-speech') {
          speak('I didn\'t hear anything. Please try again.');
        } else if (event.error === 'not-allowed') {
          speak('Microphone access denied. Please enable microphone permissions.');
          toast.error('Microphone access denied');
        } else {
          speak('Sorry, I encountered an error. Please try again.');
        }
      };

      recognitionRef.current.onend = () => {
        setIsListening(false);
      };
    } else {
      console.warn('Speech recognition not supported');
    }

    // Initialize Speech Synthesis
    if ('speechSynthesis' in window) {
      synthRef.current = window.speechSynthesis;
    }

    return () => {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
      }
      if (synthRef.current) {
        synthRef.current.cancel();
      }
    };
  }, [user, handleVoiceInput, speak]);

  const startListening = () => {
    if (!recognitionRef.current) {
      toast.error('Speech recognition not supported in your browser');
      return;
    }

    if (!user) {
      toast.error('Please login to use voice ordering');
      return;
    }

    try {
      recognitionRef.current.start();
      setIsListening(true);
      speak('Listening...');
    } catch (error) {
      console.error('Error starting recognition:', error);
      setIsListening(false);
      toast.error('Error starting voice recognition');
    }
  };

  const stopListening = () => {
    if (recognitionRef.current) {
      recognitionRef.current.stop();
    }
    setIsListening(false);
  };

  const handleTextInput = async (e) => {
    if (e.key === 'Enter' && e.target.value.trim()) {
      await handleVoiceInput(e.target.value);
      e.target.value = '';
    }
  };

  return (
    <div className={classes.voiceOrdering}>
      <div className={classes.container}>
        <h3 className={classes.title}>Voice Ordering</h3>
        
        {!user && (
          <p className={classes.warning}>Please login to use voice ordering</p>
        )}

        <div className={classes.controls}>
          <button
            className={`${classes.micButton} ${isListening ? classes.listening : ''}`}
            onClick={isListening ? stopListening : startListening}
            disabled={!user || isProcessing}
            title={isListening ? 'Stop listening' : 'Start voice ordering'}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
            >
              {isListening ? (
                <rect x="9" y="2" width="6" height="12" rx="3" fill="currentColor" />
              ) : (
                <path
                  d="M12 1C10.34 1 9 2.34 9 4V11C9 12.66 10.34 14 12 14C13.66 14 15 12.66 15 11V4C15 2.34 13.66 1 12 1ZM19 11V12C19 15.87 15.87 19 12 19C8.13 19 5 15.87 5 12V11H7V12C7 14.76 9.24 17 12 17C14.76 17 17 14.76 17 12V11H19ZM12 19C13.1 19 14 19.9 14 21H10C10 19.9 10.9 19 12 19Z"
                  fill="currentColor"
                />
              )}
            </svg>
          </button>

          <div className={classes.status}>
            {isListening && <span className={classes.listeningIndicator}>Listening...</span>}
            {isProcessing && <span className={classes.processingIndicator}>Processing...</span>}
          </div>
        </div>

        <div className={classes.textInput}>
          <input
            type="text"
            placeholder="Or type your order here..."
            onKeyPress={handleTextInput}
            disabled={!user || isProcessing}
          />
        </div>

        {lastResponse && (
          <div className={classes.response}>
            <p className={classes.responseText}>{lastResponse}</p>
          </div>
        )}

        {cart.items.length > 0 && (
          <div className={classes.cartSummary}>
            <p className={classes.cartTitle}>Current Order:</p>
            <ul className={classes.cartItems}>
              {cart.items.map(item => (
                <li key={item.food.id}>
                  {item.quantity}x {item.food.name} - ${item.price.toFixed(2)}
                </li>
              ))}
            </ul>
            <p className={classes.cartTotal}>Total: ${cart.totalPrice.toFixed(2)}</p>
          </div>
        )}
      </div>
    </div>
  );
}
