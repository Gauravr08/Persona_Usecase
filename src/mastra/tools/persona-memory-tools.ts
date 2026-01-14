import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { personaOrchestrator } from '../agents/persona-agent';

/**
 * L1/L2/L3 Retrieval Orchestrator Tool
 * This is the main tool that intelligently routes queries across memory tiers
 */
export const retrievePersonaContextTool = createTool({
  id: 'retrievePersonaContext',
  description: `
    Orchestrates retrieval across 3-tier memory system:
    - L1 (Mastra Working Memory): Fast hot cache for recent/frequent facts
    - L2 (Neo4j Graph DB): Persona patterns, communication style, common phrases
    - L3 (MongoDB Vector DB): Semantic search over conversation history
    
    Use this tool when you need to retrieve persona information for impersonation.
    It automatically:
    1. Checks L1 cache first (fastest, ~5ms)
    2. Falls back to L2 Neo4j for persona patterns (structured data, ~50ms)
    3. Falls back to L3 MongoDB for semantic search (embeddings, ~100ms)
    4. Updates L1 cache on cache misses for future queries
    
    Always prefer this tool over direct L2/L3 queries unless you need specific functionality.
  `,
  inputSchema: z.object({
    query: z.string().describe('The query or question about the persona'),
    userId: z.string().describe('The user/resource ID to query persona for'),
    personaName: z.string().optional().describe('Name of the persona to impersonate (if uploaded)'),
    threadId: z.string().optional().describe('Optional thread ID for thread-scoped queries'),
    useCache: z.boolean().optional().default(true).describe('Whether to use L1 cache (default: true)'),
  }),
  outputSchema: z.object({
    context: z.string().describe('Retrieved context from memory tiers'),
    source: z.enum(['L1_cache', 'L2_graph', 'L3_vector', 'multi_tier']).describe('Which memory tier(s) provided the context'),
    latency_ms: z.number().describe('Approximate latency in milliseconds'),
    confidence: z.number().min(0).max(1).describe('Confidence score of the retrieved context'),
    cacheHit: z.boolean().describe('Whether L1 cache was hit'),
  }),
  execute: async ({ context }) => {
    const { query, userId, personaName, threadId, useCache } = context;
    
    // Orchestrator is already initialized in persona-agent.ts with memory and agent
    // No need to get agent from mastra - orchestrator is ready to use
    
    const result = await personaOrchestrator.retrieveContext({
      userQuery: query,
      userId,
      personaName,
      threadId,
      useCache,
    });
    
    return {
      context: result.context,
      source: result.source,
      latency_ms: result.latency_ms,
      confidence: result.confidence,
      cacheHit: result.cacheHit,
    };
  },
});

/**
 * L2: Graph DB Query Tool
 * For structured relationship queries and entity connections
 */
export const queryGraphDBTool = createTool({
  id: 'queryGraphDB',
  description: `
    Query the Graph Database (L2) for structured relationships and entity connections.
    Best for:
    - Relationship queries: "Who does the user interact with?"
    - Entity connections: "What are the user's preferences?"
    - Multi-hop reasoning: "Find all people connected to the user's projects"
    - Pattern queries: "What are the user's communication patterns?"
    
    Use this when you need structured, relationship-based information.
  `,
  inputSchema: z.object({
    query: z.string().describe('Cypher query or natural language query about relationships'),
    userId: z.string().describe('The user/resource ID'),
    queryType: z.enum(['cypher', 'natural']).default('natural').describe('Type of query: cypher (raw Cypher) or natural (will be converted)'),
  }),
  outputSchema: z.object({
    results: z.array(z.any()).describe('Graph query results'),
    entities: z.array(z.string()).describe('Related entities found'),
    relationships: z.array(z.string()).describe('Relationships discovered'),
    latency_ms: z.number().describe('Query latency in milliseconds'),
  }),
  execute: async ({ context }) => {
    const { query, userId, queryType } = context;
    
    const result = await personaOrchestrator.queryGraphDB({
      query,
      userId,
      queryType,
    });
    
    if (!result) {
      return {
        results: [],
        entities: [],
        relationships: [],
        latency_ms: 0,
      };
    }
    
    return {
      results: result.results,
      entities: result.entities,
      relationships: result.relationships,
      latency_ms: result.latency_ms,
    };
  },
});

/**
 * L3: Vector DB Query Tool
 * For semantic search over conversation history
 */
export const queryVectorDBTool = createTool({
  id: 'queryVectorDB',
  description: `
    Query the MongoDB Vector Database (L3) for semantic similarity search over conversation history.
    Best for:
    - Semantic search: "Find conversations about heartbreak"
    - Similarity queries: "What did we talk about that's similar to X?"
    - Exploratory queries: "What topics haven't we discussed recently?"
    - Cold start: New persona with no Graph DB structure yet
    
    Use this when you need to find semantically similar past conversations or messages using MongoDB Vector Search.
  `,
  inputSchema: z.object({
    query: z.string().describe('Semantic search query'),
    userId: z.string().describe('The user/resource ID'),
    topK: z.number().optional().default(5).describe('Number of similar results to return'),
    threshold: z.number().optional().default(0.7).describe('Similarity threshold (0-1)'),
  }),
  outputSchema: z.object({
    results: z.array(z.object({
      text: z.string(),
      similarity: z.number(),
      timestamp: z.string(),
      threadId: z.string().optional(),
    })).describe('Semantically similar messages/conversations'),
    latency_ms: z.number().describe('Query latency in milliseconds'),
  }),
  execute: async ({ context }) => {
    const { query, userId, topK, threshold } = context;
    
    const result = await personaOrchestrator.queryVectorDB({
      query,
      userId,
      topK,
      threshold,
    });
    
    if (!result) {
      return {
        results: [],
        latency_ms: 0,
      };
    }
    
    return {
      results: result.results,
      latency_ms: result.latency_ms,
    };
  },
});

