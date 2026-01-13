/**
 * Persona Agent Example
 * 
 * Demonstrates the 3-tier memory architecture:
 * - L1: Mastra Working Memory (hot cache)
 * - L2: Graph DB (Neo4j - structured relationships)
 * - L3: Vector DB (Qdrant - semantic search)
 * 
 * Usage:
 * 1. Set environment variables:
 *    - OPENROUTER_API_KEY (required for Grok 4.1)
 *    - OPENAI_API_KEY (optional, for embeddings)
 *    - NEO4J_URI, NEO4J_USER, NEO4J_PASSWORD (optional, for L2)
 *    - QDRANT_URL, QDRANT_API_KEY (optional, for L3)
 * 
 * 2. Run: yarn tsx src/mastra/examples/persona-agent-example.ts
 */

import 'dotenv/config';
import { mastra } from '../index';

async function main() {
  console.log('🚀 Persona Agent - 3-Tier Memory Architecture Demo\n');

  const agent = mastra.getAgent('personaAgent');
  const userId = 'user-123';
  const threadId = 'thread-456';

  // Example 1: Basic persona interaction
  console.log('📝 Example 1: Basic Persona Interaction');
  console.log('─────────────────────────────────────\n');

  const response1 = await agent.generate(
    "Hi! My name is John. I'm a software engineer who loves pizza and hiking.",
    {
      memory: {
        thread: threadId,
        resource: userId,
      },
    }
  );

  console.log('User: Hi! My name is John. I\'m a software engineer who loves pizza and hiking.');
  console.log(`Agent: ${response1.text}\n`);

  // Example 2: Query persona context (uses L1 cache)
  console.log('📝 Example 2: Query Persona Context (L1 Cache)');
  console.log('─────────────────────────────────────\n');

  const response2 = await agent.generate(
    "What do you know about me?",
    {
      memory: {
        thread: threadId,
        resource: userId,
      },
    }
  );

  console.log('User: What do you know about me?');
  console.log(`Agent: ${response2.text}\n`);

  // Example 3: Use retrieval tool explicitly
  console.log('📝 Example 3: Explicit Memory Retrieval');
  console.log('─────────────────────────────────────\n');

  const response3 = await agent.generate(
    "Use retrievePersonaContext to find information about my preferences",
    {
      memory: {
        thread: threadId,
        resource: userId,
      },
    }
  );

  console.log('User: Use retrievePersonaContext to find information about my preferences');
  console.log(`Agent: ${response3.text}\n`);

  // Example 4: Relationship query (would use L2 Graph DB if configured)
  console.log('📝 Example 4: Relationship Query (L2 Graph DB)');
  console.log('─────────────────────────────────────\n');

  const response4 = await agent.generate(
    "What are my relationships and preferences?",
    {
      memory: {
        thread: threadId,
        resource: userId,
      },
    }
  );

  console.log('User: What are my relationships and preferences?');
  console.log(`Agent: ${response4.text}\n`);

  // Example 5: Semantic search (would use L3 Vector DB if configured)
  console.log('📝 Example 5: Semantic Search (L3 Vector DB)');
  console.log('─────────────────────────────────────\n');

  const response5 = await agent.generate(
    "Find conversations where I talked about my hobbies",
    {
      memory: {
        thread: threadId,
        resource: userId,
      },
    }
  );

  console.log('User: Find conversations where I talked about my hobbies');
  console.log(`Agent: ${response5.text}\n`);

  console.log('✅ Demo complete!');
  console.log('\n💡 Tips:');
  console.log('  - L1 (Working Memory): Fastest, stores hot facts');
  console.log('  - L2 (Graph DB): Structured relationships, requires Neo4j');
  console.log('  - L3 (Vector DB): Semantic search, requires Qdrant');
  console.log('  - The orchestrator automatically routes queries to the right tier');
}

main().catch(console.error);

