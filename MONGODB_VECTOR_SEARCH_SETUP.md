# MongoDB Atlas Vector Search Setup

## Create Vector Search Index

Your server is running, but you need to create a vector search index in MongoDB Atlas to enable semantic search functionality (L3 memory).

### Steps:

1. **Go to MongoDB Atlas Dashboard**
   - Visit: https://cloud.mongodb.com/
   - Login with your account

2. **Navigate to Your Cluster**
   - Click on "Clusters" in the left sidebar
   - Select your cluster (the one from your MONGODB_URI)

3. **Open Atlas Search**
   - Click on the "Atlas Search" tab
   - Click "Create Search Index"

4. **Choose JSON Editor**
   - Select "JSON Editor" option
   - Click "Next"

5. **Configure the Index**
   - **Database**: `aiav` (or your MONGODB_DB_NAME)
   - **Collection**: `persona_chats_vectors`
   - **Index Name**: `vector_search_index`
   
   **Paste this JSON configuration:**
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

6. **Create Index**
   - Click "Next"
   - Review the configuration
   - Click "Create Search Index"

7. **Wait for Indexing**
   - The index will take a few minutes to build
   - Status will change from "Building" to "Active"

8. **Restart Your Server**
   - Once the index is active, restart your NestJS server
   - The warning should disappear

## What This Does

- Enables **semantic search** over chat embeddings using OpenAI's `text-embedding-3-small` model
- **1536 dimensions** match the embedding model's output size
- **Cosine similarity** finds semantically similar messages for persona context retrieval
- This is your **L3 memory layer** for long-term semantic recall

## Test the Setup

After creating the index, upload a WhatsApp or Telegram chat via:
```bash
POST http://localhost:3000/api/chat/upload
```

The system will:
1. Parse the chat
2. Extract personality patterns → Store in Neo4j (L2)
3. Generate embeddings → Store in MongoDB with vector search (L3)
4. Your persona agent can now impersonate that person's communication style!
