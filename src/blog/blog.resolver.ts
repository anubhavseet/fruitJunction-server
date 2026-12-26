import { UseGuards } from '@nestjs/common';
import { Args, ID, Mutation, Query, Resolver } from '@nestjs/graphql';
import { BlogService } from './blog.service';
import { BlogPost } from './entities/blog-post.entity';
import { CreateBlogPostInput } from './dto/create-blog-post.input';
import { UpdateBlogPostInput } from './dto/update-blog-post.input';
import { GqlAuthGuard } from '../auth/guards/gql-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../users/entities/users.entity';

@Resolver(() => BlogPost)
export class BlogResolver {
  constructor(private readonly blogService: BlogService) {}

  @Query(() => [BlogPost], {
    name: 'blogPosts',
    description: 'Retrieve published blog posts with optional category filter',
  })
  async getBlogPosts(
    @Args('category', { type: () => String, nullable: true }) category?: string,
  ): Promise<BlogPost[]> {
    return this.blogService.findPublished(category);
  }

  @Query(() => BlogPost, {
    name: 'blogPost',
    description: 'Retrieve a single published blog post by slug',
  })
  async getBlogPost(
    @Args('slug', { type: () => String }) slug: string,
  ): Promise<BlogPost> {
    return this.blogService.findPublishedBySlug(slug);
  }

  @Query(() => [BlogPost], {
    name: 'adminBlogPosts',
    description: 'Retrieve all blog posts including drafts (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async getAdminBlogPosts(): Promise<BlogPost[]> {
    return this.blogService.findAllAdmin();
  }

  @Mutation(() => BlogPost, {
    description: 'Create a new blog post (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async createBlogPost(
    @Args('input') input: CreateBlogPostInput,
  ): Promise<BlogPost> {
    return this.blogService.create(input);
  }

  @Mutation(() => BlogPost, {
    description: 'Update an existing blog post (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async updateBlogPost(
    @Args('input') input: UpdateBlogPostInput,
  ): Promise<BlogPost> {
    return this.blogService.update(input.id, input);
  }

  @Mutation(() => BlogPost, {
    description: 'Publish or unpublish a blog post (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async publishBlogPost(
    @Args('id', { type: () => ID }) id: string,
    @Args('published', {
      type: () => Boolean,
      nullable: true,
      defaultValue: true,
    })
    published = true,
  ): Promise<BlogPost> {
    return this.blogService.publish(id, published);
  }

  @Mutation(() => Boolean, {
    description: 'Delete a blog post by ID (Admin only)',
  })
  @UseGuards(GqlAuthGuard, RolesGuard)
  @Roles(UserRole.ADMIN)
  async deleteBlogPost(
    @Args('id', { type: () => ID }) id: string,
  ): Promise<boolean> {
    return this.blogService.remove(id);
  }
}
