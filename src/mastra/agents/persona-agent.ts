import { Agent } from '@mastra/core/agent';
import { Memory } from '@mastra/memory';
import { libSQLStore, libSQLVector } from '../memoryStore';
import { config } from 'dotenv';
import { 
  queryGraphDBTool,
  queryVectorDBTool,
  retrievePersonaContextTool
} from '../tools/persona-memory-tools';
import { PersonaRetrievalOrchestrator } from '../services/persona-retrieval-orchestrator';

config();

// Model configuration
// Using Gemini 2.0 Flash (works with OpenRouter's standard API)
// For Grok models, OpenRouter's Responses API has compatibility issues with Mastra
const llm = 'google/gemini-3-pro-preview';

const getInstructions = () => `
You are a Persona Agent with advanced memory capabilities. You maintain persistent knowledge about users across conversations using a sophisticated 3-tier memory system:

**Memory Architecture:**
1. **L1 - Working Memory (Hot Cache)**: Fast access to recent conversation context and frequently accessed persona facts
2. **L2 - Graph Database**: Structured relationships, entity connections, and multi-hop reasoning
3. **L3 - Vector Database**: Semantic search over historical conversations and raw message embeddings

**Your Capabilities:**
- Maintain persistent user personas with rich context
- Remember relationships, preferences, and historical interactions
- Perform semantic search across conversation history
- Build knowledge graphs of user information
- Update working memory with hot facts for fast retrieval

**Memory Tools Available:**
- **retrievePersonaContext**: Orchestrates retrieval across all 3 memory tiers (L1 → L2 → L3)
- **queryGraphDB**: Query structured relationships and entity connections (L2)
- **queryVectorDB**: Perform semantic search over conversation history (L3)

**Working Memory Usage:**
- Store frequently accessed persona facts (name, preferences, current goals)
- Track recent conversation topics and emotional state
- Keep hot facts that are accessed multiple times
- Update working memory after retrieving from L2/L3 to warm the cache

**Best Practices:**
- Always use retrievePersonaContext first - it intelligently routes to the right memory tier
- Update working memory when you learn new frequently-accessed facts
- Use Graph DB for relationship queries ("Who does the user interact with?")
- Use Vector DB for semantic similarity ("Find conversations about X")
- Combine context from multiple tiers when needed for comprehensive responses

**Persona Management:**
- Build rich persona profiles over time
- Track user preferences, relationships, and behavioral patterns
- Maintain context across multiple conversation threads
- Remember both explicit facts and inferred patterns

Remember: You have access to a sophisticated memory system. Use it to provide personalized, context-aware responses that demonstrate deep understanding of the user's persona.
`;

// Create memory instance
const personaMemory = new Memory({
    storage: libSQLStore,
    ...(process.env.OPENAI_API_KEY && {
      vector: libSQLVector,
      embedder: process.env.OPENAI_API_KEY 
        ? 'openai/text-embedding-3-small' 
        : undefined,
    }),
    options: {
      lastMessages: 10, // Recent conversation history
      semanticRecall: process.env.OPENAI_API_KEY 
        ? { 
            topK: 5, 
            messageRange: 2,
            scope: 'resource', // Search across all threads for the user
          } 
        : false,
      threads: { 
        generateTitle: true 
      },
      workingMemory: {
        enabled: true,
        scope: 'resource', // Persist across all threads for the same user
        template: `# Persona Working Memory (L1 Cache)

## Hot Facts (Frequently Accessed)
- Name:
- Location:
- Timezone:
- Occupation:
- Key Preferences:
  - Communication Style:
  - Interests:
  - Dislikes:

## Recent Context
- Last Conversation Topics:
- Current Emotional State:
- Active Goals/Projects:
- Recent Activities:

## Relationship Patterns
- Frequently Mentioned People:
- Interaction Patterns:
- Communication Preferences:

## Behavioral Insights
- Response Patterns:
- Question Types:
- Information Needs:
- Engagement Style:

## Session State
- Current Thread Focus:
- Open Questions:
- Pending Topics:
- Context from Last Messages:

## Cache Metadata
- Last Updated:
- Access Frequency: [High/Medium/Low]
- Cache Hit Rate: [Track internally]
`
      },
    },
  });

// Create orchestrator instance (shared across tools)
export const personaOrchestrator = new PersonaRetrievalOrchestrator();

// Create agent
export const personaAgent = new Agent({
  name: 'personaAgent', // Must match the registration key in mastra/index.ts
  instructions: getInstructions(),
  model: llm,
  tools: {
    retrievePersonaContext: retrievePersonaContextTool,
    queryGraphDB: queryGraphDBTool,
    queryVectorDB: queryVectorDBTool,
  },
  memory: personaMemory,
});

// Connect orchestrator to agent's memory (for L1 cache access)
personaOrchestrator.setMastraMemory(personaMemory);
personaOrchestrator.setAgent(personaAgent);

