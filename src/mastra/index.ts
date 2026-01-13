import { Mastra } from '@mastra/core/mastra';
import { PinoLogger } from '@mastra/loggers';
import { libSQLStore } from './memoryStore';
import { personaAgent } from './agents/persona-agent';

export const mastra = new Mastra({
  agents: {
    personaAgent, // Persona agent with 3-tier memory architecture (L1: Working Memory, L2: Graph DB, L3: Vector DB)
  },
  storage: libSQLStore,
  logger: new PinoLogger({
    name: 'MastraAgents',
    level: 'info',
  }),
  observability: {
    default: { enabled: true }, // Enables AI Tracing for all agents
  },
});