/**
 * Chat Parser Service
 * Parses WhatsApp and Telegram chat export files
 */

export interface ParsedMessage {
  timestamp: Date;
  sender: string;
  message: string;
  isFromUser: boolean; // false means it's from the persona we're replicating
}

export interface ChatParseResult {
  messages: ParsedMessage[];
  personaName: string;
  userName: string;
  totalMessages: number;
  personaMessages: ParsedMessage[];
  userMessages: ParsedMessage[];
}

export class ChatParserService {
  /**
   * Parse WhatsApp chat export format
   * Format: "12/31/23, 10:30 AM - John: Hello there"
   * Or: "[31.12.23 10:30] John: Hello there"
   */
  parseWhatsAppChat(content: string, userName: string): ChatParseResult {
    const lines = content.split('\n');
    const messages: ParsedMessage[] = [];
    
    // Regex patterns for WhatsApp formats
    const pattern1 = /^(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\s*-\s*([^:]+):\s*(.+)$/i;
    const pattern2 = /^\[(\d{1,2}\.\d{1,2}\.\d{2,4})\s+(\d{1,2}:\d{2}(?::\d{2})?)\]\s*([^:]+):\s*(.+)$/i;
    
    let currentMessage: ParsedMessage | null = null;
    const senders = new Set<string>();
    
    for (const line of lines) {
      if (!line.trim()) continue;
      
      let match = line.match(pattern1) || line.match(pattern2);
      
      if (match) {
        // Save previous message if exists
        if (currentMessage) {
          messages.push(currentMessage);
        }
        
        const [, dateStr, timeStr, sender, messageText] = match;
        const timestamp = this.parseTimestamp(dateStr, timeStr);
        const trimmedSender = sender.trim();
        senders.add(trimmedSender);
        
        currentMessage = {
          timestamp,
          sender: trimmedSender,
          message: messageText.trim(),
          isFromUser: trimmedSender.toLowerCase() === userName.toLowerCase(),
        };
      } else if (currentMessage) {
        // Multi-line message continuation
        currentMessage.message += '\n' + line.trim();
      }
    }
    
    // Add last message
    if (currentMessage) {
      messages.push(currentMessage);
    }
    
    // Determine persona name (the other person, not the user)
    const sendersArray = Array.from(senders);
    const personaName = sendersArray.find(s => s.toLowerCase() !== userName.toLowerCase()) || sendersArray[0];
    
    return {
      messages,
      personaName,
      userName,
      totalMessages: messages.length,
      personaMessages: messages.filter(m => !m.isFromUser),
      userMessages: messages.filter(m => m.isFromUser),
    };
  }

  /**
   * Parse Telegram chat export format
   * Format: "[31.12.23 10:30] John: Hello there"
   */
  parseTelegramChat(content: string, userName: string): ChatParseResult {
    // Telegram format is similar to WhatsApp pattern2, so reuse the logic
    return this.parseWhatsAppChat(content, userName);
  }

  /**
   * Auto-detect chat format and parse accordingly
   */
  parseChat(content: string, userName: string, format?: 'whatsapp' | 'telegram'): ChatParseResult {
    if (format === 'telegram') {
      return this.parseTelegramChat(content, userName);
    }
    
    // Default to WhatsApp (handles both formats)
    return this.parseWhatsAppChat(content, userName);
  }

  /**
   * Parse timestamp from various formats
   */
  private parseTimestamp(dateStr: string, timeStr: string): Date {
    try {
      // Handle different date formats
      let parsedDate: Date;
      
      if (dateStr.includes('/')) {
        // Format: 12/31/23 or 12/31/2023
        const [month, day, year] = dateStr.split('/').map(Number);
        const fullYear = year < 100 ? 2000 + year : year;
        parsedDate = new Date(fullYear, month - 1, day);
      } else if (dateStr.includes('.')) {
        // Format: 31.12.23 or 31.12.2023
        const [day, month, year] = dateStr.split('.').map(Number);
        const fullYear = year < 100 ? 2000 + year : year;
        parsedDate = new Date(fullYear, month - 1, day);
      } else {
        parsedDate = new Date();
      }
      
      // Parse time
      const timeMatch = timeStr.match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i);
      if (timeMatch) {
        let [, hourStr, minuteStr, secondStr, meridiem] = timeMatch;
        let hour = parseInt(hourStr);
        const minute = parseInt(minuteStr);
        const second = secondStr ? parseInt(secondStr) : 0;
        
        // Handle AM/PM
        if (meridiem) {
          if (meridiem.toUpperCase() === 'PM' && hour < 12) {
            hour += 12;
          } else if (meridiem.toUpperCase() === 'AM' && hour === 12) {
            hour = 0;
          }
        }
        
        parsedDate.setHours(hour, minute, second);
      }
      
      return parsedDate;
    } catch (error) {
      console.error('Failed to parse timestamp:', error);
      return new Date();
    }
  }

  /**
   * Extract personality patterns from persona messages
   */
  extractPersonalityPatterns(personaMessages: ParsedMessage[]): {
    commonPhrases: string[];
    communicationStyle: string;
    emojiUsage: string[];
    averageMessageLength: number;
    responsePatterns: string[];
  } {
    const allText = personaMessages.map(m => m.message).join(' ');
    const emojiRegex = /[\u{1F300}-\u{1F9FF}]|[\u{2600}-\u{26FF}]|[\u{2700}-\u{27BF}]/gu;
    
    // Extract emojis
    const emojis = allText.match(emojiRegex) || [];
    const emojiUsage = [...new Set(emojis)];
    
    // Calculate average message length
    const averageMessageLength = personaMessages.length > 0
      ? personaMessages.reduce((sum, m) => sum + m.message.length, 0) / personaMessages.length
      : 0;
    
    // Extract common phrases (3+ words that appear multiple times)
    const phrases: { [key: string]: number } = {};
    personaMessages.forEach(msg => {
      const words = msg.message.toLowerCase().split(/\s+/);
      for (let i = 0; i < words.length - 2; i++) {
        const phrase = words.slice(i, i + 3).join(' ');
        if (phrase.length > 10) { // Filter out very short phrases
          phrases[phrase] = (phrases[phrase] || 0) + 1;
        }
      }
    });
    
    const commonPhrases = Object.entries(phrases)
      .filter(([, count]) => count >= 2)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 10)
      .map(([phrase]) => phrase);
    
    // Determine communication style
    let communicationStyle = 'casual';
    if (averageMessageLength > 200) {
      communicationStyle = 'verbose';
    } else if (averageMessageLength < 30) {
      communicationStyle = 'concise';
    }
    
    // Extract response patterns (common opening phrases)
    const openings = personaMessages
      .map(m => m.message.split(/[.!?]/)[0].trim().toLowerCase())
      .filter(o => o.length > 5 && o.length < 50);
    
    const openingCounts: { [key: string]: number } = {};
    openings.forEach(o => {
      openingCounts[o] = (openingCounts[o] || 0) + 1;
    });
    
    const responsePatterns = Object.entries(openingCounts)
      .filter(([, count]) => count >= 2)
      .sort(([, a], [, b]) => b - a)
      .slice(0, 5)
      .map(([pattern]) => pattern);
    
    return {
      commonPhrases,
      communicationStyle,
      emojiUsage,
      averageMessageLength: Math.round(averageMessageLength),
      responsePatterns,
    };
  }
}
