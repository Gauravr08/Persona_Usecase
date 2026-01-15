import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  Body,
  BadRequestException,
  HttpCode,
  HttpStatus,
  Get,
  Param,
  Delete,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags, ApiOperation, ApiConsumes, ApiBody, ApiResponse, ApiParam } from '@nestjs/swagger';
import { ChatParserService } from '../mastra/services/chat-parser.service';
import { neo4jService } from '../mastra/services/neo4j.service';
import { mongoVectorService } from '../mastra/services/mongodb-vector.service';

/**
 * Chat Upload Controller
 * Handles uploading and processing WhatsApp/Telegram chat exports
 * Stores persona data in Neo4j (L2) and MongoDB Vector (L3)
 */
@ApiTags('Chat Upload')
@Controller('api/chat')
export class ChatUploadController {
  private chatParser = new ChatParserService();

  /**
   * Upload and process chat file
   * POST /api/chat/upload
   */
  @Post('upload')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiOperation({
    summary: 'Upload WhatsApp/Telegram chat for persona creation',
    description:
      'Upload a WhatsApp or Telegram chat export file. The system will:\n' +
      '1. Parse the chat and extract messages\n' +
      '2. Identify persona patterns (communication style, phrases, emojis)\n' +
      '3. Store patterns in Neo4j (L2 graph DB)\n' +
      '4. Generate embeddings and store in MongoDB Vector (L3)\n' +
      '5. Enable the persona agent to impersonate that person',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'userId', 'userName'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'WhatsApp (.txt) or Telegram (.txt) chat export file',
        },
        userId: {
          type: 'string',
          description: 'Your unique user ID',
          example: 'user123',
        },
        userName: {
          type: 'string',
          description: 'Your name as it appears in the chat (to identify persona vs you)',
          example: 'John',
        },
        format: {
          type: 'string',
          enum: ['whatsapp', 'telegram'],
          description: 'Chat format (auto-detected if not provided)',
          example: 'whatsapp',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Chat successfully processed and persona created',
    schema: {
      example: {
        success: true,
        message: 'Chat uploaded and processed successfully',
        data: {
          personaName: 'Alice',
          totalMessages: 1250,
          personaMessages: 625,
          userMessages: 625,
          storedInNeo4j: true,
          storedInMongoDB: true,
          patterns: {
            communicationStyle: 'casual',
            averageMessageLength: 45,
            commonPhrasesCount: 15,
            responsePatternCount: 8,
            emojiCount: 12,
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request - invalid file or parameters' })
  async uploadChat(
    @UploadedFile() file: Express.Multer.File,
    @Body('userId') userId: string,
    @Body('userName') userName: string,
    @Body('format') format?: 'whatsapp' | 'telegram',
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    if (!userName) {
      throw new BadRequestException('userName is required (your name in the chat)');
    }

    try {
      // Convert buffer to string
      const content = file.buffer.toString('utf-8');

      // Parse chat
      const parseResult = this.chatParser.parseChat(content, userName, format);

      if (parseResult.messages.length === 0) {
        throw new BadRequestException('No messages found in chat file. Please check the format.');
      }

      // Extract personality patterns
      const patterns = this.chatParser.extractPersonalityPatterns(parseResult.personaMessages);

      // Store in Neo4j (L2) - persona patterns and relationships
      const neo4jSuccess = await neo4jService.storePersonaChat({
        userId,
        personaName: parseResult.personaName,
        userName: parseResult.userName,
        messages: parseResult.messages,
        personalityPatterns: patterns,
      });

      // Store in MongoDB Vector (L3) - vector embeddings for semantic search
      const mongoSuccess = await mongoVectorService.storeMessages({
        userId,
        personaName: parseResult.personaName,
        userName: parseResult.userName,
        messages: parseResult.messages,
      });

      return {
        success: true,
        message: 'Chat uploaded and processed successfully',
        data: {
          personaName: parseResult.personaName,
          totalMessages: parseResult.totalMessages,
          personaMessages: parseResult.personaMessages.length,
          userMessages: parseResult.userMessages.length,
          storedInNeo4j: neo4jSuccess,
          storedInMongoDB: mongoSuccess,
          patterns: {
            communicationStyle: patterns.communicationStyle,
            averageMessageLength: patterns.averageMessageLength,
            commonPhrasesCount: patterns.commonPhrases.length,
            responsePatternCount: patterns.responsePatterns.length,
            emojiCount: patterns.emojiUsage.length,
          },
        },
      };
    } catch (error) {
      console.error('Chat upload error:', error);
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Failed to process chat file'
      );
    }
  }

  /**
   * Get list of all personas for a user
   * GET /api/chat/personas/:userId
   */
  @Get('personas/:userId')
  @ApiTags('Persona Management')
  @ApiOperation({
    summary: 'Get all personas for a user',
    description: 'Retrieve list of all personas created from uploaded chats for a specific user',
  })
  @ApiParam({
    name: 'userId',
    description: 'User ID',
    example: 'user123',
  })
  @ApiResponse({
    status: 200,
    description: 'List of personas',
    schema: {
      example: {
        success: true,
        data: {
          userId: 'user123',
          personas: ['Alice', 'Bob', 'Charlie'],
          count: 3,
        },
      },
    },
  })
  async getUserPersonas(@Param('userId') userId: string) {
    try {
      const personas = await neo4jService.getUserPersonas(userId);

      return {
        success: true,
        data: {
          userId,
          personas,
          count: personas.length,
        },
      };
    } catch (error) {
      console.error('Get personas error:', error);
      throw new BadRequestException('Failed to get personas');
    }
  }

  /**
   * Get persona details
   * GET /api/chat/persona/:userId/:personaName
   */
  @Get('persona/:userId/:personaName')
  @ApiTags('Persona Management')
  @ApiOperation({
    summary: 'Get persona details',
    description: 'Retrieve detailed information about a specific persona including communication patterns',
  })
  @ApiParam({ name: 'userId', description: 'User ID', example: 'user123' })
  @ApiParam({ name: 'personaName', description: 'Persona name', example: 'Alice' })
  @ApiResponse({
    status: 200,
    description: 'Persona details with patterns and recent messages',
  })
  @ApiResponse({ status: 400, description: 'Persona not found' })
  async getPersonaDetails(
    @Param('userId') userId: string,
    @Param('personaName') personaName: string,
  ) {
    try {
      const patterns = await neo4jService.queryPersonaPatterns({
        userId,
        personaName,
      });

      if (!patterns) {
        throw new BadRequestException('Persona not found');
      }

      // Get recent messages from MongoDB
      const recentMessages = await mongoVectorService.getRecentMessages({
        userId,
        personaName,
        limit: 10,
      });

      return {
        success: true,
        data: {
          personaName,
          userId,
          patterns,
          recentMessages,
        },
      };
    } catch (error) {
      console.error('Get persona details error:', error);
      throw new BadRequestException(error instanceof Error ? error.message : 'Failed to get persona details');
    }
  }

  /**
   * Delete a persona
   * DELETE /api/chat/persona/:userId/:personaName
   */
  @Delete('persona/:userId/:personaName')
  @ApiTags('Persona Management')
  @ApiOperation({
    summary: 'Delete a persona',
    description: 'Permanently delete a persona from both Neo4j (L2) and MongoDB Vector (L3)',
  })
  @ApiParam({ name: 'userId', description: 'User ID', example: 'user123' })
  @ApiParam({ name: 'personaName', description: 'Persona name to delete', example: 'Alice' })
  @ApiResponse({
    status: 200,
    description: 'Persona deleted successfully',
  })
  async deletePersona(
    @Param('userId') userId: string,
    @Param('personaName') personaName: string,
  ) {
    try {
      // Delete from Neo4j
      const neo4jSuccess = await neo4jService.deletePersona({
        userId,
        personaName,
      });

      // Delete from MongoDB
      const mongoSuccess = await mongoVectorService.deletePersonaMessages({
        userId,
        personaName,
      });

      return {
        success: true,
        message: 'Persona deleted successfully',
        data: {
          personaName,
          deletedFromNeo4j: neo4jSuccess,
          deletedFromMongoDB: mongoSuccess,
        },
      };
    } catch (error) {
      console.error('Delete persona error:', error);
      throw new BadRequestException('Failed to delete persona');
    }
  }

  /**
   * Get storage statistics
   * GET /api/chat/stats
   */
  @Get('stats')
  @ApiTags('Statistics')
  @ApiOperation({
    summary: 'Get database statistics',
    description: 'Retrieve storage statistics for MongoDB Vector database',
  })
  @ApiResponse({
    status: 200,
    description: 'Storage statistics',
    schema: {
      example: {
        success: true,
        data: {
          mongodb: {
            totalDocuments: 1250,
            collectionName: 'persona_chats_vectors',
            connected: true,
          },
          message: 'Storage statistics retrieved successfully',
        },
      },
    },
  })
  async getStats() {
    try {
      const mongoStats = await mongoVectorService.getStats();

      return {
        success: true,
        data: {
          mongodb: mongoStats,
          message: 'Storage statistics retrieved successfully',
        },
      };
    } catch (error) {
      console.error('Get stats error:', error);
      return {
        success: false,
        message: 'Failed to get stats',
        error: error instanceof Error ? error.message : 'Unknown error',
      };
    }
  }

  /**
   * Debug: Test chat parsing without storing
   * POST /api/chat/debug-parse
   */
  @Post('debug-parse')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('file'))
  @ApiTags('Chat Upload')
  @ApiOperation({
    summary: 'Debug: Test chat file parsing',
    description: 'Test parsing a chat file without storing to database. Useful for debugging format issues.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'userName'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'WhatsApp or Telegram chat file',
        },
        userName: {
          type: 'string',
          description: 'Your name as it appears in the chat',
          example: 'John',
        },
        format: {
          type: 'string',
          enum: ['whatsapp', 'telegram'],
          description: 'Chat format (auto-detected if not provided)',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Chat parsing debug information',
  })
  async debugParse(
    @UploadedFile() file: Express.Multer.File,
    @Body('userName') userName: string,
    @Body('format') format?: 'whatsapp' | 'telegram',
  ) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }

    if (!userName) {
      throw new BadRequestException('userName is required');
    }

    try {
      const content = file.buffer.toString('utf-8');
      
      // Show first 500 characters for debugging
      const preview = content.substring(0, 500);
      
      // Parse the chat
      const parseResult = this.chatParser.parseChat(content, userName, format);
      
      return {
        success: true,
        message: 'Chat parsing test completed',
        data: {
          fileInfo: {
            filename: file.originalname,
            size: file.size,
            lines: content.split('\n').length,
            preview: preview,
          },
          parseResult: {
            personaName: parseResult.personaName,
            userName: parseResult.userName,
            totalMessages: parseResult.totalMessages,
            personaMessages: parseResult.personaMessages.length,
            userMessages: parseResult.userMessages.length,
            sampleMessages: parseResult.messages.slice(0, 5).map(m => ({
              timestamp: m.timestamp,
              sender: m.sender,
              message: m.message.substring(0, 100),
              isFromUser: m.isFromUser,
            })),
          },
        },
      };
    } catch (error) {
      console.error('Debug parse error:', error);
      return {
        success: false,
        message: 'Failed to parse chat',
        error: error instanceof Error ? error.message : 'Unknown error',
        stack: error instanceof Error ? error.stack : undefined,
      };
    }
  }
}
