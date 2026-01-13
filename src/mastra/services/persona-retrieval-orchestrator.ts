import { Memory } from '@mastra/memory';
import { Agent } from '@mastra/core/agent';

/**
 * Persona Retrieval Orchestrator
 * Implements 3-tier memory architecture:
 * - L1: Mastra Working Memory (hot cache)
 * - L2: Graph DB (Neo4j - structured relationships)
 * - L3: Vector DB (Qdrant - semantic search)
 */
export class PersonaRetrievalOrchestrator {
  private graphDB: any; // Neo4j driver instance
  private vectorDB: any; // Qdrant client instance
  public mastraMemory: Memory | null = null;
  public agent: Agent | null = null;

  constructor() {
    // Initialize connections will be done lazily
    this.initializeGraphDB();
    this.initializeVectorDB();
  }

  /**
   * Initialize Neo4j Graph DB connection
   */
  private initializeGraphDB() {
    const neo4jUri = process.env.NEO4J_URI || 'bolt://localhost:7687';
    const neo4jUser = process.env.NEO4J_USER || 'neo4j';
    const neo4jPassword = process.env.NEO4J_PASSWORD;

    if (neo4jPassword) {
      try {
        // Dynamic import to avoid requiring neo4j-driver if not installed
        const neo4j = require('neo4j-driver');
        this.graphDB = neo4j.driver(neo4jUri, neo4j.auth.basic(neo4jUser, neo4jPassword));
        console.log('✅ Neo4j Graph DB (L2) initialized');
      } catch (error) {
        console.warn('⚠️ Neo4j driver not available. Graph DB (L2) disabled.');
      }
    } else {
      console.warn('⚠️ NEO4J_PASSWORD not set. Graph DB (L2) disabled.');
    }
  }

  /**
   * Initialize Qdrant Vector DB connection
   */
  private initializeVectorDB() {
    const qdrantUrl = process.env.QDRANT_URL || 'http://localhost:6333';
    const qdrantApiKey = process.env.QDRANT_API_KEY;

    try {
      // Dynamic import to avoid requiring @qdrant/js-client-rest if not installed
      const { QdrantClient } = require('@qdrant/js-client-rest');
      this.vectorDB = new QdrantClient({
        url: qdrantUrl,
        ...(qdrantApiKey && { apiKey: qdrantApiKey }),
      });
      console.log('✅ Qdrant Vector DB (L3) initialized');
    } catch (error) {
      console.warn('⚠️ Qdrant client not available. Vector DB (L3) disabled.');
    }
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
   */
  async retrieveContext(params: {
    userQuery: string;
    userId: string;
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
    const { userQuery, userId, threadId, useCache = true } = params;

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

    // L2: Query Graph DB for structured relationships
    if (this.graphDB) {
      try {
        const l2Result = await this.queryGraphDB({
          query: userQuery,
          userId,
          queryType: 'natural',
        });

        if (l2Result && l2Result.results.length > 0) {
          // Update L1 cache for future queries (write-through)
          if (this.mastraMemory && this.agent) {
            await this.updateL1Cache(userId, threadId, l2Result.summary);
          }

          const latency = Date.now() - startTime;
          return {
            context: l2Result.summary,
            source: 'L2_graph',
            latency_ms: latency,
            confidence: 0.85,
            cacheHit: false,
          };
        }
      } catch (error) {
        console.warn('L2 Graph DB query failed:', error);
      }
    }

    // L3: Fall back to Vector DB semantic search
    if (this.vectorDB) {
      try {
        const l3Result = await this.queryVectorDB({
          query: userQuery,
          userId,
          topK: 5,
          threshold: 0.7,
        });

        if (l3Result && l3Result.results.length > 0) {
          // Update L1 cache and optionally extract facts for Graph DB
          if (this.mastraMemory && this.agent) {
            await this.updateL1Cache(userId, threadId, l3Result.summary);
          }

          // Optionally: Extract facts from vectors and add to Graph DB
          // await this.extractFactsToGraphDB(userId, l3Result.results);

          const latency = Date.now() - startTime;
          return {
            context: l3Result.summary,
            source: 'L3_vector',
            latency_ms: latency,
            confidence: 0.75,
            cacheHit: false,
          };
        }
      } catch (error) {
        console.warn('L3 Vector DB query failed:', error);
      }
    }

    // No results from any tier
    const latency = Date.now() - startTime;
    return {
      context: 'No relevant persona context found in memory system.',
      source: 'L1_cache', // Default
      latency_ms: latency,
      confidence: 0.0,
      cacheHit: false,
    };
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
   * L2: Query Graph DB
   */
  async queryGraphDB(params: {
    query: string;
    userId: string;
    queryType: 'cypher' | 'natural';
  }): Promise<{
    results: any[];
    entities: string[];
    relationships: string[];
    summary: string;
    latency_ms: number;
  } | null> {
    if (!this.graphDB) return null;

    const startTime = Date.now();
    const { query, userId, queryType } = params;

    try {
      const session = this.graphDB.session();

      let cypherQuery: string;

      if (queryType === 'natural') {
        // Convert natural language to Cypher (simplified - in production, use LLM)
        cypherQuery = this.naturalToCypher(query, userId);
      } else {
        cypherQuery = query;
      }

      const result = await session.run(cypherQuery);
      const records = result.records;

      const entities: string[] = [];
      const relationships: string[] = [];

      records.forEach((record: any) => {
        record.keys.forEach((key: string) => {
          const value = record.get(key);
          if (value && typeof value === 'object') {
            if (value.labels) {
              // Node
              entities.push(value.properties?.name || value.properties?.id || key);
            } else if (value.type) {
              // Relationship
              relationships.push(value.type);
            }
          }
        });
      });

      await session.close();

      const summary = this.summarizeGraphResults(records, entities, relationships);
      const latency = Date.now() - startTime;

      return {
        results: records.map((r: any) => r.toObject()),
        entities: [...new Set(entities)],
        relationships: [...new Set(relationships)],
        summary,
        latency_ms: latency,
      };
    } catch (error) {
      console.error('Graph DB query error:', error);
      return null;
    }
  }

  /**
   * L3: Query Vector DB
   */
  async queryVectorDB(params: {
    query: string;
    userId: string;
    topK?: number;
    threshold?: number;
  }): Promise<{
    results: Array<{
      text: string;
      similarity: number;
      timestamp: string;
      threadId?: string;
    }>;
    summary: string;
    latency_ms: number;
  } | null> {
    if (!this.vectorDB) return null;

    const startTime = Date.now();
    const { query, userId, topK = 5, threshold = 0.7 } = params;

    try {
      // Generate embedding for query (simplified - in production, use proper embedder)
      // For now, we'll use a placeholder - you'd integrate with your embedder here
      const collectionName = `persona_${userId}`;

      // Check if collection exists
      const collections = await this.vectorDB.getCollections();
      const collectionExists = collections.collections.some(
        (c: any) => c.name === collectionName
      );

      if (!collectionExists) {
        return null;
      }

      // In production, generate embedding here
      // const embedding = await this.generateEmbedding(query);
      
      // Placeholder: search would use actual embeddings
      // const searchResult = await this.vectorDB.search(collectionName, {
      //   vector: embedding,
      //   limit: topK,
      //   score_threshold: threshold,
      // });

      // For now, return placeholder structure
      const latency = Date.now() - startTime;

      return {
        results: [],
        summary: 'Vector DB search results (implementation pending proper embedder integration)',
        latency_ms: latency,
      };
    } catch (error) {
      console.error('Vector DB query error:', error);
      return null;
    }
  }

  /**
   * Convert natural language query to Cypher (simplified)
   * In production, use an LLM to generate Cypher queries
   */
  private naturalToCypher(query: string, userId: string): string {
    const lowerQuery = query.toLowerCase();

    // Simple pattern matching - in production, use LLM
    if (lowerQuery.includes('preference') || lowerQuery.includes('like')) {
      return `
        MATCH (u:User {id: $userId})-[:HAS_PREFERENCE]->(p:Preference)
        RETURN p.name as preference, p.value as value
      `;
    }

    if (lowerQuery.includes('relationship') || lowerQuery.includes('interact')) {
      return `
        MATCH (u:User {id: $userId})-[r]->(other)
        RETURN type(r) as relationship, other.name as entity
      `;
    }

    // Default: get all persona facts
    return `
      MATCH (u:User {id: $userId})-[r]->(entity)
      RETURN u, r, entity
      LIMIT 20
    `;
  }

  /**
   * Summarize Graph DB results into readable text
   */
  private summarizeGraphResults(
    records: any[],
    entities: string[],
    relationships: string[]
  ): string {
    if (records.length === 0) {
      return 'No graph relationships found.';
    }

    const summary = [
      `Found ${records.length} relationship(s) in knowledge graph.`,
      entities.length > 0 && `Entities: ${entities.slice(0, 5).join(', ')}${entities.length > 5 ? '...' : ''}`,
      relationships.length > 0 && `Relationships: ${relationships.slice(0, 5).join(', ')}${relationships.length > 5 ? '...' : ''}`,
    ]
      .filter(Boolean)
      .join('\n');

    return summary;
  }
}

