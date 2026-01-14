import { MongoClient, Db, Collection } from 'mongodb';
import { OpenAI } from 'openai';
import { ParsedMessage } from './chat-parser.service';

/**
 * MongoDB Vector Service for L3 - Vector Database Storage
 * Stores general chat embeddings for semantic search using MongoDB Atlas Vector Search
 */
export class MongoDbVectorService {
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private collection: Collection | null = null;
  private openai: OpenAI | null = null;
  private readonly collectionName: string = 'persona_chats_vectors';
  private readonly embeddingModel: string = 'text-embedding-3-small';
  private readonly vectorSize: number = 1536; // text-embedding-3-small dimensions

  constructor() {
    const mongoUri = process.env.MONGODB_URI || process.env.DATABASE_URL;
    const mongoDbName = process.env.MONGODB_DB_NAME || 'persona_agent';
    const openaiApiKey = process.env.OPENAI_API_KEY;

    if (openaiApiKey && mongoUri) {
      this.openai = new OpenAI({ apiKey: openaiApiKey });
      
      try {
        this.client = new MongoClient(mongoUri);
        this.initializeConnection(mongoDbName);
        console.log('✅ MongoDB Vector Storage (L3) initialized');
      } catch (error) {
        console.warn('⚠️ MongoDB Vector client initialization failed:', error);
      }
    } else {
      if (!openaiApiKey) console.warn('⚠️ OPENAI_API_KEY not set. Vector DB (L3) disabled.');
      if (!mongoUri) console.warn('⚠️ MONGODB_URI not set. Vector DB (L3) disabled.');
    }
  }

  /**
   * Initialize MongoDB connection and collection
   */
  private async initializeConnection(dbName: string) {
    if (!this.client) return;

    try {
      await this.client.connect();
      this.db = this.client.db(dbName);
      this.collection = this.db.collection(this.collectionName);

      // Create vector search index if it doesn't exist
      await this.ensureVectorIndex();
      
      console.log(`✅ Connected to MongoDB vector collection: ${this.collectionName}`);
    } catch (error) {
      console.error('❌ Failed to connect to MongoDB:', error);
      this.client = null;
      this.db = null;
      this.collection = null;
    }
  }

  /**
   * Ensure vector search index exists (for MongoDB Atlas)
   */
  private async ensureVectorIndex() {
    if (!this.collection) return;

    try {
      // Check if index exists
      const indexes = await this.collection.listIndexes().toArray();
      const vectorIndexExists = indexes.some(index => index.name === 'vector_search_index');

      if (!vectorIndexExists) {
        // Note: Vector Search indexes must be created via MongoDB Atlas UI or MongoDB CLI
        // This is just for reference - the actual index creation needs to be done in Atlas
        console.log(`⚠️ Vector search index 'vector_search_index' not found. Please create it in MongoDB Atlas with:
        {
          "fields": [
            {
              "type": "vector",
              "path": "embedding",
              "numDimensions": ${this.vectorSize},
              "similarity": "cosine"
            }
          ]
        }`);
      }
    } catch (error) {
      console.warn('Could not check vector indexes:', error);
    }
  }

  /**
   * Generate embedding for text
   */
  private async generateEmbedding(text: string): Promise<number[] | null> {
    if (!this.openai) return null;

    try {
      const response = await this.openai.embeddings.create({
        model: this.embeddingModel,
        input: text,
      });

      return response.data[0].embedding;
    } catch (error) {
      console.error('❌ Failed to generate embedding:', error);
      return null;
    }
  }

  /**
   * Store chat messages as vector embeddings
   */
  async storeMessages(params: {
    userId: string;
    personaName: string;
    userName: string;
    messages: ParsedMessage[];
  }): Promise<boolean> {
    if (!this.collection || !this.openai) {
      console.warn('MongoDB collection or OpenAI not initialized');
      return false;
    }

    const { userId, personaName, userName, messages } = params;

    try {
      // Process messages in batches to avoid rate limits
      const batchSize = 20;
      const messagesToEmbed = messages.slice(-200); // Last 200 messages

      for (let i = 0; i < messagesToEmbed.length; i += batchSize) {
        const batch = messagesToEmbed.slice(i, i + batchSize);
        const documents = [];

        for (const msg of batch) {
          const embedding = await this.generateEmbedding(msg.message);
          if (!embedding) continue;

          documents.push({
            documentId: `${userId}_${personaName}_${msg.timestamp.getTime()}_${Math.random()}`,
            userId,
            personaName,
            userName,
            sender: msg.sender,
            message: msg.message,
            timestamp: msg.timestamp,
            isFromUser: msg.isFromUser,
            messageType: msg.isFromUser ? 'user' : 'persona',
            embedding, // Vector field for search
            createdAt: new Date(),
          });
        }

        if (documents.length > 0) {
          await this.collection.insertMany(documents);
        }

        // Small delay to avoid rate limits
        if (i + batchSize < messagesToEmbed.length) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
      }

      console.log(`✅ Stored ${messagesToEmbed.length} messages in MongoDB for persona "${personaName}"`);
      return true;
    } catch (error) {
      console.error('❌ Failed to store messages in MongoDB:', error);
      return false;
    }
  }

  /**
   * Semantic search for similar messages using MongoDB Atlas Vector Search
   */
  async searchSimilarMessages(params: {
    userId: string;
    personaName?: string;
    query: string;
    limit?: number;
    threshold?: number;
  }): Promise<Array<{
    text: string;
    similarity: number;
    timestamp: string;
    sender: string;
    isFromUser: boolean;
  }>> {
    if (!this.collection || !this.openai) {
      return [];
    }

    const { userId, personaName, query, limit = 5, threshold = 0.7 } = params;

    try {
      // Generate query embedding
      const queryEmbedding = await this.generateEmbedding(query);
      if (!queryEmbedding) return [];

      // Build match filter
      const matchFilter: any = { userId };
      if (personaName) {
        matchFilter.personaName = personaName;
      }

      // MongoDB Atlas Vector Search aggregation pipeline
      const pipeline = [
        {
          $vectorSearch: {
            index: 'vector_search_index', // Must be created in MongoDB Atlas
            path: 'embedding',
            queryVector: queryEmbedding,
            numCandidates: limit * 10,
            limit,
          },
        },
        {
          $match: matchFilter,
        },
        {
          $addFields: {
            similarity: { $meta: 'vectorSearchScore' },
          },
        },
        {
          $match: {
            similarity: { $gte: threshold },
          },
        },
        {
          $project: {
            message: 1,
            sender: 1,
            timestamp: 1,
            isFromUser: 1,
            similarity: 1,
          },
        },
        {
          $sort: { similarity: -1 },
        },
      ];

      const results = await this.collection.aggregate(pipeline).toArray();

      return results.map(result => ({
        text: result.message,
        similarity: result.similarity,
        timestamp: result.timestamp.toISOString(),
        sender: result.sender,
        isFromUser: result.isFromUser,
      }));
    } catch (error) {
      console.error('❌ Failed to search similar messages in MongoDB:', error);
      
      // Fallback to text search if vector search fails
      try {
        const fallbackFilter: any = {
          userId,
          $text: { $search: query },
        };
        if (personaName) {
          fallbackFilter.personaName = personaName;
        }

        const fallbackResults = await this.collection
          .find(fallbackFilter)
          .limit(limit)
          .sort({ timestamp: -1 })
          .toArray();

        return fallbackResults.map(result => ({
          text: result.message,
          similarity: 0.5, // Default similarity for text search
          timestamp: result.timestamp.toISOString(),
          sender: result.sender,
          isFromUser: result.isFromUser,
        }));
      } catch (fallbackError) {
        console.error('❌ Fallback text search also failed:', fallbackError);
        return [];
      }
    }
  }

  /**
   * Get recent messages for a persona
   */
  async getRecentMessages(params: {
    userId: string;
    personaName: string;
    limit?: number;
  }): Promise<Array<{
    text: string;
    timestamp: string;
    sender: string;
    isFromUser: boolean;
  }>> {
    if (!this.collection) return [];

    const { userId, personaName, limit = 10 } = params;

    try {
      const results = await this.collection
        .find({
          userId,
          personaName,
        })
        .sort({ timestamp: -1 })
        .limit(limit)
        .project({
          message: 1,
          timestamp: 1,
          sender: 1,
          isFromUser: 1,
        })
        .toArray();

      return results.map(result => ({
        text: result.message,
        timestamp: result.timestamp.toISOString(),
        sender: result.sender,
        isFromUser: result.isFromUser,
      }));
    } catch (error) {
      console.error('❌ Failed to get recent messages from MongoDB:', error);
      return [];
    }
  }

  /**
   * Delete all messages for a persona
   */
  async deletePersonaMessages(params: {
    userId: string;
    personaName: string;
  }): Promise<boolean> {
    if (!this.collection) return false;

    const { userId, personaName } = params;

    try {
      await this.collection.deleteMany({
        userId,
        personaName,
      });

      console.log(`✅ Deleted messages for persona "${personaName}" from MongoDB`);
      return true;
    } catch (error) {
      console.error('❌ Failed to delete persona messages from MongoDB:', error);
      return false;
    }
  }

  /**
   * Get collection statistics
   */
  async getStats(): Promise<{
    totalPoints: number;
    vectorsCount: number;
  } | null> {
    if (!this.collection) return null;

    try {
      const totalPoints = await this.collection.countDocuments();
      return {
        totalPoints,
        vectorsCount: totalPoints, // Same as total points in MongoDB
      };
    } catch (error) {
      console.error('❌ Failed to get MongoDB stats:', error);
      return null;
    }
  }

  /**
   * Store general user chat message (for L3 cross-user context)
   */
  async storeGeneralChatMessage(params: {
    userId: string;
    message: string;
    timestamp?: Date;
    metadata?: Record<string, any>;
  }): Promise<boolean> {
    if (!this.collection || !this.openai) return false;

    const { userId, message, timestamp = new Date(), metadata = {} } = params;

    try {
      const embedding = await this.generateEmbedding(message);
      if (!embedding) return false;

      await this.collection.insertOne({
        documentId: `general_${userId}_${timestamp.getTime()}_${Math.random()}`,
        userId,
        message,
        timestamp,
        type: 'general_chat',
        embedding,
        createdAt: new Date(),
        ...metadata,
      });

      return true;
    } catch (error) {
      console.error('❌ Failed to store general chat message:', error);
      return false;
    }
  }

  /**
   * Close MongoDB connection
   */
  async close() {
    if (this.client) {
      await this.client.close();
    }
  }
}

// Export singleton instance
export const mongoVectorService = new MongoDbVectorService();