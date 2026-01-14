import { Memory } from '@mastra/memory';
import { Agent } from '@mastra/core/agent';
import { neo4jService } from './neo4j.service';
import { mongoVectorService } from './mongodb-vector.service';

/**
 * Persona Retrieval Orchestrator
 * Implements 3-tier memory architecture:
 * - L1: Mastra Working Memory (hot cache)
 * - L2: Neo4j Graph DB (persona patterns and relationships)
 * - L3: MongoDB Vector DB (semantic search over all chats)
 */
export class PersonaRetrievalOrchestrator {
  public mastraMemory: Memory | null = null;
  public agent: Agent | null = null;

  constructor() {
    // Services are initialized as singletons
    console.log('✅ PersonaRetrievalOrchestrator initialized with Neo4j (L2) and MongoDB Vector (L3)');
  }

  /**
   * Set the Mastra memory instance (L1 cache)
   */
  setMastraMemory(memory: Memory) {
    this.mastraMemory = memory;
  }

  /**
   * Set the agent instance (for accessing memory)
   */
  setAgent(agent: Agent) {
    this.agent = agent;
  }

  /**
   * Main retrieval method - implements 3-tier waterfall
   * Updated to use Neo4j for persona patterns and MongoDB Vector for semantic search
   */
  async retrieveContext(params: {
    userQuery: string;
    userId: string;
    personaName?: string; // Optional: specify which persona to query
    threadId?: string;
    useCache?: boolean;
  }): Promise<{
    context: string;
    source: 'L1_cache' | 'L2_graph' | 'L3_vector' | 'multi_tier';
    latency_ms: number;
    confidence: number;
    cacheHit: boolean;
  }> {
    const startTime = Date.now();
    const { userQuery, userId, personaName, threadId, useCache = true } = params;

    // L1: Check Mastra Working Memory (fastest)
    if (useCache && this.mastraMemory && this.agent) {
      try {
        const l1Result = await this.queryL1Cache(userQuery, userId, threadId);
        
        if (l1Result && l1Result.confidence > 0.8) {
          const latency = Date.now() - startTime;
          return {
            context: l1Result.context,
            source: 'L1_cache',
            latency_ms: latency,
            confidence: l1Result.confidence,
            cacheHit: true,
          };
        }
      } catch (error) {
        console.warn('L1 cache query failed:', error);
      }
    }

    // L2: Query Neo4j for persona patterns (if personaName provided)
    if (personaName) {
      try {
        const patterns = await neo4jService.queryPersonaPatterns({ userId, personaName });
        
        if (patterns) {
          // Build context from patterns
          const context = this.buildPersonaContext(patterns, userQuery);
          
          // Update L1 cache for future queries
          if (this.mastraMemory && this.agent) {
            await this.updateL1Cache(userId, threadId, context);
          }

          const latency = Date.now() - startTime;
          return {
            context,
            source: 'L2_graph',
            latency_ms: latency,
            confidence: 0.85,
            cacheHit: false,
          };
        }

        // Try searching for similar messages in Neo4j
        const similarMessages = await neo4jService.searchSimilarMessages({
          userId,
          personaName,
          query: userQuery,
          limit: 5,
        });

        if (similarMessages.length > 0) {
          const context = `Similar messages from ${personaName}:\n${similarMessages.join('\n')}`;
          
          const latency = Date.now() - startTime;
          return {
            context,
            source: 'L2_graph',
            latency_ms: latency,
            confidence: 0.80,
            cacheHit: false,
          };
        }
      } catch (error) {
        console.warn('L2 Neo4j query failed:', error);
      }
    }

    // L3: Fall back to MongoDB Vector DB semantic search
    try {
      const searchResults = await mongoVectorService.searchSimilarMessages({
        userId,
        personaName,
        query: userQuery,
        limit: 5,
        threshold: 0.7,
      });

      if (searchResults.length > 0) {
        const context = searchResults
          .map((r, i) => `${i + 1}. [${r.sender}]: ${r.text} (similarity: ${r.similarity.toFixed(2)})`)
          .join('\n\n');

        // Update L1 cache
        if (this.mastraMemory && this.agent) {
          await this.updateL1Cache(userId, threadId, context);
        }

        const latency = Date.now() - startTime;
        return {
          context,
          source: 'L3_vector',
          latency_ms: latency,
          confidence: 0.75,
          cacheHit: false,
        };
      }
    } catch (error) {
      console.warn('L3 MongoDB Vector query failed:', error);
    }

    // No results from any tier
    const latency = Date.now() - startTime;
    return {
      context: personaName 
        ? `No persona data found for "${personaName}". Please upload a chat to create this persona.`
        : 'No relevant persona context found in memory system.',
      source: 'L1_cache', // Default
      latency_ms: latency,
      confidence: 0.0,
      cacheHit: false,
    };
  }

  /**
   * Build persona context from patterns
   */
  private buildPersonaContext(patterns: {
    communicationStyle: string;
    commonPhrases: string[];
    responsePatterns: string[];
    emojiUsage: string[];
    sampleMessages: string[];
  }, query: string): string {
    const parts = [
      `Communication Style: ${patterns.communicationStyle}`,
      patterns.commonPhrases.length > 0 && `Common Phrases: ${patterns.commonPhrases.slice(0, 5).join(', ')}`,
      patterns.responsePatterns.length > 0 && `Response Patterns: ${patterns.responsePatterns.slice(0, 3).join(', ')}`,
      patterns.emojiUsage.length > 0 && `Emoji Usage: ${patterns.emojiUsage.slice(0, 10).join(' ')}`,
      patterns.sampleMessages.length > 0 && `Sample Messages:\n${patterns.sampleMessages.slice(0, 3).join('\n')}`,
    ].filter(Boolean);

    return parts.join('\n\n');
  }

  /**
   * L1: Query Mastra Working Memory
   */
  private async queryL1Cache(
    query: string,
    userId: string,
    threadId?: string
  ): Promise<{ context: string; confidence: number } | null> {
    if (!this.mastraMemory || !this.agent) return null;

    try {
      // Query working memory via semantic recall
      const memoryQuery = await this.mastraMemory.query({
        threadId: threadId || `default-${userId}`,
        selectBy: {
          vectorSearchString: query,
          last: 5,
        },
        threadConfig: {
          semanticRecall: {
            topK: 3,
            messageRange: 1,
            scope: 'resource',
          },
        },
      });

      if (memoryQuery.messages && memoryQuery.messages.length > 0) {
        // Extract relevant context from working memory
        const context = memoryQuery.messages
          .map((msg: any) => {
            if (msg.role === 'user') return `User: ${msg.content}`;
            if (msg.role === 'assistant') return `Assistant: ${msg.content}`;
            return null;
          })
          .filter(Boolean)
          .join('\n');

        return {
          context,
          confidence: 0.9, // High confidence for working memory hits
        };
      }
    } catch (error) {
      console.error('L1 cache query error:', error);
    }

    return null;
  }

  /**
   * Update L1 cache with new information (write-through)
   */
  private async updateL1Cache(
    userId: string,
    threadId: string | undefined,
    summary: string
  ): Promise<void> {
    // This would update working memory template
    // Implementation depends on Mastra's working memory update API
    // For now, this is a placeholder - working memory updates happen automatically
    // through the agent's conversation flow
  }

  /**
   * L2: Query Neo4j Graph DB for persona patterns
   */
  async queryGraphDB(params: {
    query: string;
    userId: string;
    personaName?: string;
    queryType: 'cypher' | 'natural';
  }): Promise<{
    results: any[];
    entities: string[];
    relationships: string[];
    latency_ms: number;
  } | null> {
    const startTime = Date.now();
    const { query, userId, personaName, queryType } = params;

    try {
      if (queryType === 'natural' && personaName) {
        // Use Neo4j service to query patterns
        const patterns = await neo4jService.queryPersonaPatterns({ userId, personaName });
        const latency = Date.now() - startTime;

        if (patterns) {
          return {
            results: [patterns],
            entities: [personaName],
            relationships: ['USES_PHRASE', 'HAS_PATTERN', 'SENT_MESSAGE'],
            latency_ms: latency,
          };
        }
      } else if (queryType === 'cypher') {
        // Execute raw Cypher query
        const results = await neo4jService.executeCypherQuery(query, { userId });
        const latency = Date.now() - startTime;

        return {
          results,
          entities: [],
          relationships: [],
          latency_ms: latency,
        };
      }

      return null;
    } catch (error) {
      console.error('Neo4j query error:', error);
      return null;
    }
  }

  /**
   * L3: Query MongoDB Vector DB for semantic search
   */
  async queryVectorDB(params: {
    query: string;
    userId: string;
    personaName?: string;
    topK?: number;
    threshold?: number;
  }): Promise<{
    results: Array<{
      text: string;
      similarity: number;
      timestamp: string;
      threadId?: string;
    }>;
    latency_ms: number;
  } | null> {
    const startTime = Date.now();
    const { query, userId, personaName, topK = 5, threshold = 0.7 } = params;

    try {
      const searchResults = await mongoVectorService.searchSimilarMessages({
        userId,
        personaName,
        query,
        limit: topK,
        threshold,
      });

      const latency = Date.now() - startTime;

      return {
        results: searchResults.map(r => ({
          text: r.text,
          similarity: r.similarity,
          timestamp: r.timestamp,
        })),
        latency_ms: latency,
      };
    } catch (error) {
      console.error('MongoDB Vector query error:', error);
      return null;
    }
  }
}

// Export singleton instance
export const personaOrchestrator = new PersonaRetrievalOrchestrator();