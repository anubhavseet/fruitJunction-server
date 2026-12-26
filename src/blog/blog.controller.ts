import { Controller, Get, Header, Query } from '@nestjs/common';
import { BlogService } from './blog.service';

@Controller('api/blog')
export class BlogController {
  constructor(private readonly blogService: BlogService) {}

  @Get('posts')
  @Header('Access-Control-Allow-Origin', '*')
  @Header('Cache-Control', 'public, max-age=120')
  async getPublishedPosts(@Query('category') category?: string) {
    const posts = await this.blogService.findPublished(category);
    return {
      posts: posts.map((p) => ({
        id: p.id,
        slug: p.slug,
        title: p.title,
        metaDescription: p.metaDescription,
        excerpt: p.excerpt,
        category: p.category,
        content: p.content,
        coverImage: p.coverImage,
        readTime: p.readTime,
        publishedAt: p.publishedAt,
        ctaLabel: p.ctaLabel,
        ctaPath: p.ctaPath,
        faqs: p.faqs || [],
      })),
    };
  }
}
