import { FoodModel } from '../models/food.model.js';

// In-memory session storage (in production, use Redis or similar)
const sessions = new Map();

class VoiceOrderAgent {
  constructor(sessionId) {
    this.sessionId = sessionId;
    this.orderState = {
      items: [],
      preferences: {
        spiceLevel: null,
        vegetarian: false,
        dietaryRestrictions: [],
      },
    };
    this.menuCache = null;
  }

  // Initialize or get session
  static getSession(sessionId) {
    if (!sessions.has(sessionId)) {
      sessions.set(sessionId, new VoiceOrderAgent(sessionId));
    }
    return sessions.get(sessionId);
  }

  // Detect intent from user input
  detectIntent(input) {
    const lowerInput = input.toLowerCase().trim();
    
    // Cancel order
    if (this.matches(lowerInput, ['cancel', 'abort', 'stop', 'nevermind', 'forget it'])) {
      return { intent: 'cancel_order', confidence: 0.95 };
    }

    // Confirm order
    if (this.matches(lowerInput, ['confirm', 'place order', 'order now', 'checkout', 'proceed', 'yes', 'okay', 'done'])) {
      return { intent: 'confirm_order', confidence: 0.95 };
    }

    // Remove item
    if (this.matches(lowerInput, ['remove', 'delete', 'take out', 'drop'])) {
      return { intent: 'remove_item', confidence: 0.85 };
    }

    // Modify item
    if (this.matches(lowerInput, ['change', 'modify', 'update', 'edit', 'different'])) {
      return { intent: 'modify_item', confidence: 0.85 };
    }

    // Recommend food
    if (this.matches(lowerInput, ['recommend', 'suggest', 'what should', 'what do you', 'help me choose', 'what\'s good'])) {
      return { intent: 'recommend_food', confidence: 0.9 };
    }

    // Add item (default if contains food-related keywords or numbers)
    if (this.matches(lowerInput, ['add', 'get', 'order', 'want', 'need', 'give me', 'i\'ll have', 'i\'d like']) ||
        /\d+/.test(lowerInput) || this.containsFoodKeywords(lowerInput)) {
      return { intent: 'add_item', confidence: 0.8 };
    }

    // General query
    return { intent: 'general_query', confidence: 0.7 };
  }

  matches(input, keywords) {
    return keywords.some(keyword => input.includes(keyword));
  }

  containsFoodKeywords(input) {
    const foodKeywords = ['pizza', 'burger', 'pasta', 'salad', 'soup', 'rice', 'chicken', 'beef', 'fish', 'vegetable', 'food', 'meal', 'dish'];
    return foodKeywords.some(keyword => input.includes(keyword));
  }

  // Extract quantity from input
  extractQuantity(input) {
    const numbers = input.match(/\d+/);
    if (numbers) {
      const num = parseInt(numbers[0]);
      return num > 0 && num <= 10 ? num : 1;
    }
    
    // Handle word numbers
    const wordNumbers = {
      'one': 1, 'two': 2, 'three': 3, 'four': 4, 'five': 5,
      'six': 6, 'seven': 7, 'eight': 8, 'nine': 9, 'ten': 10,
      'a': 1, 'an': 1, 'single': 1, 'double': 2, 'triple': 3
    };
    
    for (const [word, num] of Object.entries(wordNumbers)) {
      if (input.includes(word)) return num;
    }
    
    return 1;
  }

  // Extract preferences from input
  extractPreferences(input) {
    const lowerInput = input.toLowerCase();
    const preferences = {};

    // Spice level
    if (lowerInput.includes('spicy') || lowerInput.includes('hot')) {
      preferences.spiceLevel = 'spicy';
    } else if (lowerInput.includes('mild') || lowerInput.includes('not spicy')) {
      preferences.spiceLevel = 'mild';
    }

    // Vegetarian
    if (lowerInput.includes('vegetarian') || lowerInput.includes('veggie')) {
      preferences.vegetarian = true;
    }

    return preferences;
  }

  // Find food item by name (fuzzy matching)
  async findFoodItem(searchTerm, menu) {
    const lowerSearch = searchTerm.toLowerCase().trim();
    
    // Exact match
    let match = menu.find(food => 
      food.name.toLowerCase() === lowerSearch
    );
    if (match) return match;

    // Partial match
    match = menu.find(food => 
      food.name.toLowerCase().includes(lowerSearch) ||
      lowerSearch.includes(food.name.toLowerCase())
    );
    if (match) return match;

    // Tag match
    match = menu.find(food => 
      food.tags.some(tag => tag.toLowerCase().includes(lowerSearch))
    );
    if (match) return match;

    // Origin match
    match = menu.find(food => 
      food.origins.some(origin => origin.toLowerCase().includes(lowerSearch))
    );
    if (match) return match;

    // Fuzzy word matching
    const searchWords = lowerSearch.split(/\s+/);
    const scored = menu.map(food => {
      const foodName = food.name.toLowerCase();
      const score = searchWords.reduce((acc, word) => {
        if (foodName.includes(word)) acc += 1;
        return acc;
      }, 0);
      return { food, score };
    }).filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score);

    return scored.length > 0 ? scored[0].food : null;
  }

  // Find closest alternative
  findClosestAlternative(searchTerm, menu) {
    const alternatives = menu.filter(food => {
      const foodName = food.name.toLowerCase();
      const searchLower = searchTerm.toLowerCase();
      
      // Check if any word matches
      const searchWords = searchLower.split(/\s+/);
      return searchWords.some(word => foodName.includes(word) && word.length > 2);
    });

    return alternatives.length > 0 ? alternatives[0] : null;
  }

  // Process add item intent
  async processAddItem(input, menu) {
    const quantity = this.extractQuantity(input);
    const preferences = this.extractPreferences(input);
    
    // Extract food name (remove quantity and preference words)
    let foodName = input.toLowerCase()
      .replace(/\d+/g, '')
      .replace(/\b(add|get|order|want|need|give me|i'll have|i'd like|please)\b/g, '')
      .replace(/\b(spicy|mild|hot|vegetarian|veggie)\b/g, '')
      .trim();

    if (!foodName || foodName.length < 2) {
      return {
        response: "What would you like to add? Please tell me the name of the food item.",
        action: null,
        needsClarification: true
      };
    }

    const foodItem = await this.findFoodItem(foodName, menu);
    
    if (!foodItem) {
      const alternative = this.findClosestAlternative(foodName, menu);
      if (alternative) {
        return {
          response: `I couldn't find "${foodName}". Did you mean ${alternative.name}?`,
          action: null,
          needsClarification: true,
          suggestion: alternative
        };
      }
      return {
        response: `Sorry, I couldn't find "${foodName}" on our menu. Would you like me to recommend something?`,
        action: null,
        needsClarification: true
      };
    }

    // Apply preferences
    const itemPreferences = { ...this.orderState.preferences, ...preferences };
    
    // Update preferences if specified
    if (preferences.spiceLevel) {
      this.orderState.preferences.spiceLevel = preferences.spiceLevel;
    }
    if (preferences.vegetarian !== undefined) {
      this.orderState.preferences.vegetarian = preferences.vegetarian;
    }

    // Add to order
    const existingItem = this.orderState.items.find(item => item.food.id === foodItem._id.toString());
    
    if (existingItem) {
      existingItem.quantity += quantity;
      existingItem.price = existingItem.food.price * existingItem.quantity;
    } else {
      this.orderState.items.push({
        food: {
          id: foodItem._id.toString(),
          name: foodItem.name,
          price: foodItem.price,
          imageUrl: foodItem.imageUrl
        },
        quantity: quantity,
        price: foodItem.price * quantity,
        preferences: itemPreferences
      });
    }

    const totalItems = this.orderState.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = this.orderState.items.reduce((sum, item) => sum + item.price, 0);

    return {
      response: `Added ${quantity} ${foodItem.name}${quantity > 1 ? '' : ''}. You have ${totalItems} item${totalItems !== 1 ? 's' : ''} in your order. Total: $${totalPrice.toFixed(2)}.`,
      action: {
        type: 'add_item',
        items: this.orderState.items,
        totalPrice,
        totalCount: totalItems
      },
      needsClarification: false
    };
  }

  // Process remove item intent
  async processRemoveItem(input, menu) {
    if (this.orderState.items.length === 0) {
      return {
        response: "Your order is empty. There's nothing to remove.",
        action: null,
        needsClarification: false
      };
    }

    // Extract food name
    let foodName = input.toLowerCase()
      .replace(/\b(remove|delete|take out|drop)\b/g, '')
      .trim();

    if (!foodName || foodName.length < 2) {
      return {
        response: `What would you like to remove? Your current order has: ${this.orderState.items.map(item => item.food.name).join(', ')}.`,
        action: null,
        needsClarification: true
      };
    }

    const foodItem = await this.findFoodItem(foodName, menu);
    
    if (!foodItem) {
      return {
        response: `I couldn't find "${foodName}" in your order.`,
        action: null,
        needsClarification: false
      };
    }

    const itemIndex = this.orderState.items.findIndex(
      item => item.food.id === foodItem._id.toString()
    );

    if (itemIndex === -1) {
      return {
        response: `${foodItem.name} is not in your order.`,
        action: null,
        needsClarification: false
      };
    }

    this.orderState.items.splice(itemIndex, 1);
    const totalItems = this.orderState.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = this.orderState.items.reduce((sum, item) => sum + item.price, 0);

    return {
      response: `Removed ${foodItem.name}. You have ${totalItems} item${totalItems !== 1 ? 's' : ''} remaining.`,
      action: {
        type: 'remove_item',
        items: this.orderState.items,
        totalPrice,
        totalCount: totalItems
      },
      needsClarification: false
    };
  }

  // Process modify item intent
  async processModifyItem(input, menu) {
    if (this.orderState.items.length === 0) {
      return {
        response: "Your order is empty. There's nothing to modify.",
        action: null,
        needsClarification: false
      };
    }

    const quantity = this.extractQuantity(input);
    let foodName = input.toLowerCase()
      .replace(/\b(change|modify|update|edit|different)\b/g, '')
      .replace(/\d+/g, '')
      .trim();

    if (!foodName || foodName.length < 2) {
      return {
        response: `What would you like to modify? Your order has: ${this.orderState.items.map(item => item.food.name).join(', ')}.`,
        action: null,
        needsClarification: true
      };
    }

    const foodItem = await this.findFoodItem(foodName, menu);
    if (!foodItem) {
      return {
        response: `I couldn't find "${foodName}" in your order.`,
        action: null,
        needsClarification: false
      };
    }

    const item = this.orderState.items.find(
      item => item.food.id === foodItem._id.toString()
    );

    if (!item) {
      return {
        response: `${foodItem.name} is not in your order.`,
        action: null,
        needsClarification: false
      };
    }

    item.quantity = quantity;
    item.price = item.food.price * quantity;

    const totalItems = this.orderState.items.reduce((sum, item) => sum + item.quantity, 0);
    const totalPrice = this.orderState.items.reduce((sum, item) => sum + item.price, 0);

    return {
      response: `Updated ${foodItem.name} to ${quantity}. Your total is $${totalPrice.toFixed(2)}.`,
      action: {
        type: 'modify_item',
        items: this.orderState.items,
        totalPrice,
        totalCount: totalItems
      },
      needsClarification: false
    };
  }

  // Process recommend food intent
  async processRecommendFood(input, menu) {
    if (menu.length === 0) {
      return {
        response: "Sorry, our menu is currently empty.",
        action: null,
        needsClarification: false
      };
    }

    // Filter by preferences
    let recommendations = [...menu];
    
    if (this.orderState.preferences.vegetarian) {
      recommendations = recommendations.filter(food => 
        food.tags.some(tag => tag.toLowerCase().includes('vegetarian'))
      );
    }

    // Sort by stars (rating) and favorites
    recommendations.sort((a, b) => {
      if (a.favorite && !b.favorite) return -1;
      if (!a.favorite && b.favorite) return 1;
      return b.stars - a.stars;
    });

    const topRecommendations = recommendations.slice(0, 3);
    
    if (topRecommendations.length === 0) {
      return {
        response: "I couldn't find recommendations matching your preferences. Here are some popular items: " + 
                  menu.slice(0, 3).map(f => f.name).join(', ') + ".",
        action: null,
        needsClarification: false
      };
    }

    const recNames = topRecommendations.map(f => f.name).join(', ');
    return {
      response: `I recommend: ${recNames}. Would you like to add any of these?`,
      action: null,
      needsClarification: false,
      recommendations: topRecommendations
    };
  }

  // Process confirm order intent
  processConfirmOrder() {
    if (this.orderState.items.length === 0) {
      return {
        response: "Your order is empty. Please add some items first.",
        action: null,
        needsClarification: false
      };
    }

    const totalPrice = this.orderState.items.reduce((sum, item) => sum + item.price, 0);
    const itemSummary = this.orderState.items
      .map(item => `${item.quantity}x ${item.food.name}`)
      .join(', ');

    return {
      response: `Ready to place your order? You have: ${itemSummary}. Total: $${totalPrice.toFixed(2)}.`,
      action: {
        type: 'confirm_order',
        items: this.orderState.items,
        totalPrice,
        totalCount: this.orderState.items.reduce((sum, item) => sum + item.quantity, 0)
      },
      needsClarification: false
    };
  }

  // Process cancel order intent
  processCancelOrder() {
    this.orderState.items = [];
    return {
      response: "Order cancelled. Your cart has been cleared.",
      action: {
        type: 'cancel_order',
        items: [],
        totalPrice: 0,
        totalCount: 0
      },
      needsClarification: false
    };
  }

  // Process general query
  async processGeneralQuery(input, menu) {
    const lowerInput = input.toLowerCase();

    // Check order status
    if (this.matches(lowerInput, ['what', 'show', 'tell', 'current', 'order status', 'what do i have'])) {
      if (this.orderState.items.length === 0) {
        return {
          response: "Your order is empty. Would you like to add something?",
          action: null,
          needsClarification: false
        };
      }

      const itemSummary = this.orderState.items
        .map(item => `${item.quantity}x ${item.food.name}`)
        .join(', ');
      const totalPrice = this.orderState.items.reduce((sum, item) => sum + item.price, 0);

      return {
        response: `You have: ${itemSummary}. Total: $${totalPrice.toFixed(2)}.`,
        action: null,
        needsClarification: false
      };
    }

    // Menu query
    if (this.matches(lowerInput, ['menu', 'what do you have', 'what\'s available', 'what can'])) {
      const categories = [...new Set(menu.flatMap(f => f.tags))].slice(0, 5);
      return {
        response: `We have ${menu.length} items available. Categories include: ${categories.join(', ')}. What would you like?`,
        action: null,
        needsClarification: false
      };
    }

    return {
      response: "I can help you add items, remove items, modify your order, or recommend food. What would you like to do?",
      action: null,
      needsClarification: false
    };
  }

  // Main processing method
  async process(input) {
    // Load menu if not cached
    if (!this.menuCache) {
      this.menuCache = await FoodModel.find({});
    }

    const intent = this.detectIntent(input);
    
    let result;
    switch (intent.intent) {
      case 'add_item':
        result = await this.processAddItem(input, this.menuCache);
        break;
      case 'remove_item':
        result = await this.processRemoveItem(input, this.menuCache);
        break;
      case 'modify_item':
        result = await this.processModifyItem(input, this.menuCache);
        break;
      case 'recommend_food':
        result = await this.processRecommendFood(input, this.menuCache);
        break;
      case 'confirm_order':
        result = this.processConfirmOrder();
        break;
      case 'cancel_order':
        result = this.processCancelOrder();
        break;
      case 'general_query':
      default:
        result = await this.processGeneralQuery(input, this.menuCache);
    }

    return {
      ...result,
      intent: intent.intent,
      confidence: intent.confidence,
      orderState: {
        items: this.orderState.items,
        totalPrice: this.orderState.items.reduce((sum, item) => sum + item.price, 0),
        totalCount: this.orderState.items.reduce((sum, item) => sum + item.quantity, 0)
      }
    };
  }

  // Get current order state
  getOrderState() {
    return {
      items: this.orderState.items,
      totalPrice: this.orderState.items.reduce((sum, item) => sum + item.price, 0),
      totalCount: this.orderState.items.reduce((sum, item) => sum + item.quantity, 0),
      preferences: this.orderState.preferences
    };
  }

  // Clear session
  clearSession() {
    this.orderState.items = [];
    this.orderState.preferences = {
      spiceLevel: null,
      vegetarian: false,
      dietaryRestrictions: []
    };
  }
}

export default VoiceOrderAgent;
