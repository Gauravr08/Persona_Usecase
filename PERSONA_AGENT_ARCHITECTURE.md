# Persona Agent - 3-Tier Memory Architecture

## Overview

The Persona Agent implements a sophisticated 3-tier memory architecture optimized for persona management and retrieval:

```
Agent Request
    ↓
L1: Mastra Working Memory (Hot Cache) ~5ms
    ↓ (cache miss)
L2: Graph DB (Neo4j) - Structured Relationships ~50ms
    ↓ (need similarity search)
L3: Vector DB (Qdrant) - Semantic Search ~100ms
```

## Architecture Components

### L1: Mastra Working Memory (Hot Cache)

**Purpose**: Fast access to recent conversation context and frequently accessed persona facts

**Characteristics**:
- **Latency**: ~5ms
- **Storage**: In-memory via Mastra's working memory
- **Scope**: Resource-scoped (persists across all threads for the same user)
- **TTL**: Session-based (typically 30 minutes)
- **Best For**:
  - Recent conversation context
  - Hot facts (name, preferences, current goals)
  - Session state
  - Frequently accessed information

**Configuration**:
```typescript
workingMemory: {
  enabled: true,
  scope: 'resource', // Persist across threads
  template: `# Persona Working Memory (L1 Cache)
## Hot Facts (Frequently Accessed)
- Name:
- Location:
- Preferences:
...
`
}
```

### L2: Graph Database (Neo4j)

**Purpose**: Structured relationships, entity connections, and multi-hop reasoning

**Characteristics**:
- **Latency**: ~50ms
- **Storage**: Neo4j graph database
- **Data Model**: Nodes (entities) and Relationships (connections)
- **Best For**:
  - Relationship queries: "Who does the user interact with?"
  - Entity connections: "What are the user's preferences?"
  - Multi-hop reasoning: "Find all people connected to the user's projects"
  - Pattern queries: "What are the user's communication patterns?"

**Setup**:
```bash
# Environment variables
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-password
```

**Example Cypher Queries**:
```cypher
// Get user preferences
MATCH (u:User {id: $userId})-[:HAS_PREFERENCE]->(p:Preference)
RETURN p.name, p.value

// Get relationships
MATCH (u:User {id: $userId})-[r]->(other)
RETURN type(r), other.name
```

### L3: Vector Database (Qdrant)

**Purpose**: Semantic search over historical conversations and raw message embeddings

**Characteristics**:
- **Latency**: ~100ms
- **Storage**: Qdrant vector database
- **Embeddings**: OpenAI text-embedding-3-small (or similar)
- **Best For**:
  - Semantic search: "Find conversations about heartbreak"
  - Similarity queries: "What did we talk about that's similar to X?"
  - Exploratory queries: "What topics haven't we discussed recently?"
  - Cold start: New persona with no Graph DB structure yet

**Setup**:
```bash
# Environment variables
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=your-api-key  # Optional
OPENAI_API_KEY=your-key  # For embeddings
```

## Retrieval Flow

The `PersonaRetrievalOrchestrator` implements a smart waterfall strategy:

1. **L1 Check**: Query Mastra working memory first (fastest)
   - If confidence > 0.8 → Return immediately
   - If miss → Continue to L2

2. **L2 Query**: Query Graph DB for structured relationships
   - If results found → Update L1 cache (write-through) → Return
   - If miss → Continue to L3

3. **L3 Query**: Query Vector DB for semantic similarity
   - If results found → Update L1 cache → Optionally extract facts to Graph DB → Return
   - If miss → Return empty context

## Usage Examples

### Basic Persona Interaction

```typescript
const agent = mastra.getAgent('PersonaAgent');

const response = await agent.generate(
  "Hi! My name is John. I'm a software engineer who loves pizza.",
  {
    memory: {
      thread: 'thread-123',
      resource: 'user-456',
    },
  }
);
```

### Explicit Memory Retrieval

```typescript
const response = await agent.generate(
  "Use retrievePersonaContext to find information about my preferences",
  {
    memory: {
      thread: 'thread-123',
      resource: 'user-456',
    },
  }
);
```

### Graph DB Query

```typescript
const response = await agent.generate(
  "What are my relationships and preferences?",
  {
    memory: {
      thread: 'thread-123',
      resource: 'user-456',
    },
  }
);
```

## Tools Available

### 1. `retrievePersonaContext`

Main orchestrator tool that intelligently routes queries across all tiers.

**Input**:
- `query`: The query or question about the persona
- `userId`: The user/resource ID
- `threadId`: Optional thread ID
- `useCache`: Whether to use L1 cache (default: true)

**Output**:
- `context`: Retrieved context
- `source`: Which tier(s) provided the context
- `latency_ms`: Query latency
- `confidence`: Confidence score (0-1)
- `cacheHit`: Whether L1 cache was hit

### 2. `queryGraphDB`

Direct Graph DB query tool for structured relationships.

**Input**:
- `query`: Cypher query or natural language query
- `userId`: The user/resource ID
- `queryType`: 'cypher' or 'natural' (default: 'natural')

**Output**:
- `results`: Graph query results
- `entities`: Related entities found
- `relationships`: Relationships discovered
- `latency_ms`: Query latency

### 3. `queryVectorDB`

Direct Vector DB query tool for semantic search.

**Input**:
- `query`: Semantic search query
- `userId`: The user/resource ID
- `topK`: Number of results (default: 5)
- `threshold`: Similarity threshold (default: 0.7)

**Output**:
- `results`: Semantically similar messages/conversations
- `latency_ms`: Query latency

## Configuration

### Required Environment Variables

```bash
# OpenRouter (for Grok 4.1)
OPENROUTER_API_KEY=sk-or-v1-...
OPENROUTER_BASE_URL=https://openrouter.ai/api/v1  # Optional

# OpenAI (for embeddings - optional but recommended)
OPENAI_API_KEY=sk-...

# Neo4j (for L2 Graph DB - optional)
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-password

# Qdrant (for L3 Vector DB - optional)
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=your-api-key  # Optional
```

### Optional Dependencies

```bash
# For Graph DB (L2)
yarn add neo4j-driver

# For Vector DB (L3)
yarn add @qdrant/js-client-rest
```

## Cache Strategy

### Write-Through Cache

When L2 or L3 returns results, the orchestrator automatically:
1. Updates L1 cache (working memory) with retrieved information
2. Ensures future queries for the same information hit L1 cache

### Cache Invalidation

- **TTL-based**: Working memory has session-based TTL (typically 30 minutes)
- **Manual**: Can be cleared by updating working memory template
- **Eventual Consistency**: L1 cache may lag 30s-1min behind L2/L3 (acceptable for persona use case)

## Performance Characteristics

| Tier | Latency | Use Case | Data Type |
|------|---------|----------|-----------|
| L1 (Working Memory) | ~5ms | Recent context, hot facts | In-memory structured data |
| L2 (Graph DB) | ~50ms | Relationship queries, multi-hop reasoning | Structured entities/relations |
| L3 (Vector DB) | ~100ms | Semantic search, similar conversations | Raw embeddings |

## Best Practices

1. **Always use `retrievePersonaContext` first** - It intelligently routes to the right tier
2. **Update working memory** when learning new frequently-accessed facts
3. **Use Graph DB** for relationship queries ("Who does the user interact with?")
4. **Use Vector DB** for semantic similarity ("Find conversations about X")
5. **Combine context** from multiple tiers when needed for comprehensive responses

## Troubleshooting

### L1 Cache Not Working

- Ensure `workingMemory.enabled: true` in agent configuration
- Check that `thread` and `resource` are provided in memory options
- Verify Mastra storage is properly configured

### L2 Graph DB Not Working

- Verify Neo4j is running and accessible
- Check environment variables (NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD)
- Ensure `neo4j-driver` package is installed

### L3 Vector DB Not Working

- Verify Qdrant is running and accessible
- Check environment variables (QDRANT_URL, QDRANT_API_KEY)
- Ensure `@qdrant/js-client-rest` package is installed
- Verify OpenAI API key is set for embeddings

## Next Steps

1. **Set up Neo4j** for L2 Graph DB (optional but recommended)
2. **Set up Qdrant** for L3 Vector DB (optional but recommended)
3. **Configure embeddings** using OpenAI or alternative provider
4. **Test the agent** using the example file: `src/mastra/examples/persona-agent-example.ts`

## Example Run

```bash
# Set environment variables
export OPENROUTER_API_KEY=sk-or-v1-...
export OPENAI_API_KEY=sk-...  # Optional

# Run example
yarn tsx src/mastra/examples/persona-agent-example.ts
```

Expected output:
```
🚀 Persona Agent - 3-Tier Memory Architecture Demo

📝 Example 1: Basic Persona Interaction
─────────────────────────────────────
User: Hi! My name is John...
Agent: [Response with persona context]

✅ Demo complete!
```

