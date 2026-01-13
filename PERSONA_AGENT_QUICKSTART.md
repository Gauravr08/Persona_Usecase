# Persona Agent - Quick Start Guide

## ✅ What's Been Set Up

You now have a **Persona Agent** with a **3-tier memory architecture**:

1. **L1: Mastra Working Memory** (Hot Cache) - Already working! ✅
2. **L2: Graph DB (Neo4j)** - Tools ready, needs Neo4j setup
3. **L3: Vector DB (Qdrant)** - Tools ready, needs Qdrant setup

## 🚀 Quick Test (L1 Only - No Setup Required)

The agent works immediately with just L1 (Working Memory). Test it:

```bash
# 1. Set your OpenRouter API key
export OPENROUTER_API_KEY=sk-or-v1-...

# 2. Run the example
yarn tsx src/mastra/examples/persona-agent-example.ts
```

## 📋 Files Created

1. **`src/mastra/agents/persona-agent.ts`** - Main persona agent with Grok 4.1
2. **`src/mastra/tools/persona-memory-tools.ts`** - Memory retrieval tools
3. **`src/mastra/services/persona-retrieval-orchestrator.ts`** - 3-tier orchestrator
4. **`src/mastra/examples/persona-agent-example.ts`** - Example usage
5. **`PERSONA_AGENT_ARCHITECTURE.md`** - Full architecture documentation

## 🔧 Environment Variables

### Required
```bash
OPENROUTER_API_KEY=sk-or-v1-...  # For Grok 4.1
```

### Optional (for full 3-tier setup)
```bash
# L1: Working Memory (already configured, no extra setup)
# Uses Mastra's built-in memory

# L2: Graph DB (Neo4j)
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your-password

# L3: Vector DB (Qdrant)
QDRANT_URL=http://localhost:6333
QDRANT_API_KEY=your-api-key  # Optional

# Embeddings (for L3)
OPENAI_API_KEY=sk-...  # For semantic recall
```

## 🎯 Usage Examples

### Basic Usage
```typescript
import { mastra } from './mastra';

const agent = mastra.getAgent('PersonaAgent');

const response = await agent.generate(
  "Hi! My name is John. I love pizza and hiking.",
  {
    memory: {
      thread: 'thread-123',
      resource: 'user-456',
    },
  }
);
```

### Using Memory Tools
The agent automatically uses memory tools when needed. You can also explicitly request:

```typescript
const response = await agent.generate(
  "Use retrievePersonaContext to find what you know about me",
  {
    memory: {
      thread: 'thread-123',
      resource: 'user-456',
    },
  }
);
```

## 🏗️ Architecture Flow

```
User Query
    ↓
Agent receives query
    ↓
retrievePersonaContext tool called
    ↓
L1 Check (Mastra Working Memory) ~5ms
    ├─ Hit? → Return immediately ✅
    └─ Miss? → Continue to L2
         ↓
    L2 Query (Graph DB) ~50ms
         ├─ Found? → Update L1 → Return ✅
         └─ Miss? → Continue to L3
              ↓
         L3 Query (Vector DB) ~100ms
              ├─ Found? → Update L1 → Return ✅
              └─ Miss? → Return empty context
```

## 📦 Optional Dependencies

To enable L2 and L3, install:

```bash
# For L2 (Graph DB)
yarn add neo4j-driver

# For L3 (Vector DB)
yarn add @qdrant/js-client-rest
```

## 🐛 Troubleshooting

### "Agent not found"
- Make sure `personaAgent` is registered in `src/mastra/index.ts` ✅ (already done)

### "OpenRouter API error"
- Verify `OPENROUTER_API_KEY` is set correctly
- Check that the key has access to Grok models

### "Working memory not updating"
- Ensure both `thread` and `resource` are provided in memory options
- Check that `workingMemory.enabled: true` in agent config ✅ (already set)

### L2/L3 not working
- These are optional - the agent works fine with just L1
- To enable: set up Neo4j/Qdrant and install dependencies
- See `PERSONA_AGENT_ARCHITECTURE.md` for detailed setup

## 🎉 Next Steps

1. **Test the agent** with the example file
2. **Set up Neo4j** (optional) for L2 Graph DB
3. **Set up Qdrant** (optional) for L3 Vector DB
4. **Customize the working memory template** in `persona-agent.ts` for your use case

## 📚 Full Documentation

See `PERSONA_AGENT_ARCHITECTURE.md` for:
- Detailed architecture explanation
- Cache strategy details
- Performance characteristics
- Advanced configuration options

