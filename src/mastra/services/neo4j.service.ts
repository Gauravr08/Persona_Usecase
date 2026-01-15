import neo4j, { Driver, Session } from 'neo4j-driver';
import { ParsedMessage } from './chat-parser.service';

/**
 * Neo4j Service for L2 - Graph Database Storage
 * Stores persona messages, patterns, and relationships from uploaded chats
 */
export class Neo4jService {
  private driver: Driver | null = null;
  private readonly uri: string;
  private readonly user: string;
  private readonly password: string;

  constructor() {
    this.uri = process.env.NEO4J_URI || 'bolt://localhost:7687';
    this.user = process.env.NEO4J_USER || 'neo4j';
    this.password = process.env.NEO4J_PASSWORD || '';

    if (this.password) {
      this.connect();
    } else {
      console.warn('⚠️ NEO4J_PASSWORD not set. Neo4j (L2) disabled.');
    }
  }

  /**
   * Connect to Neo4j
   */
  private connect() {
    try {
      // Detect if using Neo4j Aura (cloud) or local
      const isAura = this.uri.includes('neo4j.io') || this.uri.includes('neo4j+s://');
      
      const config: any = {
        maxConnectionLifetime: 3 * 60 * 60 * 1000, // 3 hours
        maxConnectionPoolSize: 50,
        connectionAcquisitionTimeout: 2 * 60 * 1000, // 2 minutes
      };

      // Only add encryption config if NOT using neo4j+s:// in URI
      // (neo4j+s:// already specifies encryption in the URI)
      if (!this.uri.includes('neo4j+s://')) {
        if (isAura) {
          config.encrypted = 'ENCRYPTION_ON';
          config.trust = 'TRUST_SYSTEM_CA_SIGNED_CERTIFICATES';
        } else {
          config.encrypted = false;
        }
      }

      this.driver = neo4j.driver(
        this.uri,
        neo4j.auth.basic(this.user, this.password),
        config
      );
      
      console.log(`✅ Neo4j Graph DB (L2) initialized - ${isAura ? 'Aura Cloud' : 'Local'}`);
    } catch (error) {
      console.error('❌ Failed to connect to Neo4j:', error);
      this.driver = null;
    }
  }

  /**
   * Get a Neo4j session
   */
  private getSession(): Session | null {
    if (!this.driver) {
      console.warn('Neo4j driver not initialized');
      return null;
    }
    return this.driver.session();
  }

  /**
   * Close Neo4j connection
   */
  async close() {
    if (this.driver) {
      await this.driver.close();
    }
  }

  /**
   * Store persona chat data in Neo4j
   */
  async storePersonaChat(params: {
    userId: string;
    personaName: string;
    userName: string;
    messages: ParsedMessage[];
    personalityPatterns: {
      commonPhrases: string[];
      communicationStyle: string;
      emojiUsage: string[];
      averageMessageLength: number;
      responsePatterns: string[];
    };
  }): Promise<boolean> {
    const session = this.getSession();
    if (!session) return false;

    const { userId, personaName, userName, messages, personalityPatterns } = params;

    try {
      // Create User node
      await session.run(
        `
        MERGE (u:User {id: $userId})
        SET u.name = $userName, u.lastUpdated = datetime()
        `,
        { userId, userName }
      );

      // Create Persona node with personality traits
      await session.run(
        `
        MERGE (p:Persona {name: $personaName, userId: $userId})
        SET p.communicationStyle = $communicationStyle,
            p.averageMessageLength = $averageMessageLength,
            p.emojiUsage = $emojiUsage,
            p.lastUpdated = datetime()
        `,
        {
          personaName,
          userId,
          communicationStyle: personalityPatterns.communicationStyle,
          averageMessageLength: personalityPatterns.averageMessageLength,
          emojiUsage: personalityPatterns.emojiUsage,
        }
      );

      // Create relationship between User and Persona
      await session.run(
        `
        MATCH (u:User {id: $userId})
        MATCH (p:Persona {name: $personaName, userId: $userId})
        MERGE (u)-[:CHATS_WITH]->(p)
        `,
        { userId, personaName }
      );

      // Store common phrases
      for (const phrase of personalityPatterns.commonPhrases) {
        await session.run(
          `
          MATCH (p:Persona {name: $personaName, userId: $userId})
          MERGE (phrase:CommonPhrase {text: $phrase, personaName: $personaName, userId: $userId})
          MERGE (p)-[:USES_PHRASE]->(phrase)
          `,
          { personaName, userId, phrase }
        );
      }

      // Store response patterns
      for (const pattern of personalityPatterns.responsePatterns) {
        await session.run(
          `
          MATCH (p:Persona {name: $personaName, userId: $userId})
          MERGE (rp:ResponsePattern {text: $pattern, personaName: $personaName, userId: $userId})
          MERGE (p)-[:HAS_PATTERN]->(rp)
          `,
          { personaName, userId, pattern }
        );
      }

      // Store sample messages (limit to most recent 100 for performance)
      const recentMessages = messages.slice(-100);
      for (const msg of recentMessages) {
        if (!msg.isFromUser) {
          await session.run(
            `
            MATCH (p:Persona {name: $personaName, userId: $userId})
            CREATE (m:Message {
              text: $text,
              timestamp: datetime($timestamp),
              sender: $sender,
              personaName: $personaName,
              userId: $userId
            })
            MERGE (p)-[:SENT_MESSAGE]->(m)
            `,
            {
              personaName,
              userId,
              text: msg.message,
              timestamp: msg.timestamp.toISOString(),
              sender: msg.sender,
            }
          );
        }
      }

      console.log(`✅ Stored persona "${personaName}" for user "${userId}" in Neo4j`);
      return true;
    } catch (error) {
      console.error('❌ Failed to store persona chat in Neo4j:', error);
      return false;
    } finally {
      await session.close();
    }
  }

  /**
   * Query persona patterns for response generation
   */
  async queryPersonaPatterns(params: {
    userId: string;
    personaName: string;
  }): Promise<{
    communicationStyle: string;
    commonPhrases: string[];
    responsePatterns: string[];
    emojiUsage: string[];
    sampleMessages: string[];
  } | null> {
    const session = this.getSession();
    if (!session) return null;

    const { userId, personaName } = params;

    try {
      // Get persona patterns
      const result = await session.run(
        `
        MATCH (p:Persona {name: $personaName, userId: $userId})
        OPTIONAL MATCH (p)-[:USES_PHRASE]->(phrase:CommonPhrase)
        OPTIONAL MATCH (p)-[:HAS_PATTERN]->(rp:ResponsePattern)
        OPTIONAL MATCH (p)-[:SENT_MESSAGE]->(m:Message)
        RETURN p.communicationStyle as communicationStyle,
               p.emojiUsage as emojiUsage,
               collect(DISTINCT phrase.text) as commonPhrases,
               collect(DISTINCT rp.text) as responsePatterns,
               collect(DISTINCT m.text)[0..10] as sampleMessages
        `,
        { userId, personaName }
      );

      if (result.records.length === 0) {
        return null;
      }

      const record = result.records[0];
      return {
        communicationStyle: record.get('communicationStyle') || 'casual',
        emojiUsage: record.get('emojiUsage') || [],
        commonPhrases: record.get('commonPhrases').filter((p: any) => p),
        responsePatterns: record.get('responsePatterns').filter((p: any) => p),
        sampleMessages: record.get('sampleMessages').filter((m: any) => m),
      };
    } catch (error) {
      console.error('❌ Failed to query persona patterns from Neo4j:', error);
      return null;
    } finally {
      await session.close();
    }
  }

  /**
   * Search for similar messages by context
   */
  async searchSimilarMessages(params: {
    userId: string;
    personaName: string;
    query: string;
    limit?: number;
  }): Promise<string[]> {
    const session = this.getSession();
    if (!session) return [];

    const { userId, personaName, query, limit = 5 } = params;

    try {
      // Simple text search (case-insensitive)
      const result = await session.run(
        `
        MATCH (p:Persona {name: $personaName, userId: $userId})-[:SENT_MESSAGE]->(m:Message)
        WHERE toLower(m.text) CONTAINS toLower($query)
        RETURN m.text as text
        ORDER BY m.timestamp DESC
        LIMIT $limit
        `,
        { userId, personaName, query, limit }
      );

      return result.records.map(record => record.get('text'));
    } catch (error) {
      console.error('❌ Failed to search similar messages in Neo4j:', error);
      return [];
    } finally {
      await session.close();
    }
  }

  /**
   * Get all personas for a user
   */
  async getUserPersonas(userId: string): Promise<string[]> {
    const session = this.getSession();
    if (!session) return [];

    try {
      const result = await session.run(
        `
        MATCH (u:User {id: $userId})-[:CHATS_WITH]->(p:Persona)
        RETURN p.name as personaName
        ORDER BY p.lastUpdated DESC
        `,
        { userId }
      );

      return result.records.map(record => record.get('personaName'));
    } catch (error) {
      console.error('❌ Failed to get user personas from Neo4j:', error);
      return [];
    } finally {
      await session.close();
    }
  }

  /**
   * Delete a persona
   */
  async deletePersona(params: {
    userId: string;
    personaName: string;
  }): Promise<boolean> {
    const session = this.getSession();
    if (!session) return false;

    const { userId, personaName } = params;

    try {
      await session.run(
        `
        MATCH (p:Persona {name: $personaName, userId: $userId})
        OPTIONAL MATCH (p)-[r]->(n)
        DELETE r, n, p
        `,
        { userId, personaName }
      );

      console.log(`✅ Deleted persona "${personaName}" for user "${userId}"`);
      return true;
    } catch (error) {
      console.error('❌ Failed to delete persona from Neo4j:', error);
      return false;
    } finally {
      await session.close();
    }
  }

  /**
   * Execute raw Cypher query
   */
  async executeCypherQuery(query: string, params: any = {}): Promise<any[]> {
    const session = this.getSession();
    if (!session) return [];

    try {
      const result = await session.run(query, params);
      return result.records.map(record => record.toObject());
    } catch (error) {
      console.error('❌ Failed to execute Cypher query:', error);
      return [];
    } finally {
      await session.close();
    }
  }
}

// Export singleton instance
export const neo4jService = new Neo4jService();
