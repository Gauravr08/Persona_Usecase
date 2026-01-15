import {
  Controller,
  Post,
  Body,
  BadRequestException,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBody, ApiResponse } from '@nestjs/swagger';
import { personaAgent } from '../mastra/agents/persona-agent';

/**
 * Persona Chat Controller
 * Handles conversations with the persona agent
 */
@ApiTags('Persona Chat')
@Controller('api/persona')
export class PersonaChatController {
  /**
   * Chat with persona agent
   * POST /api/persona/chat
   */
  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Chat with persona agent',
    description:
      'Send a message to the persona agent. The agent will respond AS the specified persona, ' +
      'using their communication style, phrases, and patterns from uploaded chats.\n\n' +
      '**How it works:**\n' +
      '1. Agent retrieves persona patterns from Neo4j (L2)\n' +
      '2. Searches similar messages from MongoDB Vector (L3)\n' +
      '3. Impersonates the persona using their exact style\n' +
      '4. Responds as if they were that person',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['userId', 'personaName', 'message'],
      properties: {
        userId: {
          type: 'string',
          description: 'Your user ID (used for context)',
          example: 'gaurav123',
        },
        personaName: {
          type: 'string',
          description: 'Name of the persona to impersonate (from uploaded chat)',
          example: 'Aditya Dange M0',
        },
        message: {
          type: 'string',
          description: 'Your message to send to the persona',
          example: 'Hey, how are you doing?',
        },
        threadId: {
          type: 'string',
          description: 'Optional thread ID for conversation continuity',
          example: 'thread-123',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Persona agent response',
    schema: {
      example: {
        success: true,
        data: {
          response: "Hey! I'm doing great yaar, just been busy with the project. What's up with you?",
          personaName: 'Aditya Dange M0',
          threadId: 'thread-123',
          tokensUsed: 245,
          memoryUsed: {
            l2_patterns: true,
            l3_vectors: true,
            matchedMessages: 5,
          },
        },
      },
    },
  })
  @ApiResponse({ status: 400, description: 'Bad request - missing required fields' })
  async chat(
    @Body('userId') userId: string,
    @Body('personaName') personaName: string,
    @Body('message') message: string,
    @Body('threadId') threadId?: string,
  ) {
    if (!userId) {
      throw new BadRequestException('userId is required');
    }

    if (!personaName) {
      throw new BadRequestException('personaName is required');
    }

    if (!message) {
      throw new BadRequestException('message is required');
    }

    try {
      // Generate thread ID if not provided
      const finalThreadId = threadId || `thread-${userId}-${Date.now()}`;

      console.log(`💬 Chat request:
        - User: ${userId}
        - Persona: ${personaName}
        - Thread: ${finalThreadId}
        - Message: ${message}
      `);

      // Inject persona context into the message for the agent
      const enhancedMessage = `[Context: User ${userId} is chatting with persona "${personaName}"]\n\nUser: ${message}`;

      // Send message to persona agent
      const result = await personaAgent.generate(enhancedMessage, {
        threadId: finalThreadId,
        resourceId: userId,
      });

      console.log(`✅ Agent response generated`);

      return {
        success: true,
        data: {
          response: result.text,
          personaName,
          threadId: finalThreadId,
          userId,
          timestamp: new Date().toISOString(),
        },
      };
    } catch (error) {
      console.error('Persona chat error:', error);
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Failed to chat with persona agent'
      );
    }
  }

  /**
   * Get conversation history
   * POST /api/persona/history
   */
  @Post('history')
  @HttpCode(HttpStatus.OK)
  @ApiTags('Persona Chat')
  @ApiOperation({
    summary: 'Get conversation history',
    description: 'Retrieve chat history for a specific thread',
  })
  @ApiBody({
    schema: {
      type: 'object',
      required: ['threadId'],
      properties: {
        threadId: {
          type: 'string',
          description: 'Thread ID',
          example: 'thread-123',
        },
      },
    },
  })
  @ApiResponse({
    status: 200,
    description: 'Conversation history',
  })
  async getHistory(@Body('threadId') threadId: string) {
    if (!threadId) {
      throw new BadRequestException('threadId is required');
    }

    try {
      // Note: Mastra Agent doesn't expose getThreadHistory directly
      // For now, return a placeholder response
      // In production, you'd need to access the memory store directly
      
      return {
        success: true,
        data: {
          threadId,
          message: 'History retrieval requires direct memory store access. Use thread context in chat messages.',
          messages: [],
          count: 0,
        },
      };
    } catch (error) {
      console.error('Get history error:', error);
      throw new BadRequestException('Failed to get conversation history');
    }
  }
}
