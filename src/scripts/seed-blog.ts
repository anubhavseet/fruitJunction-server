import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import { BlogService } from '../blog/blog.service';

async function bootstrap() {
  console.log('Initializing NestJS application context for blog seed...');
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });

  try {
    const blogService = app.get(BlogService);
    const { inserted, skipped } = await blogService.seedDefaultPosts();

    console.log(`Inserted ${inserted.length} post(s):`, inserted);
    console.log(`Skipped ${skipped.length} existing post(s):`, skipped);
  } catch (error) {
    console.error('Failed to seed blog posts:', error);
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}

void bootstrap();
