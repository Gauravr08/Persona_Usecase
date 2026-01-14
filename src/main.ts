import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Enable CORS for frontend integration
  app.enableCors();

  // Swagger Configuration
  const config = new DocumentBuilder()
    .setTitle('Persona Impersonation API')
    .setDescription(
      'AI Agent that impersonates personas based on uploaded WhatsApp/Telegram chats. ' +
      'Features 3-tier memory: L1 (Mastra working memory), L2 (Neo4j persona patterns), L3 (MongoDB Vector semantic search).'
    )
    .setVersion('1.0')
    .addTag('Chat Upload', 'Upload and manage chat data for persona creation')
    .addTag('Persona Management', 'Query and manage stored personas')
    .addTag('Statistics', 'Database and system statistics')
    .build();
  
  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api', app, document, {
    customSiteTitle: 'Persona Agent API',
    customCss: '.swagger-ui .topbar { display: none }',
    swaggerOptions: {
      persistAuthorization: true,
      tagsSorter: 'alpha',
      operationsSorter: 'alpha',
    },
  });

  const port = process.env.PORT ?? 3000;
  await app.listen(port);
  
  console.log(`\n🚀 Application is running on: http://localhost:${port}`);
  console.log(`📚 Swagger API Documentation: http://localhost:${port}/api\n`);
}
bootstrap();
