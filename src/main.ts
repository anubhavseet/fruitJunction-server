import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { ValidationPipe, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import type { CorsOptions } from '@nestjs/common/interfaces/external/cors-options.interface';
import { join } from 'path';
import * as fs from 'fs';

async function bootstrap() {
  const logger = new Logger('Bootstrap');
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    rawBody: true,
  });

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT', 3000);

  // Serve locally uploaded files statically at /uploads/
  const uploadsDir = join(process.cwd(), 'public', 'uploads');
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  app.useStaticAssets(uploadsDir, {
    prefix: '/uploads/',
  });

  // Keep API host out of Google Search index via X-Robots-Tag while allowing XHR/GraphQL fetches for Googlebot rendering
  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    if (
      req.path === '/robots.txt' &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      res
        .status(200)
        .send(
          req.method === 'HEAD'
            ? ''
            : 'User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /webhooks\n',
        );
      return;
    }
    next();
  });

  // Cookie parser for JWT auth cookies
  app.use(cookieParser());

  // Global validation pipe
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // Enable CORS for client applications
  const allowedOrigins = [
    'https://fruitjunction.in',
    'https://www.fruitjunction.in',
    'http://localhost:5173',
    'http://localhost:3000',
  ];

  // Allow public read-only blog feed from browser extensions without weakening credentialed CORS
  app.use(
    '/api/blog/posts',
    (req: Request, res: Response, next: NextFunction) => {
      if (req.method === 'GET' || req.method === 'OPTIONS') {
        res.setHeader('Access-Control-Allow-Origin', '*');
        res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Accept');
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
        next();
        return;
      }
      next();
    },
  );

  app.enableCors(
    (
      req: Request,
      callback: (err: Error | null, options: CorsOptions) => void,
    ) => {
      const origin = req.header('Origin');
      const isPublicBlogFeed =
        (req.path === '/api/blog/posts' ||
          Boolean(req.originalUrl?.startsWith('/api/blog/posts'))) &&
        (req.method === 'GET' || req.method === 'OPTIONS');

      if (isPublicBlogFeed) {
        return callback(null, {
          origin: '*',
          credentials: false,
          methods: ['GET', 'OPTIONS'],
          allowedHeaders: ['Content-Type', 'Accept'],
        });
      }

      const isAllowed =
        !origin ||
        allowedOrigins.includes(origin) ||
        origin.endsWith('.fruitjunction.in') ||
        origin.endsWith('.vercel.app');

      if (isAllowed) {
        return callback(null, {
          origin: origin || true,
          credentials: true,
          methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
          allowedHeaders: [
            'Content-Type',
            'Authorization',
            'Accept',
            'Apollo-Require-Preflight',
          ],
        });
      }

      return callback(new Error(`Origin ${origin} not allowed by CORS`), {
        origin: false,
      });
    },
  );

  await app.listen(port);
  logger.log(`Fruit Junction API is running on: http://localhost:${port}`);
  logger.log(`GraphQL Playground / Sandbox: http://localhost:${port}/graphql`);
}
bootstrap();
