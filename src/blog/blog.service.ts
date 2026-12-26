import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere } from 'typeorm';
import { BlogPost, BlogPostStatus } from './entities/blog-post.entity';
import { CreateBlogPostInput } from './dto/create-blog-post.input';
import { UpdateBlogPostInput } from './dto/update-blog-post.input';
import { BLOG_SEED_POSTS } from './blog.seed-data';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function estimateReadTime(content: string): string {
  const words = content.trim().split(/\s+/).filter(Boolean).length;
  const mins = Math.max(1, Math.round(words / 200));
  return `${mins} min read`;
}

@Injectable()
export class BlogService {
  constructor(
    @InjectRepository(BlogPost)
    private readonly blogRepo: Repository<BlogPost>,
  ) {}

  async findPublished(category?: string): Promise<BlogPost[]> {
    const where: FindOptionsWhere<BlogPost> = {
      status: BlogPostStatus.PUBLISHED,
    };
    if (category && category !== 'All' && category !== 'ALL') {
      where.category = category;
    }
    return this.blogRepo.find({
      where,
      order: { publishedAt: 'DESC', createdAt: 'DESC' },
    });
  }

  async findPublishedBySlug(slug: string): Promise<BlogPost> {
    const post = await this.blogRepo.findOne({
      where: { slug: slugify(slug), status: BlogPostStatus.PUBLISHED },
    });
    if (!post) {
      throw new NotFoundException(`Published blog post "${slug}" not found`);
    }
    return post;
  }

  async findAllAdmin(): Promise<BlogPost[]> {
    return this.blogRepo.find({
      order: { updatedAt: 'DESC', createdAt: 'DESC' },
    });
  }

  async findById(id: string): Promise<BlogPost> {
    const post = await this.blogRepo.findOne({ where: { id } });
    if (!post) {
      throw new NotFoundException(`Blog post "${id}" not found`);
    }
    return post;
  }

  private async resolveSlug(
    rawSlug: string | undefined,
    title: string,
    excludeId?: string,
  ): Promise<string> {
    const explicit = rawSlug?.trim();
    if (explicit) {
      const normalized = slugify(explicit);
      const conflict = await this.blogRepo.findOne({
        where: { slug: normalized },
      });
      if (conflict && conflict.id !== excludeId) {
        throw new ConflictException(
          `A blog post with slug "${normalized}" already exists`,
        );
      }
      return normalized;
    }

    const base = slugify(title) || `post-${Date.now()}`;
    let candidate = base;
    let counter = 2;
    while (true) {
      const conflict = await this.blogRepo.findOne({
        where: { slug: candidate },
      });
      if (!conflict || conflict.id === excludeId) {
        return candidate;
      }
      candidate = `${base}-${counter}`;
      counter += 1;
    }
  }

  async create(input: CreateBlogPostInput): Promise<BlogPost> {
    const slug = await this.resolveSlug(input.slug, input.title);
    const status = input.status ?? BlogPostStatus.DRAFT;
    const publishedAt = input.publishedAt
      ? new Date(input.publishedAt)
      : status === BlogPostStatus.PUBLISHED
        ? new Date()
        : null;

    const post = this.blogRepo.create({
      slug,
      title: input.title.trim(),
      metaDescription: input.metaDescription.trim(),
      excerpt: input.excerpt.trim(),
      category: input.category.trim(),
      content: input.content,
      coverImage: input.coverImage?.trim() || undefined,
      readTime: input.readTime?.trim() || estimateReadTime(input.content),
      status,
      publishedAt,
      faqs: input.faqs ?? null,
      ctaLabel: input.ctaLabel?.trim() || undefined,
      ctaPath: input.ctaPath?.trim() || undefined,
    });

    return this.blogRepo.save(post);
  }

  async update(id: string, input: UpdateBlogPostInput): Promise<BlogPost> {
    const post = await this.findById(id);

    if (input.slug !== undefined && input.slug.trim() !== '') {
      post.slug = await this.resolveSlug(
        input.slug,
        input.title ?? post.title,
        post.id,
      );
    }

    if (input.title !== undefined) post.title = input.title.trim();
    if (input.metaDescription !== undefined)
      post.metaDescription = input.metaDescription.trim();
    if (input.excerpt !== undefined) post.excerpt = input.excerpt.trim();
    if (input.category !== undefined) post.category = input.category.trim();
    if (input.content !== undefined) {
      post.content = input.content;
      if (!input.readTime) {
        post.readTime = estimateReadTime(input.content);
      }
    }
    if (input.coverImage !== undefined)
      post.coverImage = input.coverImage.trim() || undefined;
    if (input.readTime !== undefined && input.readTime.trim() !== '')
      post.readTime = input.readTime.trim();
    if (input.faqs !== undefined) post.faqs = input.faqs;
    if (input.ctaLabel !== undefined)
      post.ctaLabel = input.ctaLabel.trim() || undefined;
    if (input.ctaPath !== undefined)
      post.ctaPath = input.ctaPath.trim() || undefined;

    if (input.status !== undefined) {
      post.status = input.status;
      if (
        input.status === BlogPostStatus.PUBLISHED &&
        !post.publishedAt &&
        !input.publishedAt
      ) {
        post.publishedAt = new Date();
      }
    }
    if (input.publishedAt !== undefined) {
      post.publishedAt = input.publishedAt ? new Date(input.publishedAt) : null;
    }

    return this.blogRepo.save(post);
  }

  async publish(id: string, published = true): Promise<BlogPost> {
    const post = await this.findById(id);
    post.status = published ? BlogPostStatus.PUBLISHED : BlogPostStatus.DRAFT;
    if (published && !post.publishedAt) {
      post.publishedAt = new Date();
    }
    return this.blogRepo.save(post);
  }

  async remove(id: string): Promise<boolean> {
    const post = await this.findById(id);
    await this.blogRepo.remove(post);
    return true;
  }

  async seedDefaultPosts(): Promise<{ inserted: string[]; skipped: string[] }> {
    const inserted: string[] = [];
    const skipped: string[] = [];

    for (const seed of BLOG_SEED_POSTS) {
      const existing = await this.blogRepo.findOne({
        where: { slug: seed.slug },
      });
      if (existing) {
        skipped.push(seed.slug);
        continue;
      }
      const created = this.blogRepo.create({
        slug: seed.slug,
        title: seed.title,
        metaDescription: seed.metaDescription,
        excerpt: seed.excerpt,
        category: seed.category,
        content: seed.content,
        coverImage: seed.coverImage,
        readTime: seed.readTime,
        status: seed.status,
        publishedAt: seed.publishedAt,
        faqs: seed.faqs,
        ctaLabel: seed.ctaLabel,
        ctaPath: seed.ctaPath,
      });
      await this.blogRepo.save(created);
      inserted.push(seed.slug);
    }

    return { inserted, skipped };
  }
}
