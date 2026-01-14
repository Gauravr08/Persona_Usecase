# Environment Configuration

## Required Environment Variables

This document outlines all the required environment variables for the Persona Agent system with Neo4j L2 and Qdrant L3 storage.

### Neo4j Configuration (L2 - Graph Database)

Neo4j is used to store persona patterns, communication styles, and relationship data extracted from uploaded chats.

```bash
# Neo4j Connection Settings
NEO4J_URI=bolt://localhost:7687           # Neo4j server URI
NEO4J_USER=neo4j                          # Neo4j username
NEO4J_PASSWORD=your_password_here         # Neo4j password (REQUIRED)
```

**Setup Instructions:**
1. Install Neo4j Desktop or run Neo4j in Docker
2. Create a new database or use the default
3. Set a secure password
4. Ensure the database is running on the specified URI

**Docker Setup (Optional):**
```bash
docker run \
  --name neo4j-persona \
  -p 7474:7474 -p 7687:7687 \
  -e NEO4J_AUTH=neo4j/your_password_here \
  neo4j:latest
```

### MongoDB Vector Database Configuration (L3 - Vector Storage)

MongoDB is used for semantic search over chat message embeddings using MongoDB Atlas Vector Search.

```bash
# MongoDB Connection Settings (for Vector Storage)
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/
MONGODB_DB_NAME=persona_agent                 # Database name for vector storage
```

**Setup Instructions:**
1. Use MongoDB Atlas (recommended) or MongoDB 7.0+ with Vector Search support
2. Create a database named `persona_agent` (or your preferred name)
3. Create a collection named `persona_chats_vectors`
4. **Important**: Create a Vector Search Index in MongoDB Atlas with:
   ```json
   {
     "fields": [
       {
         "type": "vector",
         "path": "embedding",
         "numDimensions": 1536,
         "similarity": "cosine"
       }
     ]
   }
   ```
5. Name the index `vector_search_index`

**MongoDB Atlas Setup (Recommended):**
1. Create a free MongoDB Atlas account
2. Create a cluster
3. Create a database user with read/write access
4. Get the connection string
5. In Atlas, go to Search → Create Search Index → JSON Editor
6. Use the vector search configuration above

### OpenAI Configuration (For Embeddings)

OpenAI is used to generate embeddings for semantic search in Qdrant.

```bash
# OpenAI API Configuration
OPENAI_API_KEY=sk-your_openai_api_key     # OpenAI API key (REQUIRED for L3)
```

**Setup Instructions:**
1. Get OpenAI API key from https://platform.openai.com/api-keys
2. Ensure you have credits/billing set up
3. The system uses `text-embedding-3-small` model

### Mastra Configuration

Existing Mastra configuration for L1 memory and agent functionality.

```bash
# Mastra/LibSQL Configuration (L1 - Working Memory)
DATABASE_URL=file:local.db                # LibSQL database path
OPENAI_API_KEY=sk-your_openai_api_key     # Same as above, used for L1 embeddings
```

## Complete .env File Template

Create a `.env` file in your project root with all required variables:

```bash
# === PERSONA AGENT ENVIRONMENT CONFIGURATION ===

# OpenAI API (Required for both L1 and L3)
OPENAI_API_KEY=sk-your_openai_api_key_here

# Neo4j Graph Database (L2) - Persona Patterns
NEO4J_URI=bolt://localhost:7687
NEO4J_USER=neo4j
NEO4J_PASSWORD=your_neo4j_password_here

# MongoDB Vector Database (L3) - Semantic Search
MONGODB_URI=mongodb+srv://username:password@cluster.mongodb.net/
MONGODB_DB_NAME=persona_agent

# Mastra LibSQL (L1) - Working Memory
DATABASE_URL=file:local.db

# === OPTIONAL CONFIGURATIONS ===

# NestJS Server
PORT=3000
NODE_ENV=development

# Enable debug logging
DEBUG=true
```

## Service Dependencies

### Required Services:
1. **Neo4j** - Graph database for persona patterns
2. **MongoDB Atlas** - Vector database for semantic search (with Vector Search enabled)
3. **OpenAI API** - Embeddings generation

### Optional Services:
1. **LibSQL** - Local database for Mastra working memory (file-based)

## Testing Configuration

To test if your environment is properly configured:

```bash
# Start the development server
npm run start:dev

# Check if services are connected by viewing logs:
# ✅ Neo4j Graph DB (L2) initialized
# ✅ MongoDB Vector Storage (L3) initialized
# ✅ PersonaRetrievalOrchestrator initialized with Neo4j (L2) and MongoDB Vector (L3)
```

## API Endpoints

Once configured, these endpoints will be available:

- `POST /api/chat/upload` - Upload chat files
- `GET /api/chat/personas/:userId` - Get user's personas
- `GET /api/chat/persona/:userId/:personaName` - Get persona details
- `DELETE /api/chat/persona/:userId/:personaName` - Delete persona
- `GET /api/chat/stats` - Get storage statistics

## Security Considerations

1. **Never commit sensitive credentials** to version control
2. **Use strong passwords** for Neo4j
3. **Secure your OpenAI API key** - it's billable
4. **Consider using environment-specific configurations** for development/production
5. **Enable authentication** for production deployments

## Troubleshooting

### Common Issues:

1. **Neo4j Connection Failed:**
   - Check if NEO4J_PASSWORD is set
   - Verify Neo4j is running on the specified URI
   - Test connection with Neo4j Browser

2. **MongoDB Connection Failed:**
   - Check if MONGODB_URI is correct
   - Verify database exists and user has access
   - Ensure Vector Search index is created
   - Check network connectivity to MongoDB Atlas

3. **OpenAI Embeddings Failed:**
   - Check if OPENAI_API_KEY is valid
   - Verify API key has sufficient credits
   - Check network connectivity

4. **Working Memory Issues:**
   - Ensure DATABASE_URL points to writable location
   - Check LibSQL permissions
   - Verify Mastra configuration

## Production Deployment

For production deployment, consider:

1. **Use managed services:** Neo4j Aura, MongoDB Atlas (with Vector Search)
2. **Secure credentials:** Use secrets management
3. **Scale settings:** Adjust connection pools and timeouts
4. **Monitoring:** Set up health checks and logging
5. **Backup:** Implement data backup strategies
6. **Vector Search:** Ensure Vector Search indexes are properly configured

## Support

If you encounter issues:
1. Check service logs for error details
2. Verify all environment variables are set
3. Test each service independently
4. Consult service-specific documentation