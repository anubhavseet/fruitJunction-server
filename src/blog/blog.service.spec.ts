jest.mock('@nestjs/typeorm', () => ({
  InjectRepository: () => () => undefined,
}));

jest.mock('typeorm', () => ({
  Column: () => () => undefined,
  CreateDateColumn: () => () => undefined,
  Entity: () => () => undefined,
  PrimaryGeneratedColumn: () => () => undefined,
  UpdateDateColumn: () => () => undefined,
  Repository: class {},
}));

import { ConflictException, NotFoundException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { BlogService } from './blog.service';
import { BlogPost, BlogPostStatus } from './entities/blog-post.entity';
import { BLOG_SEED_POSTS } from './blog.seed-data';

function createMockRepo() {
  const store: BlogPost[] = [];
  let seq = 1;

  const repo = {
    find: jest.fn(({ where }: { where?: Partial<BlogPost> } = {}) => {
      return Promise.resolve(
        store.filter((item) => {
          if (!where) return true;
          return Object.entries(where).every(
            ([key, value]) => item[key] === value,
          );
        }),
      );
    }),
    findOne: jest.fn(({ where }: { where: Partial<BlogPost> }) => {
      return Promise.resolve(
        store.find((item) =>
          Object.entries(where).every(([key, value]) => item[key] === value),
        ) ?? null,
      );
    }),
    create: jest.fn(
      (data: Partial<BlogPost>) =>
        ({
          id: `00000000-0000-0000-0000-${String(seq++).padStart(12, '0')}`,
          createdAt: new Date(),
          updatedAt: new Date(),
          ...data,
        }) as BlogPost,
    ),
    save: jest.fn((entity: BlogPost) => {
      const idx = store.findIndex((i) => i.id === entity.id);
      if (idx >= 0) {
        store[idx] = { ...entity, updatedAt: new Date() };
        return Promise.resolve(store[idx]);
      }
      store.push(entity);
      return Promise.resolve(entity);
    }),
    remove: jest.fn((entity: BlogPost) => {
      const idx = store.findIndex((i) => i.id === entity.id);
      if (idx >= 0) store.splice(idx, 1);
      return Promise.resolve(entity);
    }),
  };

  return repo as unknown as Repository<BlogPost>;
}

describe('BlogService', () => {
  let service: BlogService;

  beforeEach(() => {
    service = new BlogService(createMockRepo());
  });

  it('auto-slugifies title and de-duplicates collisions', async () => {
    const first = await service.create({
      title: 'Fresh Fruit Bowls in Kolkata!',
      metaDescription: 'Meta 1',
      excerpt: 'Excerpt 1',
      category: 'Subscriptions',
      content: 'Hello world',
    });
    const second = await service.create({
      title: 'Fresh Fruit Bowls in Kolkata!',
      metaDescription: 'Meta 2',
      excerpt: 'Excerpt 2',
      category: 'Subscriptions',
      content: 'Hello again',
    });

    expect(first.slug).toBe('fresh-fruit-bowls-in-kolkata');
    expect(second.slug).toBe('fresh-fruit-bowls-in-kolkata-2');
    expect(first.status).toBe(BlogPostStatus.DRAFT);
    expect(first.publishedAt).toBeNull();
  });

  it('rejects explicit duplicate slug', async () => {
    await service.create({
      slug: 'my-guide',
      title: 'Guide 1',
      metaDescription: 'Meta',
      excerpt: 'Excerpt',
      category: 'High-Protein',
      content: 'Body',
    });

    await expect(
      service.create({
        slug: 'my-guide',
        title: 'Guide 2',
        metaDescription: 'Meta',
        excerpt: 'Excerpt',
        category: 'High-Protein',
        content: 'Body',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('only exposes PUBLISHED posts on public queries', async () => {
    const draft = await service.create({
      title: 'Draft Article',
      metaDescription: 'Meta',
      excerpt: 'Excerpt',
      category: 'Detox & Wellness',
      content: 'Body',
    });

    await expect(service.findPublishedBySlug(draft.slug)).rejects.toThrow(
      NotFoundException,
    );
    expect(await service.findPublished()).toHaveLength(0);

    await service.publish(draft.id, true);
    const live = await service.findPublishedBySlug(draft.slug);
    expect(live.status).toBe(BlogPostStatus.PUBLISHED);
    expect(live.publishedAt).toBeInstanceOf(Date);
    expect(await service.findPublished()).toHaveLength(1);
  });

  it('seeds all 4 default posts idempotently without duplicates', async () => {
    const run1 = await service.seedDefaultPosts();
    expect(run1.inserted).toHaveLength(BLOG_SEED_POSTS.length);
    expect(run1.skipped).toHaveLength(0);

    const run2 = await service.seedDefaultPosts();
    expect(run2.inserted).toHaveLength(0);
    expect(run2.skipped).toHaveLength(BLOG_SEED_POSTS.length);

    expect(await service.findPublished()).toHaveLength(BLOG_SEED_POSTS.length);
  });
});
